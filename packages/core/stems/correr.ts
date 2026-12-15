// Separar voz, el trabajo pesado (corre en su propio proceso, stems/worker.ts): leer el tema con ffmpeg (estéreo, 44,1 kHz),
// pasarlo por el modelo de su modo (onnxruntime-node de la carpeta bajada, en el procesador) y escribir lo que sale en FLAC de
// 24 bits: la acapella y el instrumental (modo 'voz', SCNet; 'vozmax', el BS-RoFormer de anvuew) o voz, batería, bajo e instrumentales
// (modo 'cuatro', SCNet con la limpieza del bajo). No toca la Música: escribe donde le digan (la carpeta de trabajo de stems/separar.ts).
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { STEMS_RATE, type Stereo } from '../analysis/stems'
import { lowPriority } from '../lowpriority'
import { MODELO_DE } from './modelo'
import { LIMPIAR_BAJO, limpiarBajo } from './limpieza'
import { scnetSeparate } from './scnet'
import { roformerSeparate } from './roformer'
import { FlacEnVivo } from './flac-en-vivo'
import { textos } from '@paila/shared/idioma'
import type { StemsModo } from '@paila/shared/types'

const T = textos({
  noSeLee: { es: (e: string) => `No se pudo leer el tema: ${e}`, en: (e: string) => `Couldn't read the track: ${e}` },
  noSeEscribe: { es: (e: string) => `No se pudo escribir el archivo: ${e}`, en: (e: string) => `Couldn't write the file: ${e}` },
  corto: { es: 'El tema es demasiado corto para separarlo', en: 'The track is too short to separate' },
})

export type { StemsModo }
export type StemsSalida = 'acapella' | 'instrumental' | 'bateria' | 'bajo' | 'resto'
/** Lo que sale de cada modo (las partes de stems/separar.ts). */
export const PARTES_DE: Record<StemsModo, readonly StemsSalida[]> = {
  voz: ['acapella', 'instrumental'],
  vozmax: ['acapella', 'instrumental'],
  cuatro: ['acapella', 'bateria', 'bajo', 'resto'],
}

export interface StemsJob {
  /** El tema (ruta completa). */
  file: string
  modo: StemsModo
  /** A dónde va cada parte (rutas completas, .flac): las de PARTES_DE[modo]. */
  salidas: Partial<Record<StemsSalida, string>>
  /** La carpeta bajada (stems/modelo.ts). */
  dir: string
  ffmpeg: string
  threads: number
  /** Cuánto dura el tema (s), si se sabe: solo para que el avance de un tema largo, de a tramos, sea parejo. */
  segundos?: number
  /** Largo de cada tramo (s) para los temas largos: de fábrica TRAMO_S. Los tests lo achican para no armar un audio de minutos. */
  tramoS?: number
  /** Separar en 4: pasar el bajo por un pasa-bajos suave y mandar lo de arriba al resto (stems/limpieza.ts). De fábrica, LIMPIAR_BAJO. */
  limpiarBajo?: boolean
}

type Ort = {
  Tensor: new (t: string, d: Float32Array, s: number[]) => unknown
  InferenceSession: { create(p: string, o: unknown): Promise<{ inputNames: string[]; outputNames: string[]; run(f: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>>; release(): Promise<void> }> }
}

/** Un modelo cargado: recibe un tensor (datos y forma) y devuelve la primera salida. */
export type StemsModel = ((data: Float32Array, dims: number[]) => Promise<Float32Array>) & { soltar?: () => Promise<void> }

/** Carga el modelo de un modo de la carpeta bajada (en el procesador, con `threads` hilos). */
export async function loadModelo(dir: string, modo: StemsModo, threads: number): Promise<StemsModel> {
  const ort = createRequire(path.join(dir, 'npm', 'package.json'))('onnxruntime-node') as Ort
  const s = await ort.InferenceSession.create(path.join(dir, MODELO_DE[modo]), { executionProviders: ['cpu'], intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all', logSeverityLevel: 3 })
  const run = async (data: Float32Array, dims: number[]) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, dims) }))[s.outputNames[0]].data
  return Object.assign(run, { soltar: () => s.release() })
}

/**
 * El tema en estéreo a 44,1 kHz (un tema mono sale igual en los dos canales): entero, o con `tramo` solo `dur` segundos desde
 * `desde` (lo que usan los temas largos, de a tramos).
 */
export function decodeStereo(ffmpeg: string, file: string, tramo?: { desde: number; dur: number }): Promise<Stereo> {
  return new Promise((ok, mal) => {
    const corte = tramo ? ['-ss', String(tramo.desde), '-t', String(tramo.dur)] : []
    const p = spawn(ffmpeg, ['-v', 'error', ...corte, '-i', file, '-map', '0:a:0', '-f', 'f32le', '-ac', '2', '-ar', String(STEMS_RATE), '-'], { windowsHide: true })
    lowPriority(p.pid)
    const partes: Buffer[] = []
    let err = ''
    p.stdout.on('data', (d: Buffer) => partes.push(d))
    p.stderr.on('data', (d: Buffer) => { err += d })
    p.on('error', (e) => mal(new Error(T.noSeLee(e.message))))
    p.on('close', (c) => {
      if (c) return mal(new Error(T.noSeLee(err.trim().split('\n').pop() || String(c))))
      const b = Buffer.concat(partes), n = Math.floor(b.length / 8)
      const f = new Float32Array(b.buffer, b.byteOffset, n * 2)
      const L = new Float32Array(n), R = new Float32Array(n)
      for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
      ok([L, R])
    })
  })
}

