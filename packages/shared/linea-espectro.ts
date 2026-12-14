// La línea que avanza sobre el espectrograma de la ficha mientras suena ese mismo tema, y el clic que salta a un punto.
// Solo cuentas (sin pantalla). En un tema largo el espectrograma son pedazos (spectroPieces) pegados, cada uno de igual ancho: la línea
// va en el pedazo donde está el tiempo; si cae en un tramo que no se dibuja, queda en la unión de los dos pedazos de al lado y avisa.

export interface Pedazo { start: number; seconds: number }
export interface Linea { fraccion: number; /** false: el tiempo cae entre dos pedazos (no está dibujado); la línea marca solo el lugar aproximado. */ dibujado: boolean }

/**
 * Dónde dibujar la línea, de 0 a 1 de lado a lado del espectrograma; null si no corresponde (no suena este tema o no se sabe la duración).
 * `pedazos`: los del espectrograma de un tema largo (null = el tema entero).
 */
export function posicionDeLinea(suenaEste: boolean, segundo: number, duracion: number, pedazos: Pedazo[] | null = null): Linea | null {
  if (!suenaEste || !Number.isFinite(segundo) || !Number.isFinite(duracion) || duracion <= 0) return null
  const s = Math.min(duracion, Math.max(0, segundo))
  if (!pedazos?.length) return { fraccion: s / duracion, dibujado: true }
  const n = pedazos.length
  for (let i = 0; i < n; i++) {
    const p = pedazos[i]
    if (s >= p.start && s < p.start + p.seconds) return { fraccion: (i + (s - p.start) / p.seconds) / n, dibujado: true }
  }
  // en un hueco: en la unión con el pedazo anterior (o el borde, si es antes del primero o después del último)
  const despues = pedazos.findIndex((p) => s < p.start)
  return { fraccion: despues === -1 ? 1 : despues / n, dibujado: false }
}

/** Compatibilidad con el tema entero: la fracción de la línea, o null. */
export const fraccionDeLinea = (suenaEste: boolean, segundo: number, duracion: number): number | null => posicionDeLinea(suenaEste, segundo, duracion)?.fraccion ?? null

/** El segundo al que salta un clic a `x` píxeles del borde izquierdo de un espectrograma de `ancho` píxeles; null si no se puede saber. En un tema largo cae siempre dentro del pedazo clicado. */
export function segundoDeClic(x: number, ancho: number, duracion: number, pedazos: Pedazo[] | null = null): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(ancho) || ancho <= 0 || !Number.isFinite(duracion) || duracion <= 0) return null
  const f = Math.min(1, Math.max(0, x / ancho))
  if (!pedazos?.length) return f * duracion
  const n = pedazos.length, i = Math.min(n - 1, Math.floor(f * n)), p = pedazos[i]
  return Math.min(duracion, p.start + (f * n - i) * p.seconds)
}
