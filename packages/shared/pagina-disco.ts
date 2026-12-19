// La pantalla de un disco y la de un artista (el autor, 16/12: «al cliquear un disco por qué no va AL disco en vez de buscarlo»;
// 18/12 eligió «disco + artista a medias»). Sin React y sin la base: de los temas (los de la búsqueda exacta `disco:"…"` o
// `artista:"…"`, orden-discos.ts) arma lo que se muestra. Un disco: sus temas en orden (CD 1, CD 2…), año, género, duración, la
// nota y las pistas que faltan. Un artista: sus discos por año y sus temas sueltos (sin disco, en compilados o de discos de los que
// tenés uno o dos temas).
import type { Grade, Track } from './types'
import { display, folder } from './trackinfo'
import { albumDisc, claveDisco, compararEnDisco, discParent, lugarEnDisco } from './orden-discos'
import { claveArtista } from './claves-disco'

export interface Disco {
  /** Lo que identifica al disco en la lista del artista. */
  clave: string
  titulo: string
  artista: string | null
  anio: string | null
  genero: string | null
  temas: Track[]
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

/** El valor que más se repite (vacíos aparte); empatados, el primero que apareció. */
function masComun(xs: (string | null | undefined)[]): string | null {
  const c = new Map<string, number>()
  let mejor: string | null = null, max = 0
  for (const x of xs) { const v = x?.trim(); if (!v) continue; const n = (c.get(v) ?? 0) + 1; c.set(v, n); if (n > max) { max = n; mejor = v } }
  return mejor
}

/** El total de pistas que dice el tag («03/12» = 12), si lo dice. */
const totalDelTag = (track: string | null) => { const m = track?.match(/\/\s*0*(\d{1,3})\s*$/); return m ? Number(m[1]) : null }

/** Las pistas que faltan: por cada CD, los huecos entre 1 y la última (o el total del tag, si es mayor). Solo si son pocas. */
function pistasQueFaltan(temas: Track[]): string[] {
  const porCd = new Map<number, { hay: Set<number>; hasta: number }>()
  for (const t of temas) {
    const l = lugarEnDisco(t.track, t.rel.slice(t.rel.lastIndexOf('/') + 1))
    if (!l || l.n >= 100) continue // sin número, o lado de vinilo (A1, B2): no se adivina
    const cd = l.disc ?? (t.album ? albumDisc(t.album).disc : null) ?? 1
    const x = porCd.get(cd) ?? { hay: new Set<number>(), hasta: 0 }
    x.hay.add(l.n); x.hasta = Math.max(x.hasta, l.n, totalDelTag(t.track) ?? 0)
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

/** El resumen de un disco a partir de sus temas (en cualquier orden). */
export function resumenDisco(temas: readonly Track[], clave = ''): Disco {
  const orden = [...temas].sort(compararEnDisco)
  const notas = orden.map((t) => t.grade).filter((g): g is Grade => !!g)
  const peor = notas.length ? ORDEN_NOTA.find((g) => notas.includes(g))! : null
  const titulo = masComun(orden.map((t) => (t.album ? albumDisc(t.album).base : null))) ?? ''
  return {
    clave, titulo,
    artista: masComun(orden.map((t) => t.albumArtist)) ?? masComun(orden.map((t) => display(t).artist)),
    anio: masComun(orden.map((t) => t.year?.trim().slice(0, 4))),
    genero: masComun(orden.map((t) => t.genre)),
    temas: orden,
    duracion: orden.reduce((s, t) => s + (t.duration ?? 0), 0),
    tapaId: orden[0]?.id ?? null,
    nota: peor ? { grade: peor, cuantos: notas.filter((g) => g === peor).length } : null,
    faltan: pistasQueFaltan(orden),
  }
}

/** Desde cuántos temas un disco del artista va como disco (con tapa); con menos, sus temas van entre los sueltos. */
export const MINIMO_DISCO = 3

/**
 * Los discos de un artista, por año (los sin año al final), y sus temas sueltos. Un disco es suyo si su artista del disco (o, sin
 * eso, el de la mayoría de sus temas) es él; un compilado donde aparece con un tema, o un disco del que tenés uno o dos temas,
 * suma esos temas a los sueltos.
 */
export function discosDelArtista(temas: readonly Track[], artista: string): { discos: Disco[]; sueltos: Track[] } {
  const quien = claveArtista(artista)
  const grupos = new Map<string, Track[]>(), sueltos: Track[] = []
  for (const t of temas) {
    if (!t.album?.trim()) { sueltos.push(t); continue }
    const k = `${claveDisco(t.album)}\u0000${discParent(folder(t))}`
    const g = grupos.get(k)
    if (g) g.push(t); else grupos.set(k, [t])
  }
  const discos: Disco[] = []
  for (const [k, g] of grupos) {
    const dueno = masComun(g.map((t) => claveArtista(t.albumArtist))) ?? masComun(g.map((t) => claveArtista(display(t).artist)))
    if (g.length < MINIMO_DISCO || dueno !== quien) { sueltos.push(...g); continue }
    discos.push(resumenDisco(g, k))
  }
  discos.sort((a, b) => (a.anio ?? '9999').localeCompare(b.anio ?? '9999') || a.titulo.localeCompare(b.titulo))
  sueltos.sort((a, b) => (display(a).title).localeCompare(display(b).title))
  return { discos, sueltos }
}
