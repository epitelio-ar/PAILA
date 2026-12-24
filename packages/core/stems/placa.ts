// "Probar la placa de video (experimental)", en Configuración (con el modo avanzado): separa ~10 s de un tema dos veces con el
// modelo de Separar voz (SCNet desde el 13/12), una con el procesador y otra con la placa (DirectML, solo Windows), y compara cuánto tardó cada una
// y si dio lo mismo. Corre en un proceso aparte (stems/worker.ts): si el controlador de la placa se cuelga, PAILA sigue.
// Separar voz sigue siempre con el procesador; esto solo mide. El informe (texto para mandar) no lleva rutas ni nombres.
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { conFreno } from '../freno'
import { STEMS_RATE, sdr, type Stereo } from '../analysis/stems'
import { scnetSeparate } from './scnet'
import { STEMS_MODEL } from './modelo'
import { textos } from '@paila/shared/idioma'

const T = textos({
  colgo: { es: (c: string) => `La placa dejó de responder y Windows reinició su controlador (${c})`, en: (c: string) => `The card stopped responding and Windows restarted its driver (${c})` },
  noCarga: { es: (c: string) => `La placa no pudo cargar el modelo (${c})`, en: (c: string) => `The card couldn't load the model (${c})` },
})

/** Cuánto se separa (s) y desde dónde del tema (s). */
export const PLACA_SEGUNDOS = 10
const DESDE = 45

export type PlacaPaso = 'cpu' | 'placa'
export type PlacaIn = { type: 'placa'; id: number; dir: string; ffmpeg: string; file: string | null; threads: number }
export type PlacaOut =
  | { type: 'placa'; id: number; paso: PlacaPaso; carga: number; segundos: number; parecido?: number }
  | { type: 'placa-error'; id: number; paso: PlacaPaso; error: string }

type Sesion = { inputNames: string[]; outputNames: string[]; run(f: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>>; release(): Promise<void> }
type Ort = { Tensor: new (t: string, d: Float32Array, s: number[]) => unknown; InferenceSession: { create(p: string, o: unknown): Promise<Sesion> } }

/** ~10 s de un tema (desde el segundo 45, o desde el principio si es corto); sin tema, un sonido de prueba. */
export function tramo(ffmpeg: string, file: string | null): Promise<Stereo> {
  if (!file) return Promise.resolve(sonidoDePrueba())
  const leer = (desde: number) => new Promise<Stereo>((ok, mal) => {
    const p = spawn(ffmpeg, conFreno(['-v', 'error', '-ss', String(desde), '-t', String(PLACA_SEGUNDOS), '-i', file, '-map', '0:a:0', '-f', 'f32le', '-ac', '2', '-ar', String(STEMS_RATE), '-']), { windowsHide: true })
    const partes: Buffer[] = []
    p.stdout.on('data', (d: Buffer) => partes.push(d))
    p.on('error', mal)
    p.on('close', (c) => {
      if (c) return mal(new Error(`ffmpeg ${c}`))
      const b = Buffer.concat(partes), n = Math.floor(b.length / 8), f = new Float32Array(b.buffer, b.byteOffset, n * 2)
      const L = new Float32Array(n), R = new Float32Array(n)
      for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
      ok([L, R])
    })
  })
  return leer(DESDE).then((s) => (s[0].length >= STEMS_RATE * PLACA_SEGUNDOS * 0.9 ? s : leer(0))).then((s) => (s[0].length >= STEMS_RATE ? s : sonidoDePrueba()))
}

/** Unos tonos y algo de ruido, para cuando no hay un tema a mano (la prueba mide tiempo y si da igual, no calidad). */
export function sonidoDePrueba(): Stereo {
  const n = STEMS_RATE * PLACA_SEGUNDOS, L = new Float32Array(n), R = new Float32Array(n)
  let s = 12345
  const azar = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff - 0.5 }
  for (let i = 0; i < n; i++) {
    const t = i / STEMS_RATE, tono = [110, 220, 440, 880].reduce((a, f, k) => a + Math.sin(2 * Math.PI * f * t) / (k + 2), 0)
    L[i] = 0.2 * tono + 0.05 * azar(); R[i] = 0.16 * tono + 0.05 * azar()
  }
  return [L, R]
}

