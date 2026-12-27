// La pantalla de un disco y la de un artista (el autor, 16/12: «al cliquear un disco por qué no va AL disco en vez de buscarlo»;
// 18/12 eligió «disco + artista a medias»). Sin React y sin la base: de los temas de un disco (cuáles son lo dice discos.ts) arma lo
// que se muestra: en orden (CD 1, CD 2…), con año, género, duración, formato, la nota y las pistas que faltan.
import type { Grade, Track } from './types'
import { display, format, formatoYKbps } from './trackinfo'
import { albumDisc, enOrdenDeDisco, lugarDeTema } from './orden-discos'
import { masComun } from './claves-disco'
import { generos } from './generos'

export interface Disco {
  titulo: string
  artista: string | null
  anio: string | null
  /** Sus géneros, el principal primero (el tag que más se repite entre sus temas, separado). */
  generos: string[]
  temas: Track[]
  /** El CD de cada tema, en el mismo orden. */
  cds: number[]
  /** «MP3 192»; con varios, del que más hay al que menos: «MP3, FLAC». */
  formato: string
  /** Segundos, sumando los que se saben. */
  duracion: number
  /** El tema del que se toma la tapa (el primero). */
  tapaId: number | null
  /** La nota más baja de sus temas (la que avisa), y cuántos la tienen. null: ninguno analizado todavía. */
  nota: { grade: Grade; cuantos: number } | null
  /** Las pistas que faltan, si los números lo dicen (1, 2, 4 de 5 → falta la 3). Por CD: «2-3». */
  faltan: string[]
}

const ORDEN_NOTA: Grade[] = ['F', 'D', 'C', 'B', 'A', 'A+']

/** El total de pistas que dice el tag («03/12» = 12), si lo dice. */
const totalDelTag = (track: string | null) => { const m = track?.match(/\/\s*0*(\d{1,3})\s*$/); return m ? Number(m[1]) : null }

/** Las pistas que faltan: por cada CD, los huecos entre 1 y la última (o el total del tag, si es mayor). Solo si son pocas. */
function pistasQueFaltan(temas: Track[], cds: number[]): string[] {
  const porCd = new Map<number, { hay: Set<number>; hasta: number }>()
  for (const [i, t] of temas.entries()) {
    const { n } = lugarDeTema(t), cd = cds[i]
    if (n == null || n >= 100) continue // sin número, o lado de vinilo (A1, B2): no se adivina
    const x = porCd.get(cd) ?? { hay: new Set<number>(), hasta: 0 }
    x.hay.add(n); x.hasta = Math.max(x.hasta, n, totalDelTag(t.track) ?? 0)
    porCd.set(cd, x)
  }
  const out: string[] = []
  const variosCd = porCd.size > 1
  for (const [cd, { hay, hasta }] of [...porCd].sort((a, b) => a[0] - b[0])) {
    for (let n = 1; n <= hasta; n++) if (!hay.has(n)) out.push(variosCd ? `${cd}-${n}` : String(n))
  }
  // muchos huecos: no es un disco incompleto, son temas sueltos con números de otro lado
  return out.length > Math.max(3, temas.length) ? [] : out
}

/** Los formatos de un disco. Los kbps van solo si todos los de ese formato tienen los mismos. */
function formatos(temas: Track[]): string {
  const m = new Map<string, Track[]>()
  for (const t of temas) { const f = format(t); m.set(f, [...(m.get(f) ?? []), t]) }
  return [...m].sort((a, b) => b[1].length - a[1].length).map(([f, ts]) => (new Set(ts.map((t) => t.kbps)).size === 1 ? formatoYKbps(ts[0]) : f)).join(', ')
}

/** El resumen de un disco a partir de sus temas (en cualquier orden), con su nombre y sus CD si no son los de los tags (`Grupo`, discos.ts). */
export function resumenDisco(temas: readonly Track[], propio: { nombre?: string; cds?: ReadonlyMap<number, number> } = {}): Disco {
  const { temas: orden, cds } = enOrdenDeDisco(temas, propio.cds)
  const notas = orden.map((t) => t.grade).filter((g): g is Grade => !!g)
  const peor = notas.length ? ORDEN_NOTA.find((g) => notas.includes(g))! : null
  const titulo = propio.nombre ?? masComun(orden.map((t) => (t.album ? albumDisc(t.album).base : null))) ?? ''
  return {
    titulo,
    artista: masComun(orden.map((t) => t.albumArtist)) ?? masComun(orden.map((t) => display(t).artist)),
    anio: masComun(orden.map((t) => t.year?.trim().slice(0, 4))),
    generos: generos(masComun(orden.map((t) => t.genre))),
    temas: orden,
    cds,
    formato: formatos(orden),
    duracion: orden.reduce((s, t) => s + (t.duration ?? 0), 0),
    tapaId: orden[0]?.id ?? null,
    nota: peor ? { grade: peor, cuantos: notas.filter((g) => g === peor).length } : null,
    faltan: pistasQueFaltan(orden, cds),
  }
}
