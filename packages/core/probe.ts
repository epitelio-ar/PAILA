// Lectura de formato y tags con ffprobe. Los kbps son los del sonido: si lo que el archivo dice no cierra con lo que pesa, se
// cuentan (core/tasa.ts).
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { textos } from '@paila/shared/idioma'
import { anioDeFecha } from './anio'
import { errorLegible, sinAcceso } from './analysis/errores.textos'
import { esMp4Partido } from './mp4-partido'
import { SinAvance } from './sinavance'
import { contarSonido, NoAhora, sinFfmpeg, sondear, type Sonda } from './sonda'
import { hayQueContar, loDicho, loQueDura, loQueVale, type Contado } from './tasa'

// Por qué no se pudo leer un archivo (se guarda con el tema y se ve en la tabla y la ficha). Los de ffprobe: core/sonda.ts.
const T = textos({
  sinAudio: { es: 'El archivo no tiene audio', en: 'The file has no audio' },
})

/** El archivo se leyó bien y no trae ninguna pista de sonido: por dentro no es música. Se reconoce por el tipo, no por el texto. */
export class SinSonido extends Error {
  constructor() { super(T.sinAudio); this.name = 'SinSonido' }
}

const require = createRequire(import.meta.url)

/**
 * ffprobe incluido con PAILA. En Windows, el del mismo armado que ffmpeg (gyan.dev 6.1.1, `npm run ffprobe:bajar`): en la app,
 * resources\ffprobe; en desarrollo, el de apps/paila/recursos/ffprobe, buscado carpeta por carpeta hacia arriba: así lo encuentran igual el código, lo
 * armado (electron-vite, scripts/run-ts.mjs) y las copias de trabajo de git, que viven adentro del repo y no lo tienen. En Mac, y
 * en Windows si todavía no se bajó, el de ffprobe-static (en la app empaquetada vive fuera del .asar).
 */
export function findFfprobe(): string | null {
  if (process.platform === 'win32') {
    const aca = path.dirname(fileURLToPath(import.meta.url))
    const res = (process as { resourcesPath?: string }).resourcesPath
    const deLaApp = res && path.join(res, 'ffprobe', 'ffprobe.exe')
    if (deLaApp && fs.existsSync(deLaApp)) return deLaApp
    for (let d = aca; ; d = path.dirname(d)) {
      const p = path.join(d, 'apps/paila/recursos/ffprobe/ffprobe.exe')
      if (fs.existsSync(p)) return p
      if (path.dirname(d) === d) break
    }
  }
  try {
    const p: string = require('ffprobe-static').path.replace('app.asar', 'app.asar.unpacked')
    if (fs.existsSync(p)) return p
  } catch { /* sigue */ }
  const enPaila = desempacado(path.join('ffprobe-static', 'bin', process.platform, process.arch, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'))
  return enPaila && fs.existsSync(enPaila) ? enPaila : null
}

/**
 * Un programa de node_modules que el instalador deja afuera del .asar (app.asar.unpacked). Hace falta para NAPIA: vive en
 * resources/napia, fuera del node_modules de PAILA, y require no lo encuentra (ver apps/paila/electron/arranque.ts).
 */
function desempacado(rel: string): string | null {
  const res = (process as { resourcesPath?: string }).resourcesPath
  return res ? path.join(res, 'app.asar.unpacked', 'node_modules', rel) : null
}

/** ffmpeg incluido con PAILA (para analizar, espectrogramas y convertir). */
export function findFfmpeg(): string | null {
  try {
    const p: string = (require('ffmpeg-static') as string).replace('app.asar', 'app.asar.unpacked')
    if (p && fs.existsSync(p)) return p
  } catch { /* sigue */ }
  const enPaila = desempacado(path.join('ffmpeg-static', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'))
  return enPaila && fs.existsSync(enPaila) ? enPaila : null
}

export interface ProbeResult {
  codec: string | null
  sampleRate: number | null
  bits: number | null
  channels: number | null
  kbps: number | null
  duration: number | null
  artist: string | null
  albumArtist: string | null
  title: string | null
  album: string | null
  track: string | null
  year: string | null
  genre: string | null
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null }
const str = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim())

/** ¿Es un MP4/M4A partido en pedazos? Ahí lo que la pista dice de sus kbps no vale (core/tasa.ts). */
async function partido(j: Sonda, file: string): Promise<boolean> {
  if (!/\bmp4\b/.test(j.format?.format_name ?? '')) return false
  try { return await esMp4Partido(file) } catch (e) { throw new NoAhora(errorLegible((e as Error).message), e) }
}

/**
 * Cuenta el sonido, cuando lo que el archivo dice no alcanza (core/tasa.ts). Si no se puede por algo del momento (falta ffmpeg, se
 * cerró solo, Windows no dejó abrir el archivo), `NoAhora`: no se devuelve un número dudoso como si fuera bueno. Si dejó de
 * responder, `SinAvance`. Si es el archivo el que no se deja contar (ffmpeg dijo por qué), `null`.
 */
async function contar(file: string): Promise<Contado | null> {
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw sinFfmpeg()
  try { return await contarSonido(ffmpeg, file) } catch (e) {
    if (e instanceof SinAvance || e instanceof NoAhora) throw e
    if (sinAcceso((e as Error).message)) throw new NoAhora(errorLegible((e as Error).message), e)
    return null
  }
}

/**
 * Lee formato y tags. Si ffprobe deja de responder, tira `SinAvance` (core/sinavance.ts): no es un error del archivo; si no se pudo leer
 * por algo del momento, `NoAhora` (core/sonda.ts). Si lo frenó
 * PAILA (core/freno.ts), el error dice «por dentro no es…»; si no trae sonido, `SinSonido`.
 */
export async function probe(ffprobe: string, file: string): Promise<ProbeResult> {
  const j = await sondear(ffprobe, file, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams'], { ffmpeg: findFfmpeg })
  const s = (j.streams || []).find((x) => x.codec_type === 'audio')
  if (!s) throw new SinSonido()
  const dicho = loDicho(j, s, await partido(j, file)), contado = hayQueContar(dicho) ? await contar(file) : null
  const f = j.format || {}
  const tags: Record<string, string> = {}
  for (const src of [f.tags, s.tags]) if (src) for (const [k, v] of Object.entries(src)) tags[k.toLowerCase()] = String(v)
  const fmtBits: Record<string, number> = { s16: 16, s16p: 16, s32: 24, s32p: 24, u8: 8 }
  const lossy = /^(mp3|aac|vorbis|opus|wma)/.test(s.codec_name || '')
  return {
    codec: str(s.codec_name),
    sampleRate: num(s.sample_rate),
    bits: lossy ? null : num(s.bits_per_raw_sample) ?? num(s.bits_per_sample) ?? fmtBits[s.sample_fmt ?? ''] ?? null,
    channels: num(s.channels),
    kbps: loQueVale(dicho, contado),
    duration: (() => { const d = loQueDura(dicho, contado); return d ? Math.round(d * 10) / 10 : null })(),
    artist: str(tags.artist),
    albumArtist: str(tags.album_artist ?? tags.albumartist ?? tags['album artist']),
    title: str(tags.title),
    album: str(tags.album),
    track: str(tags.track ?? tags.tracknumber),
    year: str(anioDeFecha(tags.date ?? tags.year)),
    genre: str(tags.genre),
  }
}
