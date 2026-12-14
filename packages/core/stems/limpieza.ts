// Limpieza después de separar (docs/pruebas/2026-12-13-limpieza-stems.md): filtros de fase cero (Butterworth pasado dos veces,
// ida y vuelta, así no corre la fase y el bajo filtrado sigue alineado con el original) y la limpieza del bajo y de la voz,
// que conservan la suma: lo que se saca de una parte se le suma a otra, así juntar las partes sigue dando el tema.
import { STEMS_RATE, type Stereo } from '../analysis/stems'

type Biquad = [number, number, number, number, number] // b0 b1 b2 a1 a2 (a0 = 1)

/** Las secciones de un Butterworth de orden `orden` (1, 2, 4…) pasa-bajos o pasa-altos en `hz`. */
function secciones(tipo: 'lp' | 'hp', hz: number, orden: number): Biquad[] {
  const out: Biquad[] = []
  const w0 = (2 * Math.PI * hz) / STEMS_RATE, cos = Math.cos(w0), sin = Math.sin(w0)
  if (orden % 2) { // una sección de primer orden (transformación bilineal con la frecuencia corregida)
    const K = Math.tan(w0 / 2), a1 = (K - 1) / (K + 1)
    out.push(tipo === 'lp' ? [K / (1 + K), K / (1 + K), 0, a1, 0] : [1 / (1 + K), -1 / (1 + K), 0, a1, 0])
  }
  for (let k = 0; k < Math.floor(orden / 2); k++) {
    // el Q de cada par de polos del Butterworth
    const q = orden % 2 ? 1 / (2 * Math.cos(((k + 1) * Math.PI) / orden)) : 1 / (2 * Math.cos(((2 * k + 1) * Math.PI) / (2 * orden)))
    const al = sin / (2 * q), a0 = 1 + al
    const b = tipo === 'lp' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]
    out.push([b[0] / a0, b[1] / a0, b[2] / a0, (-2 * cos) / a0, (1 - al) / a0])
  }
  return out
}

function pasar(x: Float64Array, ss: Biquad[]) {
  for (const [b0, b1, b2, a1, a2] of ss) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    for (let i = 0; i < x.length; i++) {
      const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y
    }
  }
}

/**
 * Filtro de fase cero: Butterworth de orden `orden` en `hz`, de ida y de vuelta (la pendiente queda en 12·orden dB por octava y
 * en `hz` baja 6 dB). Los bordes se extienden con su reflejo impar para que el filtro no arranque de golpe.
 */
export function filtroFaseCero(s: Stereo, tipo: 'lp' | 'hp', hz: number, orden: number): Stereo {
  const ss = secciones(tipo, hz, orden)
  return s.map((c) => {
    const n = c.length, pad = Math.min(n - 1, Math.round((4 * STEMS_RATE) / hz))
    const x = new Float64Array(n + 2 * pad)
    for (let i = 0; i < n; i++) x[pad + i] = c[i]
    for (let i = 1; i <= pad; i++) { x[pad - i] = 2 * c[0] - c[i]; x[pad + n - 1 + i] = 2 * c[n - 1] - c[n - 1 - i] }
    pasar(x, ss); x.reverse(); pasar(x, ss); x.reverse()
    return Float32Array.from(x.subarray(pad, pad + n))
  }) as Stereo
}

/**
 * Limpiar el bajo al separar en 4 (prendido desde el 13/12: el autor lo eligió escuchando; LIMPIAR_BAJO). Medido el 13/12: lo que SCNet deja colado en el bajo de más
 * (comparado con HT-Demucs) está arriba de ~800 Hz; con un pasa-bajos de 800 Hz y 24 dB por octava, los picos de
 * agudos del bajo de SCNet bajan 7 a 9 dB (quedan como los de HT-Demucs o menos) y el SDR contra las partes de verdad no cambia
 * (+0,05 dB de promedio, el peor caso −0,02). Lo que se saca va al resto, así las cuatro partes siguen sumando el tema.
 */
export const LIMPIAR_BAJO = true
export const BAJO_CORTE_HZ = 800
export const BAJO_ORDEN = 2

export function limpiarBajo(bajo: Stereo, resto: Stereo, hz = BAJO_CORTE_HZ, orden = BAJO_ORDEN): { bajo: Stereo; resto: Stereo } {
  const queda = filtroFaseCero(bajo, 'lp', hz, orden)
  const r = resto.map((c, ch) => Float32Array.from(c, (v, i) => v + bajo[ch][i] - queda[ch][i])) as Stereo
  return { bajo: queda, resto: r }
}
