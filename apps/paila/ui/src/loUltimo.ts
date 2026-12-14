// Cuánto queda «Lo último: … Deshacer» arriba de las pantallas después de hacerlo: 10 minutos; después sigue en el Historial
// (pasada de diseño 13/12, P1: quedaba horas y, con «Ordenar propone…», se comía 100 px de una notebook).
import type { HistoryEntry } from '@paila/shared/types'

export const LO_ULTIMO_MS = 10 * 60_000
export const loUltimoFresco = (e: Pick<HistoryEntry, 'at'> | null, ahora = Date.now()) => !!e && ahora - new Date(e.at).getTime() < LO_ULTIMO_MS
