// ¿Un tema «es parte de un disco»? (E179, paso 3). Se contesta con lo que hay en la base y la carpeta, sin leer archivos.
// Un disco, acá, es un grupo de temas de la misma carpeta que dicen el mismo álbum en los tags; o, si no dicen álbum (o dicen uno
// que no nombra nada: «Singles», «Untitled», «Mix»), los que llevan número de pista (un disco bajado sin tags, «Artista - Disco
// (1999)/01 - Tema.mp3»; el número del nombre vale solo si la carpeta está numerada: «50 Cent - …» no es la pista 50). Los temas
// largos y en vivo cuentan como cualquiera: un disco en vivo es un disco.
//   'no'      está solo: ningún otro tema de su carpeta es de su mismo disco.
//   'si'      está con otros dos o más del mismo disco, son la mitad o más de la carpeta y llegaron parejos (mismo formato,
//             misma frecuencia y mismos bits): una copia de un disco.
//   'dudoso'  está con otros del mismo disco, pero no alcanza para decir que es una copia de un disco: son dos, son minoría en
//             la carpeta, o es una carpeta armada de retazos (los mismos tags de disco con calidades mezcladas).
// Duplicados no tilda sola sacar un tema que no sea 'no': ante la duda, lo que hay se queda. No hay regla escondida para los
// retazos: 'si' y 'dudoso' frenan igual, y el motivo dice cuál es («es parte de un disco» o «puede ser parte de un disco»).
// La única salida (`copiaEnElDisco`): una copia idéntica bit a bit del que queda, en ese mismo disco y en el MISMO lugar
// («03 - Tema (1).flac» al lado de «03 - Tema.flac»). Sacarla no le saca ningún tema al disco. Dos pistas idénticas en lugares
// distintos (dos silencios, un interludio y su «reprise») no son eso: cada una es un tema del disco.
// Casos (inventados, con la forma de los reales): un disco de 27 en su carpeta → si · el mismo disco de 13 en otra → si ·
// 11 temas del disco juntados de cuatro lados → dudoso · un grandes éxitos entero → si · dos temas de un disco entre veinte
// sueltos del artista → dudoso · un MP3 suelto con el tag del disco, solo en «Descargas» → no · diez MP3 numerados sin tags en
// «Artista - Disco (1999)» → si · tres sueltos sin número con «Unknown Album» en «Descargas» → no.
import { realAlbum } from '../albums'
import { loose } from '../names'

export type ParteDeDisco = 'si' | 'dudoso' | 'no'
export interface EnDisco {
  rel: string; album: string | null; track: string | null
  /** Su carpeta no está numerada (`carpetasNumeradas`): el número con que empieza el nombre no es una pista («50 Cent - …»). */
  sinNumerar?: boolean
}
export interface EnCarpeta extends EnDisco { id: number; ext: string; sampleRate: number | null; bits?: number | null; artist?: string | null }

const carpeta = (rel: string) => rel.slice(0, rel.lastIndexOf('/') + 1)
const archivo = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1)
// el número de adelante, si lo sigue un separador («01 - Tema», «1. Tema», «03_tema»): «2Pac» no es un número de pista
const delNombre = (rel: string) => { const m = /^(\d{1,3})[\s._)-]/.exec(archivo(rel)); return m ? Number(m[1]) : null }
/** El lugar en el disco: el número del tag o, si la carpeta está numerada, el que va adelante en el nombre del archivo. */
export function pista(t: Pick<EnDisco, 'rel' | 'track' | 'sinNumerar'>): number | null {
  const n = parseInt(t.track ?? '', 10)
  return n > 0 ? n : t.sinNumerar ? null : delNombre(t.rel)
}
/**
 * ¿La carpeta de ese archivo está numerada como un disco? La mitad o más de sus archivos empieza con un número, casi todos
 * distintos (4 de cada 5), y parecen pistas: alguno va con cero adelante («01») o ninguno pasa del doble de los archivos que hay.
 * «50 Cent - …» o «100 gecs - …» sueltos en una carpeta no son pistas; diez de «50 Cent - …» juntos tampoco (el mismo número).
 */