/** Separa el tramo con el procesador o con la placa: cuánto tardó en cargar y en separar (s), y el instrumental. */
export async function separarCon(dir: string, paso: PlacaPaso, threads: number, mezcla: Stereo): Promise<{ carga: number; segundos: number; instrumental: Stereo }> {
  const ort = createRequire(path.join(dir, 'npm', 'package.json'))('onnxruntime-node') as Ort
  const ep = paso === 'cpu' ? ['cpu'] : [{ name: 'dml' }]
  const t0 = performance.now()
  const s = await ort.InferenceSession.create(path.join(dir, STEMS_MODEL), {
    executionProviders: ep, intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all', logSeverityLevel: 3,
    // DirectML pide estas dos (sin patrón de memoria, de a una operación)
    ...(paso === 'placa' ? { enableMemPattern: false, executionMode: 'sequential' } : {}),
  })
  const t1 = performance.now()
  try {
    const r = await scnetSeparate(async (spec, dims) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', spec, dims) }))[s.outputNames[0]].data, mezcla[0], mezcla[1])
    // el instrumental, como en Separar voz: batería + bajo + resto
    const instrumental = [0, 1].map((c) => r.bateria[c].map((v, i) => v + r.bajo[c][i] + r.resto[c][i])) as Stereo
    return { carga: (t1 - t0) / 1000, segundos: (performance.now() - t1) / 1000, instrumental }
  } finally { await s.release() }
}

/** En el proceso aparte: primero el procesador (avisa), después la placa (avisa). Un error de la placa no borra lo del procesador. */
export async function probarPlaca(m: PlacaIn, reply: (r: PlacaOut) => void): Promise<void> {
  let mezcla: Stereo, cpu: Stereo
  try {
    mezcla = await tramo(m.ffmpeg, m.file).catch(() => sonidoDePrueba())
    const r = await separarCon(m.dir, 'cpu', m.threads, mezcla)
    cpu = r.instrumental
    reply({ type: 'placa', id: m.id, paso: 'cpu', carga: r.carga, segundos: r.segundos })
  } catch (e) { reply({ type: 'placa-error', id: m.id, paso: 'cpu', error: (e as Error).message }); return }
  try {
    const r = await separarCon(m.dir, 'placa', m.threads, mezcla)
    reply({ type: 'placa', id: m.id, paso: 'placa', carga: r.carga, segundos: r.segundos, parecido: sdr(cpu, r.instrumental) })
  } catch (e) { reply({ type: 'placa-error', id: m.id, paso: 'placa', error: (e as Error).message }) }
}

export interface PlacaMedida { carga: number; segundos: number; parecido?: number }
export interface PlacaResultado { cpu: PlacaMedida | null; placa: PlacaMedida | null; error: string | null; pasoError: PlacaPaso | null }
/** Qué conviene: 'conviene' (la placa da lo mismo y tarda menos de 0,8 veces), 'no-conviene', 'distinto' (no da lo mismo) o 'fallo'. */
export type PlacaVeredicto = 'conviene' | 'no-conviene' | 'distinto' | 'fallo'

/** Debajo de esto (dB de parecido con lo del procesador) la placa no da lo mismo: no sirve aunque sea rápida. */
export const PARECIDO_MINIMO = 30

export function veredicto(r: PlacaResultado): PlacaVeredicto {
  if (!r.cpu || !r.placa) return 'fallo'
  if ((r.placa.parecido ?? 0) < PARECIDO_MINIMO) return 'distinto'
  return r.placa.segundos < r.cpu.segundos * 0.8 ? 'conviene' : 'no-conviene'
}

/** Saca de un texto lo que parezca una ruta de la compu o el nombre del usuario (el informe se manda a otra persona). */
export function sinRutas(texto: string, ocultar: string[] = []): string {
  let t = texto
  for (const o of ocultar.filter((x) => x && x.length > 2).sort((a, b) => b.length - a.length)) t = t.split(o).join('…')
  return t
    .replace(/[A-Za-z]:[\\/][^\s"'<>|]*/g, '…')
    .replace(/\\\\[^\s"'<>|]+/g, '…')
    .replace(/(^|[\s"'(=])\/(?:Users|home|Volumes|mnt|media|private|var|tmp)\/[^\s"'<>|]*/g, '$1…')
}

export interface PlacaInforme {
  fecha: string
  version: string
  sistema: string
  procesador: string
  nucleos: number
  hilos: number
  placas: { nombre: string; controlador: string; activa: boolean }[]
  conTema: boolean
  resultado: PlacaResultado
}

/** El error para la pantalla: los de la placa colgada o que no carga, dichos en simple; los demás, su primera línea sin rutas. */
export function errorCorto(e: string): string {
  const codigo = /0x887A000[5-7]|887A000[5-7]/i.exec(e)?.[0]
  if (codigo) return T.colgo(codigo)
  const hr = /80070057|0x80070057/.exec(e)?.[0]
  if (hr) return T.noCarga(hr)
  const l = sinRutas(e).split(/\r?\n/)[0].trim()
  return l.length > 200 ? `${l.slice(0, 200)}…` : l
}

/** Fecha y hora de la compu (no UTC), para el informe y el nombre del archivo: 2026-12-13 07:25. */
export function fechaLocal(d = new Date()): string {
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`
}

const seg = (x: number) => `${x.toFixed(1)} s`

/** El informe en texto (castellano e inglés a la vez: lo puede leer quien ayude, hable lo que hable). Sin rutas ni nombres. */
export function informePlaca(i: PlacaInforme, ocultar: string[] = []): string {
  const r = i.resultado, v = veredicto(r)
  const linea = (m: PlacaMedida | null) => (m ? `${seg(m.segundos)} (carga / load ${seg(m.carga)})` : '-')
  const out = [
    'PAILA · Prueba de la placa de video / Graphics card test (DirectML)',
    `Fecha / Date: ${i.fecha}`,
    `PAILA: ${i.version}`,
    `Sistema / System: ${i.sistema}`,
    `Procesador / CPU: ${i.procesador} (${i.nucleos} núcleos lógicos / logical cores, ${i.hilos} hilos usados / threads used)`,
    ...(i.placas.length ? i.placas.map((p) => `Placa / GPU: ${p.nombre} · controlador / driver ${p.controlador || '?'}${p.activa ? ' · activa / active' : ''}`) : ['Placa / GPU: ?']),
    `Audio: ${PLACA_SEGUNDOS} s ${i.conTema ? 'de un tema / of a track' : 'de sonido de prueba / of a test sound'} · modelo / model: SCNet int8`,
    `Procesador / CPU: ${linea(r.cpu)}`,
    `Placa / GPU: ${linea(r.placa)}`,
    ...(r.placa?.parecido != null ? [`Parecido con el procesador / Match with CPU: ${r.placa.parecido.toFixed(1)} dB (${PARECIDO_MINIMO}+ = igual / same)`] : []),
    `Resultado / Result: ${v}`,
    ...(r.error ? [`Error (${r.pasoError === 'cpu' ? 'procesador / CPU' : 'placa / GPU'}): ${r.error}`] : []),
  ]
  return sinRutas(out.join('\n'), ocultar) + '\n'
}
