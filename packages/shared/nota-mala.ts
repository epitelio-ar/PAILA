// Desde qué nota un tema cuenta como "en mala calidad" (el autor, 09/12: se regula, de fábrica D y F como siempre). La usan todos
// los que cuentan lo que suena mal: «Mejorar calidad» (core/wanted.ts), el estado de la colección (core/estado-grupos.ts), el Inicio,
// Sonido de un vistazo y la exportación. La misma escala sirve para la "calidad mínima" de NAPIA (`alcanza`). Puras, con tests
// (tests/mejorar-calidad.test.ts). Qué es cada nota, en palabras: frases-calidad.ts (`queEsLaNota`).
import type { Grade } from './types'

/** Desde qué nota cuenta como mala: B o peor, C o peor, D o peor (de fábrica) o solo F. */
export type NotaDesde = 'B' | 'C' | 'D' | 'F'
export const NOTAS_DESDE: readonly NotaDesde[] = ['B', 'C', 'D', 'F']
export const NOTA_DESDE_FABRICA: NotaDesde = 'D'
/** Dónde se guarda (tabla settings). */
export const CLAVE_NOTA_DESDE = 'calidad.desde'

/** Las notas de mejor a peor. */
export const ESCALA_NOTAS: readonly Grade[] = ['A+', 'A', 'B', 'C', 'D', 'F']
const ORDEN: Record<string, number> = { 'A+': 0, A: 1, B: 2, C: 3, D: 4, F: 5 }

/** Lo guardado (o lo que llegue), como nota válida: si no es una de las cuatro, la de fábrica. */
export const leerNotaDesde = (v: unknown): NotaDesde => (NOTAS_DESDE.includes(v as NotaDesde) ? (v as NotaDesde) : NOTA_DESDE_FABRICA)

/** ¿Cuenta como mala? Sin nota (sin analizar) no. */
export const esMala = (grade: string | null | undefined, desde: NotaDesde = NOTA_DESDE_FABRICA) =>
  grade != null && Object.hasOwn(ORDEN, grade) && ORDEN[grade] >= ORDEN[desde]

/** Las notas que cuentan como malas: desde D, ['D', 'F']. */
export const notasMalas = (desde: NotaDesde = NOTA_DESDE_FABRICA): Grade[] => ESCALA_NOTAS.filter((g) => esMala(g, desde))

/** ¿Llega a esa nota o mejor? (la calidad mínima de NAPIA: "B" acepta A+, A y B). Sin nota, no. */
export const alcanza = (grade: string | null | undefined, minima: Grade) => grade != null && Object.hasOwn(ORDEN, grade) && ORDEN[grade] <= ORDEN[minima]
