// La Bandeja, repartida en sus partes (D250): los nuevos (con cada disco junto), los mejores que los tuyos, «¿Es el mismo tema?», lo que ya
// tenés y lo que no se pudo leer, más lo que todavía se compara. De acá, y de una sola cuenta (@paila/shared/llegadas), salen el número
// de la solapa, la frase de arriba y los títulos. Un tema va en una sola parte; el disco lo muestra entero al abrirlo. «Llegó junto» es la
// misma regla que core/inboxadd.ts (carpetasJuntas). Tests: tests/bandeja-partes.test.ts.
import { cuentaLlegadas, esperan, parteDe, type CuentaLlegadas } from '@paila/shared/llegadas'
import type { InboxResult } from '@paila/shared/types'

/** Lo que llegó junto en una carpeta y trae algo nuevo: todos sus temas, los que faltaban (`nuevos`), los demás (`otros`) y cuántos se comparan todavía. */
export interface DiscoNuevo { carpeta: string; nombre: string; temas: InboxResult[]; nuevos: InboxResult[]; otros: InboxResult[]; porRevisar: number }

export interface PartesBandeja {
  /** Los temas nuevos de los discos y los sueltos: juntos son `cuenta.nuevos`. */
  discos: DiscoNuevo[]; sueltos: InboxResult[]
  mejores: InboxResult[]; mismo: InboxResult[]; yaEstan: InboxResult[]; errores: InboxResult[]
  cuenta: CuentaLlegadas
}

const sinBarra = (p: string) => p.replace(/[\\/]+$/, '')
const norm = (p: string) => sinBarra(p).replace(/\\/g, '/').toLowerCase()
export const carpetaDe = (p: string) => sinBarra(p).replace(/[\\/][^\\/]*$/, '')
export const nombreDe = (p: string) => sinBarra(p).split(/[\\/]/).pop() ?? p
/** ¿El archivo está en esa carpeta (o en una de adentro)? */
export const dentroDe = (file: string, folder: string) => norm(file).startsWith(norm(folder) + '/')
/** ¿La Bandeja vigila esa carpeta (es la suya o está adentro)? */
export const laVigila = (bandeja: string | null | undefined, carpeta: string) => !!bandeja && (norm(bandeja) === norm(carpeta) || dentroDe(carpeta, bandeja))

/**
 * Las partes. Un disco es una carpeta de adentro de la Bandeja con dos temas o más y alguno nuevo: en los nuevos va como un renglón. Si son
 * de artistas distintos y casi todo ya lo tenías (la carpeta de una lista de NAPIA), no es un disco: los nuevos van sueltos. Lo que
 * trae y ya tenías está también en su parte (mejores, ya los tenés…): ahí se cuenta. `porRevisar`: los archivos sin comparar todavía.
 */
export function repartir(rs: InboxResult[], bandeja: string | null, porRevisar: string[] = []): PartesBandeja {
  const de = (p: ReturnType<typeof parteDe>) => rs.filter((r) => parteDe(r) === p)
  const porCarpeta = new Map<string, InboxResult[]>()
  for (const r of rs) { const d = carpetaDe(r.path), x = porCarpeta.get(d); if (x) x.push(r); else porCarpeta.set(d, [r]) }
  const discos: DiscoNuevo[] = [], juntos = new Set<string>()
  for (const [carpeta, todos] of porCarpeta) {
    if (!bandeja || todos.length < 2 || !dentroDe(carpeta, bandeja)) continue
    const temas = [...todos].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), nuevos = temas.filter((t) => parteDe(t) === 'nuevos')
    if (!nuevos.length || (nuevos.length * 2 < temas.length && !deQuien(temas))) continue
    for (const t of nuevos) juntos.add(t.path)
    discos.push({ carpeta, nombre: nombreDe(carpeta), temas, nuevos, otros: temas.filter((t) => parteDe(t) !== 'nuevos'), porRevisar: porRevisar.filter((p) => norm(carpetaDe(p)) === norm(carpeta)).length })
  }
  discos.sort((a, b) => a.nombre.localeCompare(b.nombre))
  return { discos, sueltos: de('nuevos').filter((r) => !juntos.has(r.path)), mejores: de('mejores'), mismo: de('mismo'), yaEstan: de('yaEstan'), errores: de('error'), cuenta: cuentaLlegadas(rs) }
}

/** Lo que falta comparar: lo de `porRevisar` que no tiene resultado (lo ignorado ya no viene ahí), y solo de `soloDe` si se pidió. */
export function faltanComparar(porRevisar: string[], rs: InboxResult[], soloDe?: string | null): string[] {
  const hechos = new Set(rs.map((r) => norm(r.path)))
  return porRevisar.filter((p) => !hechos.has(norm(p)) && (!soloDe || dentroDe(p, soloDe)))
}

/** El número de la solapa Bandeja: los temas que esperan que decidas algo, más lo que soltaste en la ventana. */
export const esperanEnBandeja = (rs: InboxResult[], soltados = 0): number => esperan(cuentaLlegadas(rs), soltados)

/**
 * Cómo se llama el disco: el nombre de la carpeta sin el año ni el artista adelante («2008 - El templo del pop», «Miranda! - Sin
 * restricciones»). Si no queda nada, la carpeta tal cual.
 */
export function tituloDisco(d: Pick<DiscoNuevo, 'nombre' | 'temas'>): string {
  const artista = deQuien(d.temas), norma = (s: string) => s.trim().toLowerCase()
  const anio = /^[([]?(?:19|20)\d{2}[)\]]?\s*[-–_.]?\s*/
  let s = d.nombre.replace(anio, '')
  const m = s.match(/^(.+?)\s+[-–]\s+(.+)$/)
  if (artista && m && norma(m[1]) === norma(artista)) s = m[2].replace(anio, '')
  return s.trim() || d.nombre
}

/** El artista, si es el mismo en más de la mitad de los temas (en un compilado, nada). */
export function deQuien(temas: InboxResult[]): string {
  const veces = new Map<string, { nombre: string; n: number }>()
  for (const t of temas) { const a = (t.artist ?? t.missing?.artist ?? '').trim(); if (!a) continue; const x = veces.get(a.toLowerCase()); if (x) x.n++; else veces.set(a.toLowerCase(), { nombre: a, n: 1 }) }
  const [mas] = [...veces.values()].sort((a, b) => b.n - a.n)
  return mas && mas.n > temas.length / 2 ? mas.nombre : ''
}
