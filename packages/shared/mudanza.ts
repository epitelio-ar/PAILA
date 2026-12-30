// Qué haría Carpetas con su plan: qué temas van (los que suma el botón), de esos cuáles cambian de carpeta y cuáles solo de nombre, y
// cuáles chocan con otro. Una sola cuenta para el Inicio y la columna de Arreglar (core/estado-grupos.ts), la pantalla Carpetas y su botón
// (Organize.tsx), lo que entra a la lista (ipc/aplicar.ts) y Ordenar. Con qué se arma el plan: core/carpetas-cuenta.ts. Puro.
// Tests: tests/numeros-una-sola-cuenta.test.ts · tests/carpetas-una-cuenta.test.ts.
import type { OrganizePlan } from './types'

interface Movimiento { fileId: number; from: string; to: string }

/** La carpeta de un archivo, sin distinguir mayúsculas (como el disco). */
export const carpetaDe = (rel: string) => (rel.includes('/') ? rel.replace(/\/[^/]*$/, '').toLowerCase() : '')

/** Los que no se mueven hasta que la persona conteste algo, además del que quedaría con «(2)». `sinLugar`: no cuentan los discos que solo esperan que se apliquen los repetidos que les toman el lugar. */
export const esperanEn = ({ esperan: e }: Pick<OrganizePlan, 'esperan'>, conChoques = false, sinLugar = false): ReadonlySet<number> =>
  new Set([...(conChoques ? [] : e?.choque ?? []), ...(e?.discos ?? []).flatMap((d) => ((conChoques && d.porChoque) || (sinLugar && d.porRepetidos === 'lugar') ? [] : d.ids))])

/**
 * `van` = `mudan` + `renombran`. Los que chocan no van, salvo que la persona haya aceptado el «(2)» (`conChoques`): contados con los
 * demás, la pantalla decía «104 cambian» y su botón, «Sumar 99» (27/12). Tampoco va lo que espera (`plan.esperan`): el otro de cada choque y el
 * disco al que le falta una respuesta. Aceptar los «(2)» suelta a los que esperaban solo por eso.
 */
export function resumenMudanza<M extends Movimiento>(plan: { moves: M[]; clashes?: { fileId: number }[]; esperan?: OrganizePlan['esperan'] }, conChoques = false): { van: M[]; mudan: M[]; renombran: M[]; chocan: ReadonlySet<number> } {
  const chocan = new Set((plan.clashes ?? []).map((c) => c.fileId)), mudan: M[] = [], renombran: M[] = []
  const esperan = esperanEn(plan, conChoques)
  const van = plan.moves.filter((m) => (conChoques || !chocan.has(m.fileId)) && !esperan.has(m.fileId))
  for (const m of van) (carpetaDe(m.from) === carpetaDe(m.to) ? renombran : mudan).push(m)
  return { van, mudan, renombran, chocan }
}
