// ¿El sonido se corta de verdad, o llega hasta el tope? (un solo criterio para el espectrograma, la ficha y el reproductor).
// El análisis mide todo a 44,1 kHz: un tema que no tiene ninguna pared guarda como corte el tope de lo que se puede medir
// (22,05 kHz), y en un archivo de 48 o 96 kHz eso queda lejos del borde del espectrograma pero no es un corte. Se corrige al
// mostrar: no cambia nada de lo guardado, así que no hace falta volver a escanear.

/** Lo más alto que mide el análisis (la mitad de 44,1 kHz). */
export const TOPE_MEDIDO = 22050

/** El tope de un archivo: la mitad de su frecuencia de muestreo, o lo más alto que se mide si es menor. */
export const topeDelCorte = (sampleRate: number | null | undefined) => Math.min((sampleRate || 44100) / 2, TOPE_MEDIDO)

/** ¿Llega hasta arriba? Si el corte está a menos de 0,5 kHz (o el 2 %) del tope, no se corta nada. */
export function llegaHastaArriba(cutoff: number | null | undefined, sampleRate: number | null | undefined): boolean {
  if (cutoff == null) return false
  const tope = topeDelCorte(sampleRate)
  return cutoff >= tope - Math.max(500, tope * 0.02)
}

/**
 * ¿El archivo dice más de lo que suena porque el sonido se corta antes del tope? Nunca si llega hasta arriba, ni si el propio
 * análisis dice que suena como un CD o más (eff >= 1411: un 24 bits entero, o «como fue grabado»), ni si la nota es A, B o C
 * («suena completo» al lado de «suena como ~256 kbps» se contradice: auditoría del 14/12). Solo D y F, o sin nota, lo dicen.
 */
export const seCortaDeVerdad = (effKbps: number | null | undefined, kbps: number | null | undefined, cutoff: number | null | undefined,
  sampleRate: number | null | undefined, grade?: string | null) =>
  effKbps != null && kbps != null && effKbps < kbps * 0.85 && effKbps < 1411 && !llegaHastaArriba(cutoff, sampleRate)
  && !(grade && ['A', 'A+', 'B', 'C'].includes(grade))
