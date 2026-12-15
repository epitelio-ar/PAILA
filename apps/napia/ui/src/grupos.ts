// En qué grupo va cada tema de la lista que baja (Bajando, rediseño del 14/12). El autor: «los truchos o demás quedan en curso y
// hacen bulto»: a la vista solo lo que baja o espera; lo que llegó y lo que terminó mal van a dos renglones plegados. Puro: lo
// usan Bajada.tsx (las cifras) y Temas.tsx (la lista), y lo prueba tests/napia-menu-secciones.test.ts.
import type { TrackProgress } from '@paila/shared/napia'

/** Llegó, pero solo en calidad falsa (o no apareció una copia mejor que la tuya): va con lo que no se bajó. */
export const falsa = (t: TrackProgress) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** Se está revisando o la está bajando de otra fuente: todavía puede servir. */
export const enRevision = (t: TrackProgress) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'otraFuente'
/** Llegó trucha y espera otra fuente al final: no baja ahora, así que no va con lo que está bajando. */
export const truchoEsperando = (t: TrackProgress) => t.calidad?.estado === 'trucho'

export type Grupo = 'curso' | 'espera' | 'listo' | 'falta'

export function grupoDe(t: TrackProgress): Grupo {
  if (falsa(t) || t.state === 'noEncontrado' || t.state === 'fallo' || truchoEsperando(t)) return 'falta'
  if (t.state === 'buscando' || t.state === 'bajando' || enRevision(t)) return 'curso'
  if (t.state === 'bajado' || t.state === 'yaEstaba') return 'listo'
  return 'espera' // en espera, o parado (sigue la próxima vez)
}

/** Las cifras de arriba (sin lo trucho que todavía espera otra fuente: eso no terminó). */
export const FILTRO = {
  faltan: (t: TrackProgress) => t.state === 'noEncontrado' || t.state === 'fallo' || falsa(t),
  listos: (t: TrackProgress) => (t.state === 'bajado' || t.state === 'yaEstaba') && !falsa(t) && grupoDe(t) === 'listo',
}

/** Lo que se ve en Bajando: primero lo que está bajando, después lo que espera (cada grupo en el orden de la lista). */
export const aLaVista = (ts: TrackProgress[]) => [...ts.filter((t) => grupoDe(t) === 'curso'), ...ts.filter((t) => grupoDe(t) === 'espera')]
