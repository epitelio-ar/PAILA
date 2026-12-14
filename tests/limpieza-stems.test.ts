// Tests de la limpieza después de separar (core/stems/limpieza.ts; docs/pruebas/2026-12-13-limpieza-stems.md): el filtro de
// fase cero corta donde dice, con la pendiente que dice y sin correr la fase; limpiar el bajo conserva la suma.
import { describe, expect, it } from 'vitest'
import { STEMS_RATE } from '@paila/core/analysis/stems'
import { filtroFaseCero, limpiarBajo, LIMPIAR_BAJO } from '../packages/core/stems/limpieza'

const tono = (n: number, hz: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / STEMS_RATE))
/** Ganancia (dB) en el medio del tramo, lejos de los bordes. */
const ganancia = (x: Float32Array, y: Float32Array) => {
  let a = 0, b = 0
  for (let i = x.length / 4; i < (3 * x.length) / 4; i++) { a += x[i] ** 2; b += y[i] ** 2 }
  return 10 * Math.log10(b / a)
}

describe('filtro de fase cero', () => {
  const n = STEMS_RATE * 2
  for (const orden of [1, 2, 4]) {
    it(`pasa-bajos de orden ${orden}: −6 dB en el corte, ${12 * orden} dB por octava`, () => {
      const g = (hz: number) => { const x = tono(n, hz); return ganancia(x, filtroFaseCero([x, x], 'lp', 400, orden)[0]) }
      expect(g(50)).toBeGreaterThan(-0.2) // orden 1, tres octavas abajo: −0,13 dB
      expect(g(400)).toBeCloseTo(-6.02, 0)
      // dos octavas arriba (1600 Hz) cae ~2·12·orden dB (la bilineal corta un poco más)
      expect(g(1600)).toBeLessThan(-2 * 12 * orden + 3)
      expect(g(1600)).toBeGreaterThan(-2 * 12 * orden - 6)
    })
    it(`pasa-altos de orden ${orden}: −6 dB en el corte`, () => {
      const g = (hz: number) => { const x = tono(n, hz); return ganancia(x, filtroFaseCero([x, x], 'hp', 100, orden)[0]) }
      expect(g(1000)).toBeGreaterThan(-0.1)
      expect(g(100)).toBeCloseTo(-6.02, 0)
      expect(g(25)).toBeLessThan(-2 * 12 * orden + 3)
    })
  }
  it('no corre la fase: lo que pasa queda alineado con el original', () => {
    const x = tono(n, 300), y = filtroFaseCero([x, x], 'lp', 300, 2)[0]
    let xy = 0, xx = 0, yy = 0
    for (let i = n / 4; i < (3 * n) / 4; i++) { xy += x[i] * y[i]; xx += x[i] ** 2; yy += y[i] ** 2 }
    expect(xy / Math.sqrt(xx * yy)).toBeGreaterThan(0.9999)
  })
})

describe('limpiar el bajo', () => {
  it('prendida de fábrica (el autor la eligió escuchando, 13/12)', () => expect(LIMPIAR_BAJO).toBe(true))
  it('saca lo de arriba de 800 Hz del bajo, lo manda al resto y la suma queda igual', () => {
    const n = STEMS_RATE * 2, grave = tono(n, 80), agudo = tono(n, 4000)
    const bajo = Float32Array.from(grave, (v, i) => v + 0.1 * agudo[i]), resto = tono(n, 1000).map((v) => v * 0.5)
    const r = limpiarBajo([bajo, bajo], [resto, resto])
    // el grave queda casi igual y el agudo se va (dos octavas y media arriba del corte, a 24 dB por octava)
    expect(ganancia(grave, r.bajo[0])).toBeGreaterThan(-0.05)
    const sacado = Float32Array.from(bajo, (v, i) => v - r.bajo[0][i])
    expect(ganancia(Float32Array.from(agudo, (v) => 0.1 * v), sacado)).toBeGreaterThan(-0.5)
    for (let i = 0; i < n; i += 997) expect(r.bajo[0][i] + r.resto[0][i]).toBeCloseTo(bajo[i] + resto[i], 5)
  })
})
