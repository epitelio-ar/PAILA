// Con qué se arma el plan de Carpetas, una sola vez para todos los que muestran su número: el Inicio y la columna de Arreglar
// (core/estado-grupos.ts), la pantalla Carpetas (ipc/cleanup.ts) y su botón «Sumar» (ipc/aplicar.ts). Qué cuenta cada parte del plan
// está en shared/mudanza.ts. Antes cada uno armaba el suyo, y con la misma música daban 98, 99 y 104 (27/12).
//
// Se cuenta lo que la persona eligió y no lo que PAILA armó sola: al entrar a Arreglar, «Ordenar todo» propone nombres y copias para la
// papelera, y si eso contara el número cambiaría por mirar una pantalla. Además es lo que el botón puede cumplir (core/organizer-futuro.ts).
// Ordenar cuenta sobre toda su lista, a propósito (core/revision-armar.ts, `planOrdenar`), y lo dice con sus palabras.
// Tests: tests/carpetas-una-cuenta.test.ts.
import type { Db } from './db'
import type { OrganizePlan } from '@paila/shared/types'
import { resumenMudanza } from '@paila/shared/mudanza'
import type { Futuro } from './organizer-futuro'
import { proponerMover, sacarPropuestas } from './propuestas'
import { sumadoAMano } from './revision-apagados'
import { quietosPorPares } from './revision-armar'

/** Lo que va después de la regla en `organizer.plan`: con lo elegido, y sin los temas de un «¿son el mismo?» sin contestar. */
export const comoCuentaCarpetas = (db: Db): [futuro: Futuro, quietos: Set<number>] => ['elegido', quietosPorPares(db)]

/** El botón «Sumar» de Carpetas: a la lista va lo que decía su número, en lugar de lo que hubiera para mover. Los que chocan, solo con el «(2)» aceptado. */
export function sumarCarpetas(db: Db, plan: OrganizePlan, conChoques: boolean): number[] {
  const choque = new Map((plan.clashes ?? []).map((x) => [x.fileId, x.with]))
  sacarPropuestas(db, { tipo: 'mover' })
  const entraron = proponerMover(db, resumenMudanza(plan, conChoques).van.map((m) => ({ ...m, ...(choque.has(m.fileId) ? { choque: choque.get(m.fileId) } : {}) })))
  sumadoAMano(db, { mover: entraron }) // solo lo que entró a la lista
  return entraron
}
