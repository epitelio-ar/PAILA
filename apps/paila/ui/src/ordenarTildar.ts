// Ordenar: qué tilda cada botón que tilda varios de una, y qué renglones iguales se juntan en uno. Los nombres de internet que
// cambian letras o sacan un artista (`mirar`, core/mirar-de-a-uno.ts) no entran en ninguno: se ven aparte y se tildan de a uno
// (el autor, 26/12: «Tildar los 19 de título» sumaba «Magalenha» → «Magdelenha»). Y el mismo cambio en varios temas es un solo
// renglón que dice cuántos son («BPM del tag 0 → (vacío)», 9 veces). Puro: lo usa OrdenarGrupos.tsx. Tests: ordenar-tildar.test.ts.
import type { FilaRevision } from '@paila/shared/types'

/** Las correcciones del año (un año que el tema ya tenía: D137) van aparte de llenar los años vacíos. */
export const CORRIGE = 'year:corrige'

/** Lo sin tildar que se acepta de una, por tipo de dato (el número del botón es lo que de verdad tilda), y lo que queda para mirar. */
export function porTipo(filas: FilaRevision[]): { tipos: Map<string, string[]>; aMirar: FilaRevision[] } {
  const tipos = new Map<string, string[]>(), aMirar: FilaRevision[] = []
  for (const f of filas) {
    if (f.on || f.error) continue
    if (f.mirar) { aMirar.push(f); continue }
    const k = f.campo === 'year' && f.antes ? CORRIGE : f.campo
    tipos.set(k, [...(tipos.get(k) ?? []), f.clave])
  }
  return { tipos, aMirar }
}

/**
 * La tilde del grupo entero: tilda todo menos lo que hay que mirar de a uno, y destilda todo. `todos`: ya está tildado todo lo que
 * ella tilda. `apagada`: no hay nada que pueda tildar ni destildar (el grupo es solo para mirar de a uno y no hay ninguno tildado).
 */
export function tildeDelGrupo(filas: FilaRevision[]): { todos: boolean; apagada: boolean; alTocar: { claves: string[]; on: boolean } } {
  const deUna = filas.filter((f) => !f.mirar), on = filas.filter((f) => f.on).length
  const todos = filas.length > 0 && (deUna.length ? deUna.every((f) => f.on) : on === filas.length)
  return { todos, apagada: !filas.length || (!deUna.length && on === 0),
    alTocar: todos || !deUna.length ? { claves: filas.map((f) => f.clave), on: false } : { claves: deUna.map((f) => f.clave), on: true } }
}

export type Renglon = { tipo: 'uno'; f: FilaRevision } | { tipo: 'varios'; clave: string; filas: FilaRevision[] }
/** A partir de cuántos temas con el mismo cambio se muestra un renglón solo. */
export const JUNTAR_DESDE = 3

/**
 * Junta los renglones que dicen lo mismo (el mismo dato, el mismo antes y el mismo después) en uno que dice cuántos temas son. No
 * junta lo que va a la papelera ni lo que se mueve (cada archivo es otro), ni lo que tiene un error o una nota propia. El renglón
 * junto va donde estaba el primero.
 */
export function juntarIguales(filas: FilaRevision[], desde = JUNTAR_DESDE): Renglon[] {
  const llave = (f: FilaRevision) => (f.campo === 'papelera' || f.campo === 'mover' || f.error || f.nota || f.mirar ? null : `${f.campo}\u0000${f.antes ?? ''}\u0000${f.despues ?? ''}`)
  const grupos = new Map<string, FilaRevision[]>()
  for (const f of filas) { const k = llave(f); if (k) grupos.set(k, [...(grupos.get(k) ?? []), f]) }
  const puestos = new Set<string>(), out: Renglon[] = []
  for (const f of filas) {
    const k = llave(f), g = k ? grupos.get(k)! : null
    if (!k || !g || g.length < desde) out.push({ tipo: 'uno', f })
    else if (!puestos.has(k)) { puestos.add(k); out.push({ tipo: 'varios', clave: `junto|${g[0].clave}`, filas: g }) }
  }
  return out
}
