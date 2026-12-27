// Cuántas copias de más hay y cuántos grupos esperan a la persona: la única cuenta de duplicados. La leen el Inicio (core/estado-grupos.ts),
// Espacio (core/space.ts) y la foto del mes (core/foto-mensual.ts); en qué está cada grupo lo dice core/identidad/politica.ts. Antes cada
// una tenía su regla y daban tres números (26/12). Tests: tests/numeros-una-sola-cuenta.test.ts.
import { estadoDeGrupo } from './identidad/politica'
import type { DupItem, GrupoAlDia } from '@paila/shared/types'

export interface CopiaDeMas { item: DupItem; /** la que se queda (sin ella: se van todas) */ queda?: DupItem }
export interface CuentaRepetidos {
  /** Las copias que ya están para la papelera o que Ordenar suma sola. */
  copias: CopiaDeMas[]
  /** Las que contarían y dejaste como están. */
  dejadas: CopiaDeMas[]
  /** Los grupos que decide la persona escuchándolos. */
  aDecidir: number
}

export function cuentaRepetidos(grupos: GrupoAlDia[], dejar: ReadonlySet<number>): CuentaRepetidos {
  const out: CuentaRepetidos = { copias: [], dejadas: [], aDecidir: 0 }
  const contadas = new Set<number>() // un archivo puede estar en dos grupos: se cuenta una vez
  const sumar = (a: CopiaDeMas[], g: GrupoAlDia, id: number, por: number | null) => {
    const item = g.items.find((i) => i.id === id), queda = g.items.find((i) => i.id === por)
    if (item && !contadas.has(id)) { contadas.add(id); a.push({ item, ...(queda ? { queda } : {}) }) }
  }
  for (const g of grupos) {
    if (estadoDeGrupo(g) === 'decidir') out.aDecidir++
    // las que ya están en la lista o suma Ordenar sola; las que tildó y falta sumar esperan a la persona
    const ya = g.van.filter((v) => v.ya)
    for (const v of ya) sumar(out.copias, g, v.id, v.por)
    if (ya.length) for (const i of g.items) if (dejar.has(i.id) && i.id !== g.queda) sumar(out.dejadas, g, i.id, g.queda)
  }
  return out
}
