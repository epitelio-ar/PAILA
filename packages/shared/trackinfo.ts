// Lo que se muestra de un tema en la tabla, sin React: artista y título a mostrar, formato, carpeta, los problemas que filtran
// la tabla y el valor de cada columna para ordenar. Lo usan la interfaz y el proceso principal (bibliotecas grandes).
import type { Grade, Track } from './types'
import { generoPrincipal } from './generos'
import { esMala, type NotaDesde } from './nota-mala'
import { isPlaceholder } from './relleno'
import { claveArtista, plano, sinEdicion } from './claves-disco'

export const fileName = (t: Track) => t.rel.slice(t.rel.lastIndexOf('/') + 1)
export const folder = (t: Track) => (t.rel.includes('/') ? t.rel.slice(0, t.rel.lastIndexOf('/')) : '')
const baseName = (t: Track) => fileName(t).replace(/\.[^.]+$/, '')

/** Un tag que es un relleno («[unknown]», «Unknown Artist», «-») se muestra como vacío. */
const sirve = (v: string | null | undefined) => (v && !isPlaceholder(v) ? v : '')

/** Título y artista a mostrar. Si faltan tags (o son rellenos), se usan del nombre del archivo (y se avisa). */
export function display(t: Track): { artist: string; title: string; fromName: boolean } {
  const artist = sirve(t.artist) || sirve(t.albumArtist)
  const title = sirve(t.title)
  if (title && artist) return { artist, title, fromName: false }
  const s = baseName(t).replace(/_/g, ' ').replace(/^\(?\d{1,3}\)?\s*[-.)]?\s*/, '')
  const m = s.match(/^(.+?)\s+-\s+(.+)$/)
  if (m && !artist) return { artist: m[1], title: title || m[2], fromName: true }
  // falta solo el título y el nombre es «Artista - Título» con el mismo artista: el título es lo de después del guion
  if (m && !title && m[1].trim().toLowerCase() === artist.trim().toLowerCase()) return { artist, title: m[2], fromName: true }
  return { artist, title: title || s, fromName: !title }
}

export function format(t: Track): string {
  if (t.ext === 'm4a' || t.ext === 'mp4') return t.codec === 'alac' ? 'ALAC' : 'AAC'
  if (t.ext === 'aif') return 'AIFF'
  if (t.ext === 'webm') return t.codec === 'opus' ? 'Opus' : 'WebM'
  if (t.ext === 'opus') return 'Opus'
  return t.ext.toUpperCase()
}

const SIN_PERDIDA = new Set(['FLAC', 'WAV', 'AIFF', 'ALAC', 'APE', 'WV'])
/** El formato como se lee en un disco: «MP3 192»; sin pérdida, solo «FLAC» (los kbps de un FLAC no dicen nada). */
export const formatoYKbps = (t: Track): string => { const f = format(t); return t.kbps && !SIN_PERDIDA.has(f) ? `${f} ${t.kbps}` : f }

export const hasFlag = (t: Track, ...flags: string[]) => !!t.flags && t.flags.split(',').some((f) => flags.includes(f))

/**
 * Lo que PAILA anota de un archivo que dice ser sin pérdida y no lo parece: `fake_lossless` es seguro y `maybe_transcoded`, una
 * sospecha (core/analysis/grade.ts). Una sola lista: el Inicio, Espacio, Sonido y NAPIA leen esta, así todos cuentan lo mismo.
 */
export const MARCAS_FALSO = ['fake_lossless', 'maybe_transcoded'] as const

export const GRADES: Grade[] = ['A+', 'A', 'B', 'C', 'D', 'F']

export type ProblemKey = 'fake_lossless' | 'as_recorded' | 'mp3like' | 'upscaled' | 'fake_hires' | 'low' | 'damaged' | 'no_tags' | 'rekordbox' | 'bpm_doubtful' | 'missing' | 'silence' | 'fake_stereo' | 'no_grid'

/** Un tema que desapareció del disco cuenta solo como "Desaparecido": lo que ya no está no suena mal ni se puede arreglar. */
const esta = (f: (t: Track) => boolean) => (t: Track) => !t.missing && f(t)

