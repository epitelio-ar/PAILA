// «Cuánto compartir» en NAPIA (el autor, 14/12: «no sé qué números son altos, medios o bajos»): tres niveles en palabras en vez de
// dos números sueltos (subidas a la vez y velocidad máxima). «A medida» deja los números. Normal es lo de fábrica
// (core/sockseek/compartir.ts, COMPARTIR_FABRICA: 2 y 500 KB/s). Puro: tests/napia-menu-secciones.test.ts.
import { num } from '@paila/shared/idioma'

export type Nivel = 'poco' | 'normal' | 'mucho'

/** Sin tope de velocidad: el máximo que acepta compartirDe (100.000 KB/s, unos 100 MB/s). */
export const SIN_TOPE = 100_000

export const NIVELES: Record<Nivel, { subidas: number; velocidadKib: number }> = {
  poco: { subidas: 1, velocidadKib: 200 },
  normal: { subidas: 2, velocidadKib: 500 },
  mucho: { subidas: 4, velocidadKib: SIN_TOPE },
}
const ORDEN: Nivel[] = ['poco', 'normal', 'mucho']

/**
 * En qué nivel está lo guardado. Si es justo uno, ese (`medida: false`). Si no, el más cercano por la velocidad (en escala
 * logarítmica: de 200 a 500 KB/s pesa lo mismo que de 500 a 1.250) y si queda por arriba o por abajo de él: 2 y 1.500 KB/s es
 * «Normal, más alto».
 */
export function nivelDe(subidas: number, velocidadKib: number): { nivel: Nivel; medida: boolean; lado: 'alto' | 'bajo' | null } {
  for (const k of ORDEN) if (NIVELES[k].subidas === subidas && NIVELES[k].velocidadKib === velocidadKib) return { nivel: k, medida: false, lado: null }
  const v = Math.log(Math.max(1, velocidadKib))
  const nivel = ORDEN.reduce((a, k) => (Math.abs(Math.log(NIVELES[k].velocidadKib) - v) < Math.abs(Math.log(NIVELES[a].velocidadKib) - v) ? k : a), 'normal' as Nivel)
  const ref = NIVELES[nivel]
  const lado = velocidadKib !== ref.velocidadKib ? (velocidadKib > ref.velocidadKib ? 'alto' : 'bajo') : subidas > ref.subidas ? 'alto' : 'bajo'
  return { nivel, medida: true, lado }
}

/** KB/s en palabras: «200 KB/s», «1,5 MB/s», «sin tope». */
export function velocidadEnPalabras(kib: number, sinTope: string): string {
  if (kib >= SIN_TOPE) return sinTope
  if (kib < 1000) return `${kib} KB/s`
  return `${num(kib / 1000, { maximumFractionDigits: 1 })} MB/s`
}
