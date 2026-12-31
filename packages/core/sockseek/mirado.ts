// NAPIA: «bajar lo ya mirado» (G10, boceto aprobado el 13/12). Lo que «Ver qué hay en la red» (enlared.ts) encontró hace menos de
// 10 minutos no se vuelve a buscar al bajar: el tema va derecho al archivo de esa persona, como un renglón `slsk://usuario/ruta`
// de la lista de sockseek (probado el 13/12 en modo simulado: baja ese archivo exacto, mezclado con los demás renglones). sockseek
// lo informa con el nombre del archivo como título y sin artista: ese nombre (`nombre`) es el que el avance (progress.ts) usa para
// reconocer el tema. Si no llega, continua.ts lo vuelve a buscar de la forma de siempre; si llega trucho, va a otra fuente como
// cualquiera. Tests: tests/napia-mirado.test.ts.
import type { CalidadRed } from '@paila/shared/buscar'
import type { Calidad } from '@paila/shared/napia'

interface Archivo { Filename?: string; Bitrate?: number; BitDepth?: number; Length?: number }

const SIN_PERDIDA = new Set(['flac', 'wav', 'aiff', 'aif', 'ape', 'wv'])
const CON_PERDIDA = new Set(['m4a', 'ogg', 'opus', 'wma', 'aac'])
/** La calidad de un archivo por su extensión, sus kbps y sus bits (null: no es audio). */
export function calidadArchivo(a: Archivo): CalidadRed | null {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(a.Filename ?? '')?.[1].toLowerCase() ?? ''
  if (SIN_PERDIDA.has(ext)) return (a.BitDepth ?? 16) > 16 ? 'flac24' : 'flac'
  if (ext === 'mp3') return (a.Bitrate ?? 0) >= 320 ? 'mp3320' : 'mp3'
  return CON_PERDIDA.has(ext) ? 'otro' : null
}

/** Un archivo que alguien tiene, como lo dio la búsqueda (en el orden de sockseek). */
export interface Candidato { usuario: string; archivo: string; calidad: CalidadRed; lugar: boolean; /** Lo que dice de sí mismo, si lo dice: kbps y segundos (para elegir cuál: versiones.ts). */ kbps?: number; duracion?: number }

interface Grupo { User?: { Username?: string; HasFreeUploadSlot?: boolean }; File?: Archivo }

/** Los archivos que trajo una búsqueda de un tema (`--print json-all`). Sin los que no se pueden poner en un renglón. */
export function candidatosRed(salida: string): Candidato[] {
  const desde = salida.indexOf('[')
  if (desde < 0) return []
  let grupos: Grupo[]
  try { grupos = JSON.parse(salida.slice(desde, salida.lastIndexOf(']') + 1)) as Grupo[] } catch { return [] }
  if (!Array.isArray(grupos)) return []
  const out: Candidato[] = []
  for (const g of grupos) {
    const usuario = g.User?.Username, archivo = g.File?.Filename, calidad = g.File ? calidadArchivo(g.File) : null
    if (!usuario || !archivo || !calidad || /["\r\n]/.test(usuario + archivo)) continue
    out.push({ usuario, archivo, calidad, lugar: !!g.User?.HasFreeUploadSlot, ...(g.File!.Bitrate ? { kbps: g.File!.Bitrate } : {}), ...(g.File!.Length ? { duracion: g.File!.Length } : {}) })
  }
  return out
}

const ACEPTA: Record<Calidad, CalidadRed[]> = {
  sinperdida: ['flac24', 'flac'],
  buena: ['flac24', 'flac', 'mp3320'],
  cualquiera: ['flac24', 'flac', 'mp3320', 'mp3', 'otro'],
}
/** ¿Esa calidad es la que se pidió, o más? */
export const alcanza = (c: CalidadRed, calidad: Calidad, nota?: string | null) => (nota === 'A' || nota === 'A+' ? ACEPTA.sinperdida : ACEPTA[calidad] ?? ACEPTA.buena).includes(c)
const PRIMERO: CalidadRed[] = ['flac', 'flac24', 'mp3320', 'mp3', 'otro']

/**
 * El archivo a pedir según la calidad elegida (la nota A o A+ pide sin pérdida): primero quien tiene lugar libre, después la mejor
 * calidad (FLAC antes que el de 24 bits, como `--pref-format flac`) y, a igual, el orden de sockseek. `null`: ninguno sirve.
 */
export function elegirMirado(cands: Candidato[], calidad: Calidad, nota?: string | null, vetado: (u: string) => boolean = () => false): Candidato | null {
  const sirven = cands.map((c, i) => ({ c, i })).filter(({ c }) => alcanza(c.calidad, calidad, nota) && !vetado(c.usuario))
  sirven.sort((a, b) => Number(b.c.lugar) - Number(a.c.lugar) || PRIMERO.indexOf(a.c.calidad) - PRIMERO.indexOf(b.c.calidad) || a.i - b.i)
  return sirven[0]?.c ?? null
}

/** El renglón de la lista de sockseek para ese archivo. */
export const enlaceDe = (c: Pick<Candidato, 'usuario' | 'archivo'>) => `slsk://${c.usuario}/${c.archivo.replace(/\\/g, '/')}`

/** Cómo lo nombra sockseek en el avance: el nombre del archivo, sin carpeta ni extensión. */
export const nombreDe = (c: Pick<Candidato, 'archivo'>) => c.archivo.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]{2,5}$/i, '')
