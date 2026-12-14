// Las cuentas de las ondas dibujadas en canvas (Escuchando): cuántos segundos se ven y cómo cambia con la rueda, qué valor
// lleva cada columna de píxeles (el pico de lo que cae en ella: nunca quedan huecos), qué marcas se dibujan según el lugar
// que hay y qué colores lleva cada banda. Puro, sin React ni canvas; lo prueba tests/onda-dibujo.test.ts. El dibujo: apps/paila/ui/src/ondaCanvas.ts.
import type { Golpe } from './grilla'

/** Cuántos segundos entran en la onda de cerca: de 3 (cada golpe bien separado) a 40 (unas 20 compases), y 8 de entrada. */
export const VENTANA_MIN = 3, VENTANA_MAX = 40, VENTANA_INICIAL = 8

/** La ventana después de un giro de rueda (`deltaY` > 0 aleja: más segundos). Cada «clic» de rueda (100) cambia un 15 %. */
export function zoomVentana(actual: number, deltaY: number): number {
  const v = (Number.isFinite(actual) ? actual : VENTANA_INICIAL) * Math.exp(Math.max(-400, Math.min(400, deltaY)) * 0.0015)
  return Math.round(Math.min(VENTANA_MAX, Math.max(VENTANA_MIN, v)) * 100) / 100
}

/**
 * Un valor de 0 a 1 por cada columna de píxeles, entre `t0` y `t1` segundos. Si en una columna caen varias muestras se toma la
 * mayor (la onda se ve entera al alejar); si cae menos de una, se interpola (la onda sigue continua al acercar). Fuera del tema, 0.
 */
export function columnas(datos: Uint8Array | undefined, porSeg: number, t0: number, t1: number, n: number): Float32Array {
  const out = new Float32Array(Math.max(0, n))
  if (!datos || !datos.length || !(t1 > t0) || n <= 0) return out
  const k = ((t1 - t0) / n) * porSeg, s0 = t0 * porSeg
  for (let x = 0; x < n; x++) {
    const a = s0 + x * k, b = a + k
    if (b < 0 || a >= datos.length) continue
    if (k <= 1) {
      const c = Math.min(datos.length - 1, Math.max(0, a + k / 2 - 0.5)), i = Math.floor(c), f = c - i
      out[x] = (datos[i] * (1 - f) + datos[Math.min(datos.length - 1, i + 1)] * f) / 255
    } else {
      let m = 0
      for (let i = Math.max(0, Math.floor(a)), fin = Math.min(datos.length, Math.ceil(b)); i < fin; i++) if (datos[i] > m) m = datos[i]
      out[x] = m / 255
    }
  }
  return out
}

/** Una marca de la grilla en la onda de cerca: un golpe fino o el 1 de un compás (con su número si toca ponerlo). */
export interface MarcaZoom { t: number; tipo: 'golpe' | 'compas'; numero: number | null }

/** Cada cuántos compases va un número, para que entre uno y otro haya al menos `minPx` píxeles: 4, 8, 16… (nunca cada compás). */
export function cadaNumero(pxPorCompas: number, minPx = 64): number {
  let c = 4
  while (c < 256 && pxPorCompas * c < minPx) c *= 2
  return c
}

/** Primer golpe de `gs` (ordenados) con t >= `t`. */
function desdeT(gs: Golpe[], t: number): number {
  let lo = 0, hi = gs.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (gs[m].t < t) lo = m + 1; else hi = m }
  return lo
}

/**
 * Qué marcas se dibujan entre `t0` y `t1` en `anchoPx` píxeles: los golpes finos solo si quedan a 6 px o más uno del otro (si no,
 * se apagan y quedan los compases), los 1 de cada compás si quedan a 12 px o más, y el número de compás cada 4, 8, 16… según el lugar.
 */
export function marcasZoom(gs: Golpe[], t0: number, t1: number, anchoPx: number): MarcaZoom[] {
  if (!gs.length || !(t1 > t0) || !(anchoPx > 0)) return []
  const periodo = gs.length > 1 ? (gs[gs.length - 1].t - gs[0].t) / (gs.length - 1) : 0.5
  const pxGolpe = (periodo / (t1 - t0)) * anchoPx
  const finos = pxGolpe >= 6, compases = pxGolpe * 4 >= 12, cada = cadaNumero(pxGolpe * 4)
  const out: MarcaZoom[] = []
  for (let i = desdeT(gs, t0); i < gs.length && gs[i].t <= t1; i++) {
    const g = gs[i]
    if (g.n === 1 && g.compas >= 0) { if (compases) out.push({ t: g.t, tipo: 'compas', numero: g.compas % cada === 0 ? g.compas + 1 : null }) } else if (finos) out.push({ t: g.t, tipo: 'golpe', numero: null })
  }
  return out
}

/** Para la onda de abajo (el tema entero): solo el 1 de cada 16 compases, que apenas se insinúe la grilla. */
export function marcasBajo(gs: Golpe[], cada = 16): number[] {
  return gs.filter((g) => g.n === 1 && g.compas >= 0 && g.compas % cada === 0).map((g) => g.t)
}

/** Cuántas columnas de la onda de abajo ya sonaron (de 0 a `n`). */
export const columnasHechas = (t: number, total: number, n: number): number => (total > 0 ? Math.round(Math.min(1, Math.max(0, t / total)) * n) : 0)

export type RGB = [number, number, number]
/** El color de una columna cuando hay una sola banda: de un naranja oscuro (suave) a la crema (fuerte), según la intensidad (0–1). */
export function degrade(v: number, bajo: RGB, alto: RGB): string {
  const k = Math.min(1, Math.max(0, v)) ** 1.4
  return `rgb(${bajo.map((b, i) => Math.round(b + (alto[i] - b) * k)).join(',')})`
}

/** «#rrggbb» o «#rgb» a [r, g, b] (para las variables de color del tema); null si no es un color así. */
export function hexRgb(h: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(h.trim())
  if (!m) return null
  const s = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}