export function carpetasNumeradas(filas: { rel: string }[]): (rel: string) => boolean {
  const por = new Map<string, { total: number; nums: number[]; cero: boolean }>()
  for (const r of filas) {
    const c = por.get(carpeta(r.rel)) ?? { total: 0, nums: [], cero: false }
    c.total++
    const n = delNombre(r.rel)
    if (n != null) { c.nums.push(n); if (archivo(r.rel).startsWith('0')) c.cero = true }
    por.set(carpeta(r.rel), c)
  }
  const si = new Set([...por].filter(([, c]) => c.nums.length >= 2 && c.nums.length * 2 >= c.total && new Set(c.nums).size * 5 >= c.nums.length * 4 && (c.cero || Math.max(...c.nums) <= c.total * 2)).map(([k]) => k))
  return (rel) => si.has(carpeta(rel))
}
/**
 * Cuántos «hermanos» tiene cada tema en su carpeta: otros temas del mismo artista o del mismo disco. Sirve para elegir, entre dos
 * archivos IDÉNTICOS, cuál se queda: el que está con los suyos (un disco sin tags ni números no se reconoce como disco, pero se ve
 * que ese archivo vive ahí). No dice que sea un disco ni frena nada.
 */
export function hermanosDe(filas: EnCarpeta[]): (id: number) => number {
  const cuenta = new Map<string, number>()
  const claves = (r: EnCarpeta) => [r.artist ? `${carpeta(r.rel)}|a|${loose(r.artist)}` : null, realAlbum(r.album) ? `${carpeta(r.rel)}|d|${loose(r.album!)}` : null].filter((k): k is string => k != null)
  for (const r of filas) for (const k of claves(r)) cuenta.set(k, (cuenta.get(k) ?? 0) + 1)
  const de = new Map(filas.map((r) => [r.id, Math.max(0, ...claves(r).map((k) => cuenta.get(k)! - 1))]))
  return (id) => de.get(id) ?? 0
}
/** De qué disco es: la carpeta y el álbum; sin un álbum que nombre algo, la carpeta sola si el tema lleva número de pista. */
const claveDe = (t: EnDisco) => (realAlbum(t.album) ? `${carpeta(t.rel)}|${loose(t.album!)}` : pista(t) != null ? `${carpeta(t.rel)}|` : null)
/** ¿Los dos están en la misma carpeta y son del mismo disco? */
export function mismoDisco(a: EnDisco, b: EnDisco): boolean {
  const k = claveDe(a)
  return k != null && k === claveDe(b)
}
// «Tema (1)», «Tema - copia», «Tema copy 2»: la marca que deja copiar un archivo al lado del original
const sinMarca = (rel: string) => archivo(rel).replace(/\.[^.]+$/, '').replace(/\s*(\(\d+\)|-?\s*(copia|copy)(\s*\(?\d+\)?)?)\s*$/i, '').trim().toLowerCase()
/** ¿Es el mismo lugar del mismo disco, dos veces? El mismo número de pista o, sin número, el mismo nombre salvo la marca de copia. */
export function copiaEnElDisco(a: EnDisco, b: EnDisco): boolean {
  if (!mismoDisco(a, b)) return false
  const pa = pista(a), pb = pista(b)
  return pa != null && pb != null ? pa === pb : sinMarca(a.rel) === sinMarca(b.rel)
}

/** `filas`: todos los temas a la vista (los de la carpeta cuentan aunque no entren en ningún grupo). */
export function partesDeDisco(filas: EnCarpeta[]): (id: number) => ParteDeDisco {
  const porCarpeta = new Map<string, number>(), porDisco = new Map<string, EnCarpeta[]>()
  const numerada = carpetasNumeradas(filas)
  for (const r of filas) {
    porCarpeta.set(carpeta(r.rel), (porCarpeta.get(carpeta(r.rel)) ?? 0) + 1)
    const k = claveDe({ ...r, sinNumerar: !numerada(r.rel) })
    if (!k) continue
    const g = porDisco.get(k)
    if (g) g.push(r); else porDisco.set(k, [r])
  }
  const de = new Map<number, ParteDeDisco>()
  for (const temas of porDisco.values()) {
    if (temas.length < 2) continue
    const parejos = new Set(temas.map((t) => `${t.ext}|${t.sampleRate ?? ''}|${t.bits ?? ''}`)).size === 1
    const mayoria = temas.length * 2 >= (porCarpeta.get(carpeta(temas[0].rel)) ?? 0)
    for (const t of temas) de.set(t.id, temas.length >= 3 && mayoria && parejos ? 'si' : 'dudoso')
  }
  return (id) => de.get(id) ?? 'no'
}
