// NAPIA: cuándo se relanza el sockseek de una lista, y las vueltas de lo pendiente (el autor, 08/12: "debería estar todo el
// tiempo avanzando priorizando la velocidad y además la calidad"; y su idea, mejor que relanzar seguido: una sola corrida para
// toda la lista, lo trucho o lento queda pendiente para el final y después solo eso, cada vez de otra forma).
// Relanzar cuesta: un ingreso nuevo a Soulseek, búsquedas del cupo (presupuesto.ts) y corta lo que estaba bajando. Por eso:
// - la corrida principal no se relanza por un trucho ni por una fuente lenta: esos temas quedan pendientes (con ese usuario
//   vetado) y el resto sigue en los otros lugares de sockseek;
// - única excepción, el atasco: si nada avanza (todo lo que queda espera lugar, está en la cola de otro o va a paso de tortuga)
//   durante `espera`, se relanza sin esperar el final. Lo lento va a pendientes; lo demás sigue en la corrida nueva;
// - al terminar la lista, vueltas solo con lo pendiente, cada una de otra forma (FORMAS), hasta que baje o no quede qué probar.
// Puro (recibe el estado). Tests: tests/napia-relevo.test.ts; la lista entera: napia-continua.test.ts.
import type { TrackProgress } from '@paila/shared/napia'

export interface Atasco {
  /** Cuánto tiempo sin que nada avance antes de relanzar (ms). */
  espera: number
}

/** De fábrica: 2 minutos sin avance (configurable en NAPIA; una decisión para el autor, en DECISIONES). */
export const ATASCO: Atasco = { espera: 2 * 60_000 }

export const escalarAtasco = (a: Atasco, f: number): Atasco => ({ espera: a.espera * f })

/** Por qué se relanzó: por ahora, solo el atasco. */
export type Motivo = 'atasco'

/**
 * ¿Nada avanza? Todo lo que queda en marcha es malo (lento, sin avanzar, o ya suena trucho en el pedazo) o espera lugar: no hay
 * ninguno buscando ni bajando bien. Sin nada en marcha no es atasco (la corrida termina sola).
 */
export function sinAvance(enMarcha: TrackProgress[], malas: TrackProgress[]): boolean {
  return enMarcha.length > 0 && !enMarcha.some((t) => !malas.includes(t) && (t.state === 'buscando' || t.state === 'bajando'))
}

/**
 * Las formas de pedir de nuevo lo pendiente, una por vuelta y en este orden (cada una suma a la anterior los usuarios vetados):
 * - `otrosUsuarios`: la misma búsqueda, sin los usuarios que dieron copias truchas o lentas;
 * - `soloTitulo`: la búsqueda solo con el título (un artista mal escrito o de más no encuentra nada);
 * - `aFondo`: la búsqueda a fondo de NAPIA (otra-vuelta.ts, A_FONDO: búsquedas más amplias y sin agregados en el título);
 * - `otroFormato`: la preferencia de formato al revés (args.ts, OTRO_FORMATO): hay temas que solo están bien en el otro.
 * «Otro formato» va última desde el 13/12 (antes, segunda): en las vueltas, un tema ya trajo una copia mala y es de los que
 * traen truchos, y ahí la mitad de los MP3 fueron truchos (16 de 32) contra un tercio de los FLAC (12 de 36); 17 de los 19 MP3
 * truchos tenían un FLAC bueno del mismo tema (docs/pruebas/2026-12-13-napia-elegir-copia.md).
 * Así se sigue con FLAC de otros usuarios y recién al final se prefiere el MP3.
 */
export const FORMAS = ['otrosUsuarios', 'soloTitulo', 'aFondo', 'otroFormato'] as const
export type Forma = (typeof FORMAS)[number]
