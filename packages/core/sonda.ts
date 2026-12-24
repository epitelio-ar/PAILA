// Preguntarle a ffprobe por un archivo, siempre con el freno (core/freno.ts), y el segundo intento cuando se niega (E193, 24/12).
// ffprobe abre todas las pistas y rechaza el archivo entero si el freno no lo deja con una: un video adentro de un «.mp3», o una tapa
// en un formato de imagen que no se admite, dejaban sin leer un tema que suena bien. Para eso no se suma nada a la lista: ffmpeg, que
// deja quieta la pista que no puede abrir, copia el sonido sin decodificarlo, y ffprobe lee esa copia (sus primeros segundos, en MKA),
// donde ya no hay más que el sonido y sus etiquetas. La respuesta es la que daría ffprobe si el archivo trajera solo su sonido: la
// duración y los kbps son los de la pista de sonido, contados paquete por paquete (por eso este intento lee el archivo entero).
// Lo usan core/probe.ts (formato y tags) y core/isrc.ts.
import { execFile } from 'node:child_process'
import type { Readable } from 'node:stream'
import { conFrenoProbe, motivo, porUnaPista } from './freno'
import { sinAcceso } from './analysis/errores.textos'
import { textos } from '@paila/shared/idioma'
import { lowPriority } from './lowpriority'
import { lanzarFfmpeg, SinAvance, vigilarAvance } from './sinavance'

const T = textos({
  fallo: { es: 'ffprobe falló', en: 'ffprobe failed' },
  respuesta: { es: 'Respuesta inválida de ffprobe', en: 'Invalid response from ffprobe' },
})

/** Una pista de sonido, como la cuenta ffprobe (lo que PAILA usa). */
export interface Pista {
  codec_name?: string; sample_rate?: string; sample_fmt?: string; channels?: number; bits_per_raw_sample?: string; bits_per_sample?: number
  bit_rate?: string; duration?: string; tags?: Record<string, string>
}
/** Lo que contesta ffprobe con `-print_format json`. */
export interface Sonda { format?: { bit_rate?: string; duration?: string; tags?: Record<string, string> }; streams?: Pista[] }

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

/** El sonido separado de lo demás, sin decodificar: sus primeros segundos en MKA (para ffprobe) y la cuenta de todos sus paquetes. */
function separar(ffmpeg: string, file: string, o: Pick<OpcionesSonda, 'bajo' | 'espera'>): Promise<{ sonido: Buffer; paquetes: Paquetes }> {
  return new Promise((resolve, reject) => {
    const copia = ['-map', '0:a:0', '-c', 'copy']
    // `level`: cada renglón de lo que dice ffmpeg lleva si es un error o un aviso
    const p = lanzarFfmpeg(ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-loglevel', 'level+error', '-i', file, ...copia, '-t', String(SEGUNDOS), '-f', 'matroska', 'pipe:1', ...copia, '-f', 'framecrc', 'pipe:3'],
      reject, { apuro: !o.bajo, salidas: 1 })
    const reloj = o.espera ? setTimeout(() => { p.kill(); reject(new Error(T.fallo)) }, o.espera) : null
    const partes: Buffer[] = [], paquetes = new Paquetes()
    let pesa = 0, dijo = ''
    p.stdout.on('data', (d: Buffer) => { pesa += d.length; if (pesa > TOPE) p.kill(); else partes.push(d) })
    p.stderr.on('data', (d) => { dijo = (dijo + d).slice(-20_000) })
    ;(p.stdio[3] as Readable).setEncoding('latin1').on('data', (d: string) => paquetes.leer(d))
    p.on('error', reject)
    p.on('close', (code) => {
      if (reloj) clearTimeout(reloj)
      if (code === 0) resolve({ sonido: Buffer.concat(partes), paquetes })
      else reject(new Error(errores(dijo) || T.fallo, { cause: dijo }))
    })
  })
}

/** Los renglones de error de lo que dijo ffmpeg con `-loglevel level+…`, sin la marca. */
const errores = (dijo: string) => [...dijo.matchAll(/^(?:\[[^\]\n]*\] )*\[(?:error|fatal|panic)\] (.*)$/gm)].map((m) => m[1].trim()).join('\n')

/**
 * Lee solo el sonido: lo que ffprobe diría del archivo si no trajera nada más. Ningún decodificador de video ni de imagen se abre.
 * Un archivo sin ninguna pista de sonido contesta sin pistas, igual que ffprobe.
 */
export async function soloSonido(ffmpeg: string, ffprobe: string, file: string, o: Pick<OpcionesSonda, 'bajo' | 'espera'> = {}): Promise<Sonda> {
  let s: Awaited<ReturnType<typeof separar>>
  try { s = await separar(ffmpeg, file, o) } catch (e) {
    if (!(e instanceof SinAvance) && /matches no streams/.test(String((e as Error).cause))) return { streams: [], format: {} }
    throw e
  }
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
    const dijo = String((e as Error).cause ?? ''), primero = new Error(motivo(dijo || (e as Error).message, T.fallo), { cause: dijo })
    const ffmpeg = porUnaPista(dijo) ? o.ffmpeg() : null
    if (!ffmpeg) throw primero
    try { return await soloSonido(ffmpeg, ffprobe, file, o) } catch (e2) {
      // si ahora no se llega al archivo (no está, alguien lo tiene tomado) o dejó de responder, eso; si no, lo que dijo ffprobe
      throw e2 instanceof SinAvance || sinAcceso((e2 as Error).message) ? e2 : primero
    }
  }
  try { return JSON.parse(out) as Sonda } catch { throw new Error(T.respuesta) }
}
