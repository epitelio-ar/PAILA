// Duplicados: qué copias de un grupo van a la papelera según lo elegido, y la cuenta de la pantalla contra la barra de arriba
// (`planDeDuplicados`: qué falta sumar y qué «ya está en lo que vas a aplicar»).
// Puro (sin pantalla). Tests: tests/duplicados-versiones-queda.test.ts, tests/duplicados-ninguna.test.ts y tests/duplicados-barra.test.ts.
import type { DupGroup, PendingChange } from '@paila/shared/types'
import { aplicaLaBarra } from './aplicarOpciones'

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

/** Un grupo se reconoce por sus archivos (el orden de la lista cambia al sacar uno). */
export const claveGrupo = (g: DupGroup) => g.items.map((i) => i.id).sort((a, b) => a - b).join(',')

/**
 * De lo que va a la papelera en la lista única, dos cuentas que no son la misma (revisión de E200):
 * `enLista`, todo lo que está (también lo que Ordenar propuso sola y lo que falló): sirve para mostrar qué copia se queda y para
 * sacarlo si dejás el grupo como está. `elegidas`, lo que la barra de arriba va a aplicar (aplicarOpciones.ts): solo eso «ya está
 * en lo que vas a aplicar». Antes la pantalla usaba la primera para las dos cosas: decía «ya están los 3» con 2 que nadie había
 * elegido, escondía el botón «Sumar» y arriba la barra aplicaba 1.
 */
export function enLaLista(pending: PendingChange[]) {
  const papelera = pending.filter((p) => p.field === 'papelera')
  return { enLista: new Set(papelera.map((p) => p.fileId)), elegidas: new Set(papelera.filter((p) => aplicaLaBarra(p)).map((p) => p.fileId)) }
}

/** Lo elegido en la pantalla: la copia que se queda en cada grupo (por su lugar), los grupos que no se tocan, lo tildado en versiones y los ocultos. */
export interface EleccionDuplicados { keep: Map<number, number>; skip: Set<number>; sobran: Map<string, Set<number>>; ocultos: Set<string> }

/**
 * Lo que va a la papelera según lo elegido (`items`: [tema, copia que se queda]) y cuánto de eso `cambia` respecto de lo que la
 * barra de arriba ya va a aplicar. Con `cambia` en 0, todo `ids` ya está elegido: la pantalla dice «Ya está en lo que vas a aplicar
 * (N)» y la barra cuenta esos mismos N. Si no, va el botón «Sumar»: lo que propuso Ordenar sola cuenta como que falta sumarlo
 * (al sumarlo queda elegido), y lo elegido antes que ya no va, como que hay que sacarlo.
 */
export function planDeDuplicados(groups: DupGroup[], e: EleccionDuplicados, pending: PendingChange[]) {
  const { enLista, elegidas } = enLaLista(pending)
  const items: [number, number | null][] = []; let size = 0, cambia = 0
  groups.forEach((g, i) => {
    if (e.ocultos.has(claveGrupo(g))) return
    const k = e.keep.get(i) ?? (g.level === 'version' ? null : g.keep)
    const van = e.skip.has(i) ? [] : vanDelGrupo(g, k, e.sobran.get(claveGrupo(g)), enLista)
    for (const it of van) { items.push([it.id, k === TODAS ? null : k]); size += it.size; if (!elegidas.has(it.id) || (g.todas ? TODAS : g.propuesto) !== k) cambia++ }
    cambia += g.items.filter((it) => elegidas.has(it.id) && !van.includes(it)).length
  })
  return { ids: items.map((x) => x[0]), items, size, cambia }
}
