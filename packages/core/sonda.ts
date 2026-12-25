// Preguntarle a ffprobe por un archivo, siempre con el freno (core/freno.ts), y el segundo intento cuando se niega (E193, 24/12).
// ffprobe abre todas las pistas y rechaza el archivo entero si el freno no lo deja con una: un video adentro de un «.mp3», o una tapa
// en un formato de imagen que no se admite, dejaban sin leer un tema que suena bien. Para eso no se suma nada a la lista: ffmpeg, que
// deja quieta la pista que no puede abrir, copia el sonido sin decodificarlo, y ffprobe lee esa copia (sus primeros segundos, en MKA),
// donde ya no hay más que el sonido y sus etiquetas (si el MKA no puede llevar ese sonido, en un MOV). La respuesta es la que daría ffprobe si el archivo trajera solo su sonido: la
// duración y los kbps son los de la pista de sonido, contados paquete por paquete (por eso este intento lee el archivo entero).
// Esa misma cuenta, sola (`contarSonido`), es la que desempata cuando lo que el archivo dice de su sonido no cierra con lo que pesa
// (core/tasa.ts). Lo usan core/probe.ts (formato y tags) y core/isrc.ts.
import { execFile } from 'node:child_process'
import type { Readable } from 'node:stream'
import { conFrenoProbe, motivo, porUnaPista } from './freno'
import { sinAcceso } from './analysis/errores.textos'
import { textos } from '@paila/shared/idioma'
import { lowPriority } from './lowpriority'
import { lanzarFfmpeg, SinAvance, vigilarAvance } from './sinavance'

const T = textos({
  fallo: { es: 'ffprobe falló', en: 'ffprobe failed' },
  // no se pudo leer, y no por el archivo: no dice nada de lo que hay adentro
  ahora: { es: (porque: string) => `no se pudo leer ahora: ${porque}`, en: (porque: string) => `couldn't be read right now: ${porque}` },
  sinFfmpeg: { es: 'a PAILA le falta una pieza de su instalación', en: "a piece of PAILA's installation is missing" },
  seCerro: { es: 'la lectura se cortó antes de terminar', en: 'the reading stopped before it finished' },
  tardo: { es: 'tardó demasiado', en: 'it took too long' },
  respuesta: { es: 'Respuesta inválida de ffprobe', en: 'Invalid response from ffprobe' },
})

/**
 * No se pudo leer por algo que no es el archivo (ffmpeg no está, se cerró solo, no alcanzó el tiempo, Windows no dejó abrirlo justo
 * ahora). No dice nada de lo que hay adentro y se vuelve a probar después: es el mismo trato que `SinAvance`, y por eso es una
 * clase de `SinAvance`. Todo el que ya sabe no anotar para siempre lo que «dejó de responder» (el recorrido, la Bandeja, los
 * reemplazos, el análisis de fondo) hace lo mismo con esto, sin tener que acordarse. `porque`: el motivo solo, para armar un aviso.
 */
export class NoAhora extends SinAvance {
  constructor(readonly porque: string, cause?: unknown) { super(T.ahora(porque)); this.cause = cause; this.name = 'NoAhora' }
}
/** Sin su ffmpeg, PAILA no puede hacer la parte de la lectura que lo necesita. */
export const sinFfmpeg = () => new NoAhora(T.sinFfmpeg)

/** Una pista de sonido, como la cuenta ffprobe (lo que PAILA usa). */
export interface Pista {
  codec_name?: string; sample_rate?: string; sample_fmt?: string; channels?: number; bits_per_raw_sample?: string; bits_per_sample?: number
  bit_rate?: string; duration?: string; tags?: Record<string, string>
  /** Qué es la pista: «audio», «video»… */
  codec_type?: string
}
/** Lo que contesta ffprobe con `-print_format json`. */
export interface Sonda { format?: { format_name?: string; bit_rate?: string; duration?: string; size?: string; tags?: Record<string, string> }; streams?: Pista[] }

export interface OpcionesSonda {
  /** Dónde está ffmpeg, para el segundo intento (se pregunta solo si hace falta). */
  ffmpeg: () => string | null
  /** Con prioridad baja (una pasada de fondo). */
  bajo?: boolean
  /** Cuánto se lo espera, en ms. Sin esto queda vigilado como todo lo demás: si deja de responder, `SinAvance`. */
  espera?: number
}

/** Cuántos segundos de sonido lee ffprobe: de sobra para reconocer el formato. */
const SEGUNDOS = 5
/** Y hasta cuánto pueden pesar (5 s de PCM de 8 canales a 192 kHz y 32 bits son 31 MB). */
const TOPE = 64 << 20
/**
 * En qué se copia el sonido para ffprobe. El MKA lleva casi todo; lo que no (el ADPCM de QuickTime, el PCM de 8 bits con signo y el
 * flotante «big endian»: sonidos de un MOV), va en un MOV en pedazos, que se puede escribir de corrido.
 */
