// Lo que llegó a la Bandeja, repartido y contado: una sola cuenta para el número de la solapa, la frase de arriba y los títulos de la
// Bandeja (Inbox.tsx), Sonido (ipc/sonido.ts) y el Inicio. Cada tema va en una sola parte (`parteDe`). Es solo dónde se muestra: lo que
// PAILA decide de cada archivo, y lo que reemplaza sola, sigue en core/inboxflow.ts. Las copias mejores se cuentan por tema tuyo, no por
// archivo: si llegaron dos para el mismo, va una sola (core/inboxflow.ts, `plan`). Puro.
import type { InboxAddPlan, InboxResult, TuyoAlLado } from './types'

/** Las partes de la Bandeja, en el orden en que se muestran: nuevos · mejores que los tuyos · ¿es el mismo tema? · ya los tenés · no se pudieron leer. */
export type ParteBandeja = 'nuevos' | 'mejores' | 'mismo' | 'yaEstan' | 'error'

export interface CuentaLlegadas {
  /** Temas tuyos con una copia mejor (van a lo que vas a aplicar) y cuántos archivos son. */
  mejores: number; archivosMejores: number
  /** Temas que no tenías. */
  nuevos: number
  noSirven: number; mirar: number; error: number
}

/** Un tema que no tenías (te faltaba, o PAILA no lo conocía), según PAILA. En pantalla se suma lo de `parteDe`. */
export const esNuevo = (r: Pick<InboxResult, 'decision'>) => r.decision === 'falta' || r.decision === 'sin-pareja'

type ParaRepartir = Pick<InboxResult, 'decision' | 'match'>

/**
 * En qué parte de la Bandeja va. Lo que «se parece un poco» a un tema tuyo que se llama de otra manera es música nueva (`match.otroNombre`,
 * core/inbox-otro-nombre.ts): preguntar si «Retrida» es «Morning sex truck» no ayuda a nadie. Sin alguno de los nombres, se pregunta.
 */
export function parteDe(r: ParaRepartir): ParteBandeja {
  switch (r.decision) {
    case 'falta': case 'sin-pareja': return 'nuevos'
    case 'reemplazar': return r.match ? 'mejores' : 'error'
    case 'mirar': return r.match?.kind === 'dudoso' && r.match.otroNombre ? 'nuevos' : 'mismo'
    case 'no-sirve': return 'yaEstan'
    default: return 'error'
  }
}

/**
 * El tema tuyo que se nombra al lado de un nuevo: el que se le parece un poco, o el que hoy se llama igual (`igual`: ese nuevo no viene
 * tildado). Para la fila de la Bandeja y para la ventana de pasar.
 */
export function tuyoAlLado(r: Pick<InboxResult, 'match' | 'yaTenes'>): TuyoAlLado | null {
  if (r.yaTenes) return { ...r.yaTenes, igual: true }
  const m = r.match
  return m?.kind === 'dudoso' ? { fileId: m.fileId, rel: m.rel, title: m.title || (m.rel.split('/').pop() ?? m.rel).replace(/\.[^.]+$/, ''), igual: false } : null
}
/** La vista previa de pasar (core/inboxadd.ts), con ese tema en cada renglón. */
export function conTuyoAlLado(plan: InboxAddPlan, rs: InboxResult[]): InboxAddPlan {
  const de = new Map(rs.map((r) => [r.path, r]))
  return { ...plan, items: plan.items.map((x) => { const r = de.get(x.path); return { ...x, tuyo: r ? tuyoAlLado(r) : null } }) }
}

/** La nota de lo que llegó, si PAILA ya la sabe: la corregida (un FLAC hecho de un archivo como el tuyo tiene la nota del tuyo) antes que la del análisis. */
export const notaNueva = (r: Pick<InboxResult, 'check' | 'nueva'>): string | null => r.check?.newGrade ?? r.nueva?.grade ?? null

export function cuentaLlegadas(rs: ParaRepartir[]): CuentaLlegadas {
  const c: Record<ParteBandeja, number> = { nuevos: 0, mejores: 0, mismo: 0, yaEstan: 0, error: 0 }, tuyos = new Set<number>()
  for (const r of rs) { const p = parteDe(r); c[p]++; if (p === 'mejores') tuyos.add(r.match!.fileId) }
  return { mejores: tuyos.size, archivosMejores: c.mejores, nuevos: c.nuevos, noSirven: c.yaEstan, mirar: c.mismo, error: c.error }
}

/** Lo que espera que decidas algo: el número de la solapa. Lo que ya tenés igual o mejor y lo que no se pudo leer no cuentan. */
export const esperan = (c: Pick<CuentaLlegadas, 'nuevos' | 'mejores' | 'mirar'>, soltados = 0) => c.nuevos + c.mejores + c.mirar + soltados