/** Escribe [L, R] en FLAC de 24 bits (ffmpeg lee las muestras por la entrada, de a pedazos: stems/flac-en-vivo.ts). */
export async function writeFlac(ffmpeg: string, [L, R]: Stereo, out: string): Promise<void> {
  const f = new FlacEnVivo(ffmpeg, out)
  try { await f.escribir(L, R); await f.cerrar() } catch (e) { f.cortar(); throw e }
}

type Salida = Partial<Record<StemsSalida, Stereo>>
type AlAvanzar = { onChunk?: (done: number, total: number) => void; cancelled?: () => boolean }

/** Pasa un pedazo de audio por el modelo de su modo: lo que sale de cada parte, del mismo largo. */
async function separarTramo(job: StemsJob, model: StemsModel, L: Float32Array, R: Float32Array, on: AlAvanzar): Promise<Salida> {
  if (job.modo === 'vozmax') {
    const r = await roformerSeparate(model, L, R, on)
    return { acapella: r.voz, instrumental: r.instrumental }
  }
  const r = await scnetSeparate(model, L, R, on)
  if (job.modo === 'cuatro') {
    const { bajo, resto } = (job.limpiarBajo ?? LIMPIAR_BAJO) ? limpiarBajo(r.bajo, r.resto) : r
    return { acapella: r.voz, bateria: r.bateria, bajo, resto }
  }
  // Separar voz: la voz, y el instrumental armado con las otras tres partes
  const inst = [0, 1].map((c) => { const o = new Float32Array(L.length); for (let i = 0; i < o.length; i++) o[i] = r.bateria[c][i] + r.bajo[c][i] + r.resto[c][i]; return o }) as Stereo
  return { acapella: r.voz, instrumental: inst }
}

/**
 * Los temas largos se separan de a tramos de TRAMO_S segundos que se pisan SOLAPE_S (revisión del código del 13/12, m11): antes el
 * tema entero y sus 4 partes iban juntos a la memoria, y un set de una hora en «Separar en 4» eran varios GB y el proceso se cerraba
 * («El proceso de separar se cerró»). En lo que se pisan, un tramo entra de a poco sobre el anterior (sin costura). Un tema de menos
 * de un tramo se separa entero, igual que siempre.
 */
export const TRAMO_S = 300, SOLAPE_S = 4

/** Mezcla `cola` (el final del tramo anterior) sobre el comienzo de `x`, de a poco: en el primer renglón manda la cola, en el último `x`. */
export function fundir(x: Float32Array, cola: Float32Array): void {
  const n = Math.min(x.length, cola.length)
  for (let i = 0; i < n; i++) { const w = (i + 0.5) / n; x[i] = cola[i] * (1 - w) + x[i] * w }
}

/** Separa un tema: lee, corre el modelo de su modo y escribe un archivo por parte. Devuelve cuánto duraba (s). */
export async function separarArchivo(job: StemsJob, model: StemsModel, on: AlAvanzar = {}): Promise<{ seconds: number }> {
  const tramoS = job.tramoS ?? TRAMO_S, largo = (tramoS + SOLAPE_S) * STEMS_RATE, paso = tramoS * STEMS_RATE, solape = SOLAPE_S * STEMS_RATE
  let [L, R] = await decodeStereo(job.ffmpeg, job.file, { desde: 0, dur: tramoS + SOLAPE_S })
  if (L.length < STEMS_RATE) throw new Error(T.corto)
  const partes = PARTES_DE[job.modo]
  if (L.length < largo) { // entra en un tramo: entero, como siempre
    const sale = await separarTramo(job, model, L, R, on)
    for (const p of partes) await writeFlac(job.ffmpeg, sale[p]!, job.salidas[p]!)
    return { seconds: L.length / STEMS_RATE }
  }
  const tramos = Math.max(2, Math.ceil((job.segundos ?? 0) / tramoS))
  const salidas = partes.map((p) => new FlacEnVivo(job.ffmpeg, job.salidas[p]!))
  try {
    let k = 0, escritas = 0, cola: Salida | null = null
    for (;;) {
      const sale = await separarTramo(job, model, L, R, { cancelled: on.cancelled, onChunk: (d, t) => on.onChunk?.(Math.round((Math.min(k, tramos - 1) + d / t) * 1000), tramos * 1000) })
      const ultimo = L.length < largo, hasta = ultimo ? L.length : paso
      for (const [i, p] of partes.entries()) {
        const s = sale[p]!
        if (cola) for (const c of [0, 1]) fundir(s[c], cola[p]![c])
        await salidas[i].escribir(s[0].subarray(0, hasta), s[1].subarray(0, hasta))
      }
      escritas += hasta
      if (ultimo) break
      cola = Object.fromEntries(partes.map((p) => [p, [sale[p]![0].slice(paso, paso + solape), sale[p]![1].slice(paso, paso + solape)]]))
      k++
      ;[L, R] = await decodeStereo(job.ffmpeg, job.file, { desde: k * tramoS, dur: tramoS + SOLAPE_S })
      if (!L.length) break // el tramo anterior ya llegaba justo al final
    }
    await Promise.all(salidas.map((x) => x.cerrar()))
    return { seconds: escritas / STEMS_RATE }
  } catch (e) {
    salidas.forEach((x) => x.cortar())
    throw e
  }
}