const ENVASES = [['-f', 'matroska'], ['-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mov']]
/** ¿Lo que dijo ffmpeg es del que escribe el envase (no puede llevar ese sonido), y no del archivo? */
const noLoLleva = (dijo: string) => /^\[(?:matroska|mov) @ [^\]\n]*\] \[(?:error|fatal)\]/m.test(dijo)

/** Corre ffprobe sobre un archivo (o, con `entrada`, sobre el sonido ya separado) y devuelve lo que contestó. Si falla, todo lo que dijo va en `cause`. */
function correr(ffprobe: string, args: string[], file: string | null, o: Pick<OpcionesSonda, 'bajo' | 'espera'>, entrada?: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = execFile(ffprobe, conFrenoProbe(args, file), { maxBuffer: 16 * 1024 * 1024, windowsHide: true, timeout: o.espera }, (err, out, stderr) => {
      if (v?.corte) return reject(v.corte)
      if (err) return reject(new Error(String(stderr).trim() || err.message, { cause: String(stderr) }))
      resolve(out)
    })
    const v = o.espera ? null : vigilarAvance(p, reject)
    if (o.bajo) lowPriority(p.pid)
    if (entrada) { p.stdin?.on('error', () => {}); p.stdin?.end(entrada) } // si ffprobe cierra antes de leerlo todo, no es un error
  })
}

/**
 * La cuenta de los paquetes de una pista, de la lista que escribe ffmpeg con `-f framecrc` (un renglón por paquete: pista, dts, pts,
 * duración, bytes). Algunos envases no dicen cuánto dura cada paquete (WavPack en un MKV): ahí vale la distancia con el anterior.
 */
