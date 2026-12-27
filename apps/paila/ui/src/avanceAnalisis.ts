// Cuánto lleva lo que PAILA está leyendo, una sola vez: la tira de arriba, el renglón «Análisis» y «Para hacer» del Inicio leen esto. Sale
// del trabajo mismo (`ScanStatus`, que llega con cada tema) y no del recuento de la base, que con una biblioteca grande tarda y va cada
// tanto (core/estado.ts): decía «0 de 40» en el Inicio con «36 de 40» arriba (26/12). Tests: tests/estado-avance.test.ts.
import type { ScanStatus } from '@paila/shared/types'

/** Van `van` de `de` (0: todavía no se sabe cuántos son) y quedan `faltan`; `pct`, lo mismo en porcentaje. */
export interface Avance { van: number; de: number; faltan: number; pct: number | null }

export const porciento = (hechos: number, total: number) => (total > 0 ? Math.min(100, Math.round((hechos * 100) / total)) : null)

export function avanceDe(s: ScanStatus): Avance {
  const van = Math.min(s.probed, s.toProbe)
  return { van, de: s.toProbe, faltan: s.toProbe - van, pct: porciento(van, s.toProbe) }
}

/** El del análisis, si hay uno andando o en pausa. */
export type AvanceAnalisis = Avance & { pausa: boolean }
export const avanceAnalisis = (s: ScanStatus | null | undefined): AvanceAnalisis | null =>
  s && s.job === 'analysis' && (s.running || s.paused) ? { ...avanceDe(s), pausa: s.paused } : null
