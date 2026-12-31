// Los temas elegidos con su casilla, sin pantalla: tildar uno, un tramo con Mayús, todos los que se ven, y en qué orden van. Lo elegido no
// depende de lo que se ve: buscar, filtrar o cambiar el orden no lo pierde. Lo usan PAILA (hooks/useElegidos.ts: Temas, una
// playlist, un disco, Grilla y Pendrive y celular; cada tema por su número) y NAPIA (Buscar; por su artista y título). Con 100.000 temas cada paso cuesta milisegundos (tests/elegir-temas.test.ts).

type Id = number | string
export interface Elegidos<K extends Id = number> {
  ids: ReadonlySet<K>
  /** El último tocado: Mayús elige desde ahí. */
  ancla: K | null
}

export const NADA_ELEGIDO: Elegidos = { ids: new Set(), ancla: null }

/** Suma temas a lo elegido. */
export function sumar<K extends Id>(e: Elegidos<K>, ids: readonly K[], ancla: K | null = e.ancla): Elegidos<K> {
  const s = new Set(e.ids)
  for (const id of ids) s.add(id)
  return { ids: s, ancla }
}

/** Saca temas de lo elegido (los que ya no están en PAILA, o los que se ven). */
export function sacar<K extends Id>(e: Elegidos<K>, ids: readonly K[]): Elegidos<K> {
  if (!ids.some((id) => e.ids.has(id))) return e
  const s = new Set(e.ids)
  for (const id of ids) s.delete(id)
  return { ids: s, ancla: e.ancla }
}

/** Tilda o destilda uno. Con `tramo` (Mayús), suma todo lo que hay entre el último tocado y este, en el orden en que se ve. */
export function tocar<K extends Id>(e: Elegidos<K>, id: K, orden: readonly K[], tramo = false): Elegidos<K> {
  if (tramo && e.ancla != null) {
    const a = orden.indexOf(e.ancla), b = orden.indexOf(id)
    if (a >= 0 && b >= 0) return sumar(e, orden.slice(Math.min(a, b), Math.max(a, b) + 1), id)
  }
  return e.ids.has(id) ? { ...sacar(e, [id]), ancla: id } : sumar(e, [id], id)
}

/** Cuántos de los elegidos están a la vista. */
export function aLaVista<K extends Id>(e: Elegidos<K>, orden: readonly K[]): number {
  if (!e.ids.size) return 0
  let n = 0
  for (const id of orden) if (e.ids.has(id)) n++
  return n
}

/** La casilla de arriba: si todos los que se ven están elegidos, los suelta; si no, los suma. Lo que no se ve queda como estaba. */
export const tocarTodos = <K extends Id>(e: Elegidos<K>, orden: readonly K[]): Elegidos<K> => (orden.length && aLaVista(e, orden) === orden.length ? sacar(e, orden) : sumar(e, orden))

/** Los elegidos en el orden en que se ven; después, los que no están a la vista, en el orden en que se eligieron. */
export function enOrden<K extends Id>(e: Elegidos<K>, orden: readonly K[]): K[] {
  if (!e.ids.size) return []
  const vistos = new Set<K>()
  for (const id of orden) if (e.ids.has(id)) vistos.add(id)
  return vistos.size === e.ids.size ? [...vistos] : [...vistos, ...[...e.ids].filter((id) => !vistos.has(id))]
}
