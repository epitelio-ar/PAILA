// Cómo terminó una lista del historial de NAPIA (cortada, frenada sola o terminada) y cuántos temas quedaron sin bajar. Lo usan el
// historial de NAPIA (apps/napia/ui/src/Historial.tsx), «¿Dónde quedó cada tema?» en PAILA (core/rastro-napia.ts) y core/sockseek/tanda.ts.
import type { EntradaHistorial } from './napia'

/**
 * Cortada a mano o frenada sola (la conexión, la cuenta): las dos quedan sin terminar. Las entradas de antes del 08/12/2026 no
 * anotaban "frenada": temas sin bajar sin cortarla es que se frenó.
 */
export function comoTermino(e: Pick<EntradaHistorial, 'cortada' | 'frenada' | 'sinTerminar' | 'problema'>): { como: 'cortada' | 'frenada' | 'terminada'; sinTerminar: number } {
  const n = Math.max(0, e.sinTerminar ?? 0)
  return { como: e.cortada ? 'cortada' : e.frenada || n > 0 ? 'frenada' : 'terminada', sinTerminar: n }
}
