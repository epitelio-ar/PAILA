// Duplicados: qué se le dice a la base con cada clic, y la cuenta de la pantalla contra la barra de arriba (`planDeDuplicados`: qué falta
// sumar y qué «ya está en lo que vas a aplicar»). Qué copias van lo dice la base (core/repetidos-mirar.ts): acá no se decide.
// Puro (sin pantalla). Tests: tests/duplicados-versiones-queda.test.ts, tests/duplicados-ninguna.test.ts, tests/duplicados-barra.test.ts y tests/repetidos-azar.test.ts.
import type { Dicho, DupGroup, GrupoAlDia, PendingChange } from '@paila/shared/types'
import { aplicaLaBarra } from './aplicarOpciones'

/** «Borrar las dos / todas» (el autor, 10/12: «si no quiero ninguna de las dos versiones… las quiero borrar»): todas a la papelera. */
export const TODAS = 0

/** Un grupo se reconoce por sus archivos (el orden de la lista cambia al sacar uno). */
export const claveGrupo = (g: DupGroup) => g.items.map((i) => i.id).sort((a, b) => a - b).join(',')

/**
 * Lo que muestra cada grupo, como lo dice la base: la copia que se queda, si espera en «Decidir después» y las que van. Lo que PAILA no da por
 * seguro no se tilda solo (riesgo 1, MASTERPLAN-5): arranca en «después» hasta que elijas una.
 */
export function eleccionDe(grupos: GrupoAlDia[]): Omit<EleccionDuplicados, 'ocultos'> {
  const keep = new Map<number, number>(), skip = new Set<number>(), sobran = new Map<string, Set<number>>()
  grupos.forEach((g, i) => {
    if (g.queda != null) keep.set(i, g.queda)
    if (g.despues || (g.decidir && !g.elegida && !g.van.length)) skip.add(i)
    sobran.set(claveGrupo(g), new Set(g.elegida ? g.elegida.van : g.van.map((v) => v.id)))
  })
  return { keep, skip, sobran }
}

/**
 * Qué se le dice a la base al elegir cuál se queda (TODAS: ninguna; null: volver atrás). Elegir manda las demás a la papelera (el autor, 09/12:
 * «si estoy eligiendo con Se queda…»), con tres o más destildás las que son otra (05/12). No se tildan solas la copia nueva sin contestar ni las
 * que ya dijo que no se van (`dichas`), aunque toque la misma de nuevo, elija otra o vuelva atrás. La única que cambia sin que la toquen es la que
 * antes se quedaba: se va, porque elegir otra es cambiar de idea sobre esa (si quiere las dos, la destilda).
 */
export function alElegir(g: DupGroup & Pick<GrupoAlDia, 'dichas'>, queda: number | null): [number, Dicho | null][] {
  if (queda === TODAS) return g.items.map((it) => [it.id, 'todas'])
  const dichas = new Map<number, Dicho>(g.dichas)
  if (queda == null) return g.items.map((it) => [it.id, dichas.get(it.id) ?? null])
  return [[queda, 'queda'], ...g.items.filter((it) => it.id !== queda && !g.nuevas?.includes(it.id)).map((it): [number, Dicho] => [it.id, dichas.get(it.id) ?? 'va'])]
}

/** Y al tildar o destildar una: ese cambio, con las que se ven tildadas y la que se queda. De las demás no dijo nada nuevo. */
export function alTildar(g: DupGroup, keep: number | null, van: Set<number>, id?: number, si = true): [number, Dicho | null][] {
  const va: Dicho = keep === TODAS ? 'todas' : 'va'
  return g.items.flatMap((it): [number, Dicho][] => (it.id === id ? [[it.id, si ? va : 'deja']] : it.id === keep ? [[it.id, 'queda']] : van.has(it.id) ? [[it.id, va]] : []))
}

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

/** Lo que muestra la pantalla: la copia que se queda en cada grupo (por su lugar), los que esperan en «Decidir después», las tildadas y los grupos ocultos. */
export interface EleccionDuplicados { keep: Map<number, number>; skip: Set<number>; sobran: Map<string, Set<number>>; ocultos: Set<string> }

/**
 * Lo que va a la papelera según lo elegido (`items`: [tema, copia que se queda]) y cuánto de eso `cambia` respecto de lo que la
 * barra de arriba ya va a aplicar. Con `cambia` en 0, todo `ids` ya está elegido: la pantalla dice «Ya está en lo que vas a aplicar
 * (N)» y la barra cuenta esos mismos N. Si no, va el botón «Sumar»: lo que propuso Ordenar sola cuenta como que falta sumarlo
 * (al sumarlo queda elegido), y lo elegido antes que ya no va, como que hay que sacarlo.
 * `faltan`: lo que el botón «Sumar» dice que suma: lo que todavía no está en la lista; si ya está todo (lo puso Ordenar sola),
 * lo que falta elegir. Antes decía el total: «Sumar 2 archivos» con uno que ya estaba en la lista.
 * `contadas`: de `ids`, las que ya cuentan en Arreglar y en el Inicio (están en la lista, o «Ordenar todo» las suma sola). El resto
 * espera a la persona. Se dicen las dos: afuera decía 12 y adentro «Sobran 15», sin decir por qué (27/12).
 */
export function planDeDuplicados(groups: GrupoAlDia[], e: Pick<EleccionDuplicados, 'ocultos'>, pending: PendingChange[]) {
  const { enLista, elegidas } = enLaLista(pending)
  const items: [number, number | null][] = []; let size = 0, cambia = 0, contadas = 0
  const nuevos = { n: 0, size: 0 }, sinElegir = { n: 0, size: 0 }, todosVan = new Set<number>(), tocadas = new Set<number>()
  for (const g of groups) {
    if (e.ocultos.has(claveGrupo(g))) continue
    for (const it of g.items) tocadas.add(it.id)
    for (const v of g.van) {
      if (todosVan.has(v.id)) continue // está en dos grupos: va una vez
      const de = g.items.find((it) => it.id === v.id)?.size ?? 0
      todosVan.add(v.id); items.push([v.id, v.por]); size += de
      if (v.ya) contadas++
      if (!enLista.has(v.id)) { nuevos.n++; nuevos.size += de }
      if (!elegidas.has(v.id)) { cambia++; sinElegir.n++; sinElegir.size += de }
    }
  }
  cambia += [...tocadas].filter((id) => elegidas.has(id) && !todosVan.has(id)).length
  return { ids: items.map((x) => x[0]), items, size, cambia, contadas, faltan: nuevos.n ? nuevos : sinElegir.n ? sinElegir : { n: items.length, size } }
}
