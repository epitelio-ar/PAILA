// El lugar de lo que elegiste mover, al día (E208, ronda 2). El lugar se calcula al sumarlo a la lista; pero lo que se suma o se saca
// después lo puede cambiar: si la copia repetida se va a la papelera, su disco puede quedar de un solo tema (sin carpeta de disco) o el
// «(2)» ya no hace falta. Al aplicar se calcula de nuevo y tiene que ser el que se vio: no coincidía, el tema no se movía y «Probar de
// nuevo» mandaba siempre el mismo lugar viejo. Acá esa propuesta pasa a decir el lugar de ahora: la ventana lo pide al abrirse y cada
// vez que cambia su lista (ipc/aplicar.ts, propuestas:mover-al-dia), y core/aplicar.ts, cuando no coincide. Nunca se mueve a un lugar que no
// se mostró, ni con un «(2)» que nadie aceptó. Test: tests/mover-al-dia.test.ts.
import type { Db } from './db'
import type { OrganizePlan } from '@paila/shared/types'
import { esperanEn } from '@paila/shared/mudanza'
import { proponerMover, propuestas, type Propuesta } from './propuestas'
import { aMano, apagados, claveProp, sumadoAMano } from './revision-apagados'

/** Pone en la lista esa propuesta con el lugar que da `plan`. false si no hay lugar nuevo para ofrecer (ya no se mueve, o choca con otro). */
export function moverAOtroLugar(db: Db, p: Propuesta, plan: OrganizePlan, mano = aMano(db)): boolean {
  const m = plan.moves.find((x) => x.fileId === p.fileId)
  if (!m || m.to === p.despues || esperanEn(plan).has(p.fileId)) return false
  const choque = plan.clashes?.find((c) => c.fileId === p.fileId)?.with
  if (choque && !p.dato.choque) return false // un «(2)» nuevo no entra solo: lo elegís en Organizar u Ordenar
  proponerMover(db, [{ ...m, ...(choque ? { choque } : {}) }])
  if (mano.has(claveProp(p.fileId, 'mover'))) sumadoAMano(db, { mover: [p.fileId] }) // sigue siendo lo que elegiste, con su lugar de ahora
  return true
}

/** Lo elegido para mover que la ventana aplica: lo que armó Ordenar sola no, eso lo rearma Ordenar; lo que después destildaste tampoco (ponerlo al día lo volvía a tildar). */
export const moverElegidos = (db: Db): Propuesta[] => { const mano = aMano(db), off = apagados(db); return propuestas(db, 'mover').filter((p) => mano.has(claveProp(p.fileId, 'mover')) && !off.has(claveProp(p.fileId, 'mover'))) }

/** Todo lo elegido para mover, con el lugar que da `plan` (calculado con lo elegido: organizer.ts, 'elegido'). Devuelve cuántos cambiaron. */
export function moverAlDia(db: Db, plan: OrganizePlan): number {
  const mano = aMano(db)
  return moverElegidos(db).filter((p) => moverAOtroLugar(db, p, plan, mano)).length
}
