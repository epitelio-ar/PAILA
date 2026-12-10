// Duplicados: qué copias de un grupo van a la papelera según lo elegido.
// Puro (sin pantalla). Tests: tests/duplicados-versiones-queda.test.ts y tests/duplicados-ninguna.test.ts.
import type { DupGroup } from '@paila/shared/types'

/** «Borrar las dos / todas» (el autor, 10/12: «si no quiero ninguna de las dos versiones… las quiero borrar»): todas a la papelera. */
export const TODAS = 0

/**
 * Versiones (el autor, 09/12: «si estoy eligiendo con Se queda…»): elegir cuál se queda manda las demás a la papelera.
 * Con tres o más arrancan todas tildadas y destildás las que son otra versión (05/12: «de los 6 hay 2 que sí se repiten»).
 */
export const sobranAlElegir = (g: DupGroup, queda: number) => new Set(g.items.filter((it) => it.id !== queda).map((it) => it.id))

/** Las copias de un grupo que van a la papelera con la que se queda elegida (`sobran`: las tildadas, si se tocó el grupo). */
export function vanDelGrupo(g: DupGroup, queda: number | null, sobran: Set<number> | undefined, enLista: Set<number>) {
  if (queda == null) return []
  if (queda === TODAS) return g.items
  const esLaMisma = (id: number) => g.items.length === 2 || (sobran ? sobran.has(id) : enLista.has(id))
  return g.items.filter((it) => it.id !== queda && (g.level !== 'version' || esLaMisma(it.id)))
}
