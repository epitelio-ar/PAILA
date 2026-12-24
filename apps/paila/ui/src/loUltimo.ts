// Cuánto queda «Lo último: … Deshacer» arriba de las pantallas después de hacerlo: 10 minutos; después sigue en el Historial
// (pasada de diseño 13/12, P1: quedaba horas y, con «Ordenar propone…», se comía 100 px de una notebook). Y qué es «lo último»
// después de aplicar con «Borrar definitivo» (`loUltimoDe`, D229).
import type { HistoryEntry } from '@paila/shared/types'

export const LO_ULTIMO_MS = 10 * 60_000
/**
 * Lo último del Historial, para la barra: el primer renglón. Con «Borrar definitivo», ese Aplicar deja DOS renglones: el suyo y, arriba,
 * el de lo que se borró para siempre, que no se deshace. Ahí lo último que hizo la persona es ese Aplicar, y es el que se ofrece.
 * Se saltea solo el renglón que dejó ese mismo Aplicar (`borro`: su número, lo sabe quien lo aplicó recién; justo abajo del vaciado).
 * Si vaciaste la papelera a mano, lo último es eso y no se ofrece nada más viejo: ofrecer deshacer algo de antes sorprendería.
 */
export function loUltimoDe(lista: HistoryEntry[], borro: number | null): HistoryEntry | null {
  const [primero, segundo] = lista
  if (borro != null && primero?.kind === 'vaciado' && segundo?.kind === 'aplicar' && segundo.id === borro) return segundo
  return primero ?? null
}
export const loUltimoFresco = (e: Pick<HistoryEntry, 'at'> | null, ahora = Date.now()) => !!e && ahora - new Date(e.at).getTime() < LO_ULTIMO_MS
