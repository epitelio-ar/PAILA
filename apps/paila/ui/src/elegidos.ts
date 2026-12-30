// Los temas elegidos con su casilla, sin pantalla: tildar uno, un tramo con Mayús, todos los que se ven, y en qué orden van. Lo elegido no
// depende de lo que se ve: buscar, filtrar o cambiar el orden no lo pierde. Lo usa hooks/useElegidos.ts en Temas, una playlist, un disco,
// Grilla y Pendrive y celular. Con 100.000 temas cada paso cuesta milisegundos (tests/elegir-temas.test.ts).

export interface Elegidos {
  ids: ReadonlySet<number>
  /** El último tocado: Mayús elige desde ahí. */
  ancla: number | null
}

export const NADA_ELEGIDO: Elegidos = { ids: new Set(), ancla: null }

/** Suma temas a lo elegido. */
export function sumar(e: Elegidos, ids: readonly number[], ancla: number | null = e.ancla): Elegidos {
  const s = new Set(e.ids)
  for (const id of ids) s.add(id)
  return { ids: s, ancla }
}

/** Saca temas de lo elegido (los que ya no están en PAILA, o los que se ven). */
export function sacar(e: Elegidos, ids: readonly number[]): Elegidos {
  if (!ids.some((id) => e.ids.has(id))) return e
  const s = new Set(e.ids)
  for (const id of ids) s.delete(id)
  return { ids: s, ancla: e.ancla }
}

/** Tilda o destilda uno. Con `tramo` (Mayús), suma todo lo que hay entre el último tocado y este, en el orden en que se ve. */
export function tocar(e: Elegidos, id: number, orden: readonly number[], tramo = false): Elegidos {
  if (tramo && e.ancla != null) {
    const a = orden.indexOf(e.ancla), b = orden.indexOf(id)
    if (a >= 0 && b >= 0) return sumar(e, orden.slice(Math.min(a, b), Math.max(a, b) + 1), id)
  }
  return e.ids.has(id) ? { ...sacar(e, [id]), ancla: id } : sumar(e, [id], id)
}

/** Cuántos de los elegidos están a la vista. */
export function aLaVista(e: Elegidos, orden: readonly number[]): number {
  if (!e.ids.size) return 0
  let n = 0
  for (const id of orden) if (e.ids.has(id)) n++
  return n
}

/** La casilla de arriba: si todos los que se ven están elegidos, los suelta; si no, los suma. Lo que no se ve queda como estaba. */
export const tocarTodos = (e: Elegidos, orden: readonly number[]): Elegidos => (orden.length && aLaVista(e, orden) === orden.length ? sacar(e, orden) : sumar(e, orden))

/** Los elegidos en el orden en que se ven; después, los que no están a la vista, en el orden en que se eligieron. */
export function enOrden(e: Elegidos, orden: readonly number[]): number[] {
  if (!e.ids.size) return []
  const vistos = new Set<number>()
  for (const id of orden) if (e.ids.has(id)) vistos.add(id)
  return vistos.size === e.ids.size ? [...vistos] : [...vistos, ...[...e.ids].filter((id) => !vistos.has(id))]
}
