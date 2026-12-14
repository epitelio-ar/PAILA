// El golpe fino de la grilla de PAILA (13/12, core/analysis/gridfino.ts; docs/pruebas/2026-12-13-grilla-mejor.md): si toda la
// grilla cae unos ms antes o después de donde arranca el golpe, se corre; si ya cae, si los golpes no son claros o si la
// diferencia es grande (otra cosa: un contratiempo), no se toca; tampoco si el flujo (la medida del juez) dice lo contrario.
// Con audio sintético: bombo en cada golpe a 125 BPM.
import { describe, expect, it } from 'vitest'
import { afinar, ataques, confirma } from '@paila/core/analysis/gridfino'
import { onsets } from '@paila/core/analysis/gridjuez'
import type { Grid } from '@paila/core/analysis/grid'

const SR = 22050, BPM = 125, P = 60 / BPM, T0 = 0.5

function bombos(dur: number, jitterMs = 0): Float32Array {
  const y = new Float32Array(SR * dur)
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1
  for (let i = 0; T0 + i * P < dur - 1; i++) {
    const s = Math.round((T0 + i * P + (jitterMs * rnd()) / 1000) * SR)
    let f = 0
    for (let k = 0; k < 0.2 * SR && s + k < y.length; k++) {
      f += (2 * Math.PI * (50 + 110 * Math.exp(-k / (0.015 * SR)))) / SR
      y[s + k] += Math.sin(f) * Math.exp(-k / (0.06 * SR)) + 0.5 * rnd() * Math.exp(-k / (0.004 * SR))
    }
  }
  return y
}

/** El flujo del tema, como lo calcula la app (solo si hace falta). */
const flujo = (y: Float32Array) => () => onsets(y, SR)
const grilla = (ms: number): Grid => ({ bpm: BPM, segments: [{ start: T0 + ms / 1000, bpm: BPM, beat: 1 }], errorMs: 3, variable: false })

describe('el golpe fino', () => {
  const y = bombos(120)

  it('mide dónde arranca el golpe respecto de las líneas', () => {
    const a = ataques(y, SR, grilla(0).segments, 5, 115)!
    expect(Math.abs(a.ms)).toBeLessThan(2)
    expect(ataques(y, SR, grilla(-15).segments, 5, 115)!.ms).toBeGreaterThan(12)
  })

  it('corre la grilla que cae unos ms corrida, para los dos lados', () => {
    for (const ms of [-35, -20, -10, 10, 20, 35]) {
      const r = afinar(y, SR, grilla(ms), flujo(y))
      expect(Math.abs(r.grid.segments[0].start - T0)).toBeLessThan(0.003)
      expect(Math.sign(r.ms)).toBe(-Math.sign(ms))
    }
  })

  it('no toca la que ya cae, ni la muy corrida, ni la de golpes que no son claros', () => {
    let pedido = 0
    const contar = () => { pedido++; return onsets(y, SR) }
    expect(afinar(y, SR, grilla(3), contar).ms).toBe(0)
    expect(afinar(y, SR, grilla(-60), contar).ms).toBe(0)
    expect(pedido).toBe(0) // el flujo se calcula solo si el golpe fino propone correrla
    const suelto = bombos(120, 25)
    expect(afinar(suelto, SR, grilla(-15), flujo(suelto)).ms).toBe(0)
    const nada = new Float32Array(SR * 60)
    expect(afinar(nada, SR, grilla(-15), flujo(nada)).ms).toBe(0)
  })
})

describe('el flujo frena al golpe fino', () => {
  it('si con el flujo la grilla corrida queda más lejos del golpe, no se confirma', () => {
    const y = bombos(120)
    // la que ya cae en el golpe, corrida 30 ms, se aleja: no; la que está 25 ms tarde, corrida hacia el golpe: sí
    expect(confirma(onsets(y, SR), grilla(0).segments, -30, 5, 115)).toBe(false)
    expect(confirma(onsets(y, SR), grilla(-25).segments, 25, 5, 115)).toBe(true)
  })
})
