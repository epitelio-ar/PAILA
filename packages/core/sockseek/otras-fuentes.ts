// NAPIA: las vueltas de «otra fuente». Cuando sockseek termina un tramo de la lista (tramos.ts), lo que el control de calidad
// (control.ts) dejó como trucho se vuelve a pedir, todo junto, sin los usuarios que lo mandaron; y así hasta que no quede
// nada para reintentar. Acá está solo el ciclo; correr sockseek lo hace quien sabe (apps/napia/electron/correr.ts, o un test).
// Tests: tests/napia-calidad.test.ts y napia-tramos.test.ts.

import type { TrackProgress } from '@paila/shared/napia'
import type { ControlCalidad } from './control'

/** Una corrida de sockseek para otra fuente (la arma quien sabe correrlo: apps/napia/electron/ipc.ts, o un test). */
export interface CorridaOtraFuente { tracks: () => TrackProgress[]; done: Promise<{ cancelled: boolean }> }

/**
 * Cuando terminó la corrida principal: espera la revisión de todo y, mientras quede algo trucho con intentos, corre sockseek
 * de nuevo con esos temas y sin los usuarios que dieron copias truchas. `lanzar` arma la corrida (null: no se puede).
 */
export async function buscarOtrasFuentes(control: ControlCalidad, lanzar: (filas: TrackProgress[], vetados: string[], ronda: number) => CorridaOtraFuente | null, cortado: () => boolean, esperarRevision: true | number = true) {
  // entre tramos (`esperarRevision`: cuántos ms como mucho) no se espera para siempre a que se revise todo lo que llegó: va a otra
  // fuente lo que ya se sabe trucho, y lo que se sigue revisando se ve al terminar el tramo siguiente (la lista no se queda parada)
  if (esperarRevision === true) await control.vacio()
  else await Promise.race([control.vacio(), new Promise<void>((r) => { setTimeout(r, esperarRevision).unref?.() })])
  for (let ronda = 1; control.activa && !cortado(); ronda++) {
    const plan = control.paraOtraFuente()
    if (!plan.filas.length) break
    control.buscandoOtra = true
    control.empezarRonda(plan.filas)
    const corrida = lanzar(plan.filas, plan.vetados, ronda)
    if (!corrida) break
    const fin = await corrida.done
    control.verOtraFuente(corrida.tracks(), true)
    await control.vacio()
    if (fin.cancelled) break
  }
  control.terminar()
}