/** Qué temas entran en cada problema (las tarjetas de Inicio; los textos están en ui/src/problems.ts). */
export const PROBLEM_TESTS: Record<ProblemKey, (t: Track) => boolean> = {
  fake_lossless: esta((t) => hasFlag(t, ...MARCAS_FALSO)),
  // los que se cortan "como fue grabado": de a poco, o de golpe con evidencia de que es del disco (decisión del 23/10/2026)
  as_recorded: esta((t) => hasFlag(t, 'as_recorded', 'cut20_trusted')),
  // sin pérdida que se cortan en seco justo donde corta un MP3 de ~256: pueden venir de uno (core/analysis/grade.ts)
  mp3like: esta((t) => hasFlag(t, 'cut20_mp3like')),
  upscaled: esta((t) => hasFlag(t, 'upscaled', 'reencoded')),
  fake_hires: esta((t) => hasFlag(t, 'fake_hires', 'fake_24bit')),
  low: esta((t) => esMala(t.grade)), // de fábrica D y F; con el ajuste de cada uno, problemTest
  damaged: esta((t) => !!t.error || hasFlag(t, 'damaged')),
  no_tags: esta((t) => display(t).fromName),
  missing: (t) => !!t.missing,
  rekordbox: esta((t) => ['wma', 'ogg', 'oga', 'opus', 'webm'].includes(t.ext)),
  bpm_doubtful: esta((t) => hasFlag(t, 'bpm_doubtful')),
  silence: esta((t) => hasFlag(t, 'silence_start', 'silence_end')),
  // los dos canales iguales: un mono copiado en los dos (core/analysis/grade.ts; V24h)
  fake_stereo: esta((t) => hasFlag(t, 'fake_stereo')),
  // sin grilla (para los programas de DJ): los que «Grilla y cues» puede calcular (sin error y de 20 s o más; core/gridrun.ts)
  no_grid: esta((t) => !t.grid && !t.error && (t.duration ?? 0) >= 20),
}

/** El filtro de un problema; el de mala calidad sigue el ajuste "Cuenta como mala desde" (shared/nota-mala.ts). */
export const problemTest = (k: ProblemKey, desde?: NotaDesde): ((t: Track) => boolean) =>
  k === 'low' && desde ? esta((t) => esMala(t.grade, desde)) : PROBLEM_TESTS[k]

export type SortKey = 'order' | 'artist' | 'title' | 'album' | 'year' | 'genre' | 'format' | 'kbps' | 'sampleRate' | 'duration' | 'size' | 'folder' | 'grade' | 'bpm' | 'grid' | 'camelot' | 'energy'

/** El valor por el que se ordena cada columna ('order' = la posición en la playlist, se ordena aparte). */
export const SORT_VALUES: Record<Exclude<SortKey, 'order'>, (t: Track) => string | number> = {
  artist: (t) => claveArtista(display(t).artist), // «Beatles» y «The Beatles» empatan: después, el orden de los discos (16/12)
  title: (t) => display(t).title.toLowerCase(),
  grade: (t) => (t.grade ? GRADES.indexOf(t.grade) + 1 : 0),
  bpm: (t) => t.bpm || 0,
  grid: (t) => (t.grid === 'v' ? 2 : t.grid === 'r' ? 1 : 0),
  camelot: (t) => (t.camelot ? parseInt(t.camelot) * 2 + (t.camelot.endsWith('B') ? 1 : 0) : 0),
  energy: (t) => t.energy || 0,
  album: (t) => (t.album ? plano(sinEdicion(t.album)) : ''), // «Revolver (2022 Mix)» empata con «Revolver»; los CD 1 y CD 2, por el orden de los discos
  year: (t) => t.year || '',
  genre: (t) => (generoPrincipal(t.genre) ?? '').toLowerCase(), // el principal, como la columna (shared/generos.ts)
  format,
  kbps: (t) => t.kbps || 0,
  sampleRate: (t) => (t.sampleRate || 0) * 100 + (t.bits || 0),
  duration: (t) => t.duration || 0,
  size: (t) => t.size,
  folder: (t) => folder(t).toLowerCase(),
}

/** Desde cuánto un tema es largo para el espectrograma (un set, un enganchado, un recital). */
export const SPECTRO_LONG_SECONDS = 12 * 60
/**
 * El espectrograma de un tema largo se arma con pedazos repartidos a lo largo (12 de 10 s): un set de 1 h tardaba 25 a 45 s
 * entero y así tarda alrededor de 1 s, y se ve igual dónde se cortan los agudos en cada parte. null = el tema entero.
 */
export function spectroPieces(duration: number | null | undefined, n = 12, seconds = 10): { start: number; seconds: number }[] | null {
  if (!duration || duration < SPECTRO_LONG_SECONDS) return null
  const last = Math.max(0, duration - seconds - 1)
  return Array.from({ length: n }, (_, i) => ({ start: Math.round((last * i) / (n - 1)), seconds }))
}
