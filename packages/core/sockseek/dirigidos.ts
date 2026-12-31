// NAPIA, los temas que van derecho a un archivo (`slsk://…`) en vez de buscarse, en la lista continua (continua.ts): lo ya mirado (mirado.ts)
// y lo que eligió la persona («Elegir cuál», versiones.ts). La diferencia es qué pasa si no llega: lo mirado se busca como siempre; lo
// elegido, no: era ese y ningún otro, así que se dice y se puede elegir de nuevo. Tests: napia-mirado.test.ts y napia-versiones.test.ts.
import type { TrackProgress } from '@paila/shared/napia'
import { ELEGIDA_NO_SE_PIDIO, ELEGIDA_SE_CORTO, ELEGIDA_SE_FUE } from '@paila/shared/napia-en-curso'
import { textos } from '@paila/shared/idioma'
import { esCola } from './busqueda-valida'
import { olvidarSinDueno } from './entrada'
import { enlaceDe } from './mirado'
import type { ContinuaOpciones } from './continua-tipos'
import type { ExportTrack } from '../listexport'

const T = textos({
  seFue: { es: 'Esa persona ya no está, o no lo mandó. Elegí otra.', en: "That person is gone, or didn't send it. Pick another one." },
  corto: { es: 'No terminó de llegar. Pedila de nuevo o elegí otra.', en: "It didn't finish downloading. Ask for it again or pick another one." },
  noSePidio: { es: 'No se pudo pedir ahora. Probá de nuevo.', en: "It couldn't be requested right now. Try again." },
})
const noLlego = (t: TrackProgress) => t.state === 'fallo' || t.state === 'noEncontrado'

/** ¿Lo eligió la persona? Entonces va siempre derecho a ese archivo: ninguna corrida lo busca por el nombre. */
export const loEligio = (t: TrackProgress, dirigir: ContinuaOpciones<ExportTrack>['dirigir']) => !!dirigir?.(t)?.soloEse

/**
 * Adónde va cada uno de esos temas en esta corrida; sockseek los nombra por el archivo (`alias`). Lo elegido, en todas (hasta el 30/12 solo
 * en la primera: si se relanzaba por atasco se buscaba por el nombre y traía otra versión, de otra persona, marcada como elegida); lo mirado, solo en la
 * `primera`. Lo que no se puede pedir así (el índice tomado, un nombre que no entra en la lista de sockseek): lo mirado se busca, lo elegido no va.
 */
export function dirigidosDe(temas: TrackProgress[], dirigir: ContinuaOpciones<ExportTrack>['dirigir'], indice: string, primera = true): Map<TrackProgress, string> {
  const van = new Map<TrackProgress, string>()
  const noVa = (t: TrackProgress) => { van.delete(t); delete t.alias; if (t.elegido) Object.assign(t, { state: 'fallo', motivo: ELEGIDA_NO_SE_PIDIO, detail: T.noSePidio }) }
  if (dirigir) for (const t of temas) {
    const d = dirigir(t)
    if (!d || !(d.soloEse || primera)) continue
    van.set(t, d.enlace); t.alias = d.nombre
    if (d.soloEse) t.elegido = true
    if (/["\r\n]/.test(d.enlace)) noVa(t)
  }
  if (van.size && !olvidarSinDueno(indice, [...van.keys()].map((t) => t.alias!))) [...van.keys()].forEach(noVa)
  return van
}

/** Terminó la corrida: lo mirado que no llegó vuelve a esperar, para buscarse como siempre. Lo que llegó es «lo elegido» solo si es ese archivo. */
export function soltarDirigidos(van: Map<TrackProgress, string>) {
  for (const [t, enlace] of van) {
    delete t.alias
    if (t.elegido && t.state === 'bajado' && enlaceDe({ usuario: t.fuente ?? '', archivo: t.archivo ?? '' }).toLowerCase() !== enlace.toLowerCase()) delete t.elegido
    if (!t.elegido && noLlego(t)) Object.assign(t, { state: 'espera', percent: null, detail: null })
  }
}

/** Lo elegido que se cortó (hacía rato que no llegaba nada): se dice, y esa misma se puede pedir de nuevo. */
export const seCorto = (t: TrackProgress) => { if (t.elegido) Object.assign(t, { state: 'fallo', percent: null, motivo: ELEGIDA_SE_CORTO, detail: T.corto }) }

/** Al final de la lista (si no se cortó ni falló la conexión): lo elegido que no llegó lo dice, y se puede elegir otra versión. */
export function decirQueSeFueron(temas: TrackProgress[]) {
  for (const t of temas) if (t.elegido && !t.calidad && noLlego(t) && t.motivo !== ELEGIDA_NO_SE_PIDIO && t.motivo !== ELEGIDA_SE_CORTO) {
    // había empezado a llegar, o esperaba turno: no es que esa persona no esté
    if ((t.bytes ?? 0) > 0 || esCola(t.detail ?? '')) seCorto(t)
    else Object.assign(t, { state: 'fallo', motivo: ELEGIDA_SE_FUE, detail: T.seFue })
  }
}
