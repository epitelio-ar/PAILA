// La grilla en el rango de BPM del género (core/analysis/gridfold.ts): casos de la comparación con Rekordbox del 08/12
// (docs/pruebas/grilla-rekordbox-2026-12-08.md): un rock que Beat This! marcó a 200 (Rekordbox y la ficha, 100) y una canción
// a 64 (Rekordbox, 125).
import { describe, expect, it } from 'vitest'
import { foldGrid, foldGridAnalysis, styleRange } from '@paila/core/analysis/gridfold'
import { gridBeats } from '@paila/core/analysis/grid'
import type { Grid } from '@paila/core/analysis/gridbase'

const grid = (segments: Grid['segments']): Grid => ({ bpm: segments[0].bpm, segments, errorMs: 5, variable: segments.length > 1 })
const near = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 0.002)

describe('foldGrid', () => {
  it('un tema a 200 queda a 100, con uno de cada dos golpes y el 1 en el mismo lugar', () => {
    const g = foldGrid(grid([{ start: 0.3, bpm: 200, beat: 1 }]))
    expect(g.bpm).toBe(100)
    const before = gridBeats([{ start: 0.3, bpm: 200, beat: 1 }], 0, 20), after = gridBeats(g.segments, 0, 20)
    expect(near(after.map((b) => b.time), before.filter((_, i) => i % 2 === 0).map((b) => b.time))).toBe(true)
    // el 1 y el 3 de antes son el 1 y el 2: el 1 nuevo cae en un 1 de antes
    for (const b of after.filter((x) => x.beat === 1)) expect(before.find((x) => Math.abs(x.time - b.time) < 0.002)?.beat).toBe(1)
  })

  it('si la grilla arranca en el 2, el primer golpe que queda es el 3 de antes: el 4 nuevo (el compás nuevo empieza en el primer 1)', () => {
    const g = foldGrid(grid([{ start: 1, bpm: 190, beat: 2 }]))
    expect(g.segments[0].start).toBeCloseTo(1 + 60 / 190, 3)
    expect(g.segments[0].beat).toBe(4)
  })

  it('un tema a 64 queda a 128: un golpe nuevo entre cada uno y el 1 sigue siendo el 1', () => {
    const g = foldGrid(grid([{ start: 0.5, bpm: 64.14, beat: 3 }]))
    expect(g.bpm).toBe(128.28)
    expect(g.segments).toEqual([{ start: 0.5, bpm: 128.28, beat: 1 }]) // el 3 de antes es el 1 del segundo compás nuevo
    const before = gridBeats([{ start: 0.5, bpm: 64.14, beat: 3 }], 0, 30).filter((b) => b.beat === 1).map((b) => b.time)
    const after = gridBeats(g.segments, 0, 30).filter((b) => b.beat === 1).map((b) => b.time)
    for (const t of before) expect(after.some((x) => Math.abs(x - t) < 0.002)).toBe(true)
  })

  it('en el rango no cambia nada (ni siquiera el objeto)', () => {
    const g = grid([{ start: 0, bpm: 124, beat: 1 }])
    expect(foldGrid(g)).toBe(g)
    expect(foldGrid(g, 95, 190)).toBe(g)
  })

  it('con BPM en la ficha va a su octava aunque las dos estén en el rango general (77 y 154)', () => {
    expect(foldGrid(grid([{ start: 0, bpm: 154.72, beat: 1 }]), 70, 180, 77.4).bpm).toBe(77.36)
    expect(foldGrid(grid([{ start: 0, bpm: 70, beat: 1 }]), 70, 180, 140).bpm).toBe(140)
    // un 3:2 no es la misma octava: no se toca (y en el rango, queda)
    const g = grid([{ start: 0, bpm: 120, beat: 1 }])
    expect(foldGrid(g, 70, 180, 80)).toBe(g)
    // sin BPM en la ficha, el rango
    expect(foldGrid(grid([{ start: 0, bpm: 200, beat: 1 }]), 70, 180, null).bpm).toBe(100)
  })

  it('con el rango de house (95–190) un tema a 90 pasa a 180', () => {
    expect(foldGrid(grid([{ start: 0, bpm: 90, beat: 1 }]), 95, 190).bpm).toBe(180)
  })

  it('variable, un tramo por compás: la cuenta del compás sigue de un tramo al otro', () => {
    // compases de 4 golpes a 196, 200 y 204: a la mitad, cada compás nuevo dura dos de antes (1 2 3 4 = 1 3 1 3 de antes)
    const segs: Grid['segments'] = []
    let t = 0.2
    for (let i = 0; i < 8; i++) { const bpm = 196 + (i % 3) * 4; segs.push({ start: t, bpm, beat: 1 }); t += (4 * 60) / bpm }
    const g = foldGrid({ ...grid(segs), bpm: 200 })
    expect(g.bpm).toBe(100)
    expect(g.segments.map((s) => s.beat)).toEqual([1, 3, 1, 3, 1, 3, 1, 3])
    const kept = gridBeats(g.segments, 0, t - 0.01)
    expect(kept.map((b) => b.beat).join('')).toBe('1234'.repeat(4))
  })
})

describe('foldGridAnalysis', () => {
  it('la energía por compás se junta de a dos al ir a la mitad y se repite al ir al doble', () => {
    const half = foldGridAnalysis({ grid: grid([{ start: 0, bpm: 200, beat: 1 }]), barEnergy: [1, 1, 0.5, 0.5, 0.2] })
    expect(half.barEnergy).toEqual([1, 0.5, 0.2])
    const dbl = foldGridAnalysis({ grid: grid([{ start: 0, bpm: 60, beat: 1 }]), barEnergy: [0.5, 1] })
    expect(dbl.grid!.bpm).toBe(120)
    expect(dbl.barEnergy).toEqual([0.5, 0.5, 1, 1])
  })

  it('sin grilla o en el rango, lo devuelve igual', () => {
    const a = { grid: null, barEnergy: [] }
    expect(foldGridAnalysis(a)).toBe(a)
    const b = { grid: grid([{ start: 0, bpm: 128, beat: 1 }]), barEnergy: [1] }
    expect(foldGridAnalysis(b)).toBe(b)
  })
})

describe('styleRange', () => {
  it('el rango del género, o de las carpetas si no hay género, o el general', () => {
    expect(styleRange('Tech House', 'x/tema.mp3')).toEqual({ min: 95, max: 190 })
    expect(styleRange(null, 'Reggaeton\\2024\\tema.mp3')).toEqual({ min: 80, max: 160 })
    expect(styleRange('Rock', 'Rock/tema.mp3')).toEqual({ min: 70, max: 180 })
    expect(styleRange(null, 'tema.mp3')).toEqual({ min: 70, max: 180 })
  })
})
