// La Bandeja, el caso común (el autor, 14/12: «es tediosa… te los marca sin pareja, estoy sumando música»): lo nuevo que llegó junto
// en una carpeta (un disco que bajó NAPIA) se muestra como un disco, con un solo botón para pasarlo; y lo que todavía no se comparó va
// aparte, con cuántos faltan, sin esconder lo ya revisado. La misma regla de "llegó junto" que core/inboxadd.ts (carpetasJuntas).
import { cuentaLlegadas, esNuevo } from '@paila/shared/llegadas'
import type { InboxResult } from '@paila/shared/types'

/** Lo nuevo de una carpeta de la Bandeja: `temas` ya revisados; `porRevisar`, los de esa carpeta que todavía se comparan. */
export interface DiscoNuevo { carpeta: string; nombre: string; temas: InboxResult[]; porRevisar: number }

const sinBarra = (p: string) => p.replace(/[\\/]+$/, '')
const norm = (p: string) => sinBarra(p).replace(/\\/g, '/').toLowerCase()
export const carpetaDe = (p: string) => sinBarra(p).replace(/[\\/][^\\/]*$/, '')
export const nombreDe = (p: string) => sinBarra(p).split(/[\\/]/).pop() ?? p
/** ¿Está en una carpeta de adentro de la Bandeja (no suelto en la Bandeja misma)? */
const adentro = (dir: string, bandeja: string) => norm(dir).startsWith(norm(bandeja) + '/')

/**
 * Lo nuevo, agrupado: una carpeta de adentro de la Bandeja con dos temas o más, y alguno nuevo, va como un disco con TODOS sus temas
 * (también los «para mirar», los que no mejoran el tuyo y los mejores que el tuyo: antes se iban a sus secciones y el disco quedaba
 * partido, el autor, 18/12); lo demás queda suelto (y se muestra en su sección de siempre). `porRevisar`: los archivos que la
 * Bandeja todavía no comparó (cuentan para el disco de su carpeta, para decir "faltan comparar 3").
 */
export function agruparNuevos(rs: InboxResult[], bandeja: string | null, porRevisar: string[] = []): { discos: DiscoNuevo[]; sueltos: InboxResult[] } {
  const porCarpeta = new Map<string, InboxResult[]>()
  for (const r of rs) { const d = carpetaDe(r.path); porCarpeta.set(d, [...(porCarpeta.get(d) ?? []), r]) }
  const discos: DiscoNuevo[] = [], juntos = new Set<string>()
  for (const [d, temas] of porCarpeta) {
    if (!bandeja || temas.length < 2 || !temas.some(esNuevo) || !adentro(d, bandeja)) continue
    for (const t of temas) juntos.add(t.path)
    const faltan = porRevisar.filter((p) => norm(carpetaDe(p)) === norm(d)).length
    discos.push({ carpeta: d, nombre: nombreDe(d), temas: [...temas].sort((a, b) => a.name.localeCompare(b.name)), porRevisar: faltan })
  }
  discos.sort((a, b) => a.nombre.localeCompare(b.nombre))
  return { discos, sueltos: rs.filter((r) => !juntos.has(r.path)) }
}

/** Lo que falta comparar: lo de `porRevisar` que no tiene resultado (lo ignorado ya no viene ahí), y solo de `soloDe` si se pidió. */
export function faltanComparar(porRevisar: string[], rs: InboxResult[], soloDe?: string | null): string[] {
  const hechos = new Set(rs.map((r) => norm(r.path)))
  return porRevisar.filter((p) => !hechos.has(norm(p)) && (!soloDe || norm(p).startsWith(norm(soloDe) + '/')))
}

/**
 * El número de la solapa Bandeja: lo que espera que lo mires. Un disco que llegó junto cuenta uno, como en la pantalla; lo suelto, lo
 * nuevo, lo mejor que lo tuyo y lo que hay para mirar, más lo que soltaste en la ventana (`soltados`). Lo que no sirve no cuenta.
 * Sale de las mismas cuentas que la Bandeja.
 */
export function esperanEnBandeja(rs: InboxResult[], bandeja: string | null, soltados = 0): number {
  const { discos, sueltos } = agruparNuevos(rs, bandeja), c = cuentaLlegadas(sueltos)
  return discos.length + c.nuevos + c.mejores + c.mirar + soltados
}