class Paquetes {
  private resto = ''
  private base = 0
  private desde: number | null = null
  private hasta = 0
  private antes: number | null = null
  private paso = 0
  bytes = 0
  leer(d: string) {
    const lineas = (this.resto + d).split('\n')
    this.resto = lineas.pop()!
    for (const l of lineas) {
      if (l[0] === '#') { const tb = l.match(/^#tb 0: (\d+)\/(\d+)/); if (tb) this.base = Number(tb[1]) / Number(tb[2]); continue }
      const c = l.split(',')
      if (c.length < 5) continue
      const pts = Number(c[2]), dura = Number(c[3]), pesa = Number(c[4])
      if (!Number.isFinite(pts) || !Number.isFinite(dura) || !Number.isFinite(pesa)) continue
      if (this.antes != null && pts > this.antes) this.paso = pts - this.antes
      this.antes = pts
      this.desde = Math.min(this.desde ?? pts, pts)
      this.hasta = Math.max(this.hasta, pts + (dura > 0 ? dura : this.paso))
      this.bytes += pesa
    }
  }
  /** Cuánto dura el sonido, en segundos (null si no hubo ningún paquete). */
  get segundos(): number | null { return this.desde == null || !this.base ? null : (this.hasta - this.desde) * this.base }
}

/**
 * El sonido separado de lo demás, sin decodificar: la cuenta de todos sus paquetes y, con `envase`, sus primeros segundos copiados
 * ahí (para ffprobe). Sin `envase` es la cuenta sola.
 */
function separar(ffmpeg: string, file: string, o: Pick<OpcionesSonda, 'bajo' | 'espera'>, envase: string[] | null): Promise<{ sonido: Buffer; paquetes: Paquetes }> {
  return new Promise((resolve, reject) => {
    const copia = ['-map', '0:a:0', '-c', 'copy']
    // `level`: cada renglón de lo que dice ffmpeg lleva si es un error o un aviso
    const p = lanzarFfmpeg(ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-loglevel', 'level+error', '-i', file, ...(envase ? [...copia, '-t', String(SEGUNDOS), ...envase, 'pipe:1'] : []), ...copia, '-f', 'framecrc', 'pipe:3'],
      reject, { apuro: !o.bajo, salidas: 1 })
    const reloj = o.espera ? setTimeout(() => { p.kill(); reject(new NoAhora(T.tardo)) }, o.espera) : null
    const partes: Buffer[] = [], paquetes = new Paquetes()
    let pesa = 0, dijo = '', pasado = false
    p.stdout.on('data', (d: Buffer) => { pesa += d.length; if (pesa > TOPE) { pasado = true; partes.length = 0; p.kill() } else partes.push(d) })
    p.stderr.setEncoding('utf8').on('data', (d: string) => { dijo = (dijo + d).slice(-20_000) })
    ;(p.stdio[3] as Readable).setEncoding('latin1').on('data', (d: string) => paquetes.leer(d))
    p.on('error', (e) => reject(new NoAhora(T.sinFfmpeg, e)))
    p.on('close', (code) => {
      if (reloj) clearTimeout(reloj)
      if (code === 0) return resolve({ sonido: Buffer.concat(partes), paquetes })
      // pasó el tope (ningún sonido pesa eso: es del archivo) o ffmpeg dijo por qué: eso. Si se cerró sin decir nada, no fue el archivo
      const dicho = errores(dijo)
      reject(pasado || dicho ? new Error(dicho || T.fallo, { cause: dijo }) : new NoAhora(T.seCerro, dijo))
    })
  })
}

/**
 * Cuánto pesa y cuánto dura el sonido de un archivo, contado paquete por paquete y sin decodificar nada: lee el archivo entero. Es lo
 * único que no depende de lo que el archivo dice de sí mismo. Si no trae sonido o no se pudo, falla.
 */
export async function contarSonido(ffmpeg: string, file: string, o: Pick<OpcionesSonda, 'bajo' | 'espera'> = {}): Promise<{ bytes: number; segundos: number | null }> {
  const { paquetes } = await separar(ffmpeg, file, o, null)
  return { bytes: paquetes.bytes, segundos: paquetes.segundos }
}

/** Los renglones de error de lo que dijo ffmpeg con `-loglevel level+…`, sin la marca. */
const errores = (dijo: string) => [...dijo.matchAll(/^(?:\[[^\]\n]*\] )*\[(?:error|fatal|panic)\] (.*)$/gm)].map((m) => m[1].trim()).join('\n')

/**
 * Lee solo el sonido: lo que ffprobe diría del archivo si no trajera nada más. Ningún decodificador de video ni de imagen se abre.
 * Un archivo sin ninguna pista de sonido contesta sin pistas, igual que ffprobe.
 */
export async function soloSonido(ffmpeg: string, ffprobe: string, file: string, o: Pick<OpcionesSonda, 'bajo' | 'espera'> = {}): Promise<Sonda> {
  let s: Awaited<ReturnType<typeof separar>> | null = null
  for (const [i, envase] of ENVASES.entries()) {
    try { s = await separar(ffmpeg, file, o, envase); break } catch (e) {
      const dijo = e instanceof SinAvance || e instanceof NoAhora ? '' : String((e as Error).cause)
      if (/matches no streams/.test(dijo)) return { streams: [], format: {} }
      if (i === ENVASES.length - 1 || !noLoLleva(dijo)) throw e
    }
  }
  if (!s) throw new Error(T.fallo)
  const j = JSON.parse(await correr(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams'], null, o, s.sonido)) as Sonda
  const pista = j.streams?.[0], dura = s.paquetes.segundos
  // si la copia no conservó qué sonido es, no se inventa nada
  if (!pista?.codec_name) throw new Error(T.fallo)
  // lo que es del sonido entero y no de los segundos copiados
  pista.duration = dura ? dura.toFixed(6) : undefined
  pista.bit_rate = dura ? String(Math.round((s.paquetes.bytes * 8) / dura)) : undefined
  j.format = { tags: j.format?.tags }
  return j
}

/**
 * Lo que ffprobe contesta de un archivo, con el freno. Si se niega por una pista que no es el sonido, se lee solo el sonido. Si se
 * colgó, `SinAvance`; si falla, el motivo para mostrar («por dentro no es…» si lo frenó PAILA) y, en `cause`, todo lo que dijo.
 */
export async function sondear(ffprobe: string, file: string, args: string[], o: OpcionesSonda): Promise<Sonda> {
  let out: string
  try { out = await correr(ffprobe, args, file, o) } catch (e) {
    if (e instanceof SinAvance) throw e
    const dijo = String((e as Error).cause ?? ''), primero = new Error(motivo(dijo || (e as Error).message, T.fallo, true), { cause: dijo })
    if (!porUnaPista(dijo)) throw primero
    // el sonido puede estar bien: sin ffmpeg no se sabe, y decir «no es música» sería decir algo que nadie miró
    const ffmpeg = o.ffmpeg()
    if (!ffmpeg) throw sinFfmpeg()
    try { return await soloSonido(ffmpeg, ffprobe, file, o) } catch (e2) {
      // si ahora no se llega al archivo (no está, alguien lo tiene tomado), dejó de responder o ffmpeg no pudo hacer su parte, eso; lo
      // que dijo ffprobe queda solo si el segundo intento falló por lo que el archivo trae
      throw e2 instanceof SinAvance || e2 instanceof NoAhora || sinAcceso((e2 as Error).message) ? e2 : primero
    }
  }
  try { return JSON.parse(out) as Sonda } catch { throw new Error(T.respuesta) }
}
