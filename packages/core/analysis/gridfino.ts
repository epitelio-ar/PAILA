// El golpe fino (13/12, docs/pruebas/2026-12-13-grilla-mejor.md): Beat This! marca los golpes en cuadros de 20 ms y la recta
// que se ajusta promedia ese error, salvo cuando un golpe dura un número justo de cuadros (120 BPM = 25, 125 = 24, 150 = 20): ahí
// todos caen igual de corridos y la grilla entera queda unos ms antes o después del golpe. Se mira en el audio dónde arranca cada
// golpe (cuadros de 2 ms) y, si toda la grilla está corrida de forma pareja y el flujo (la medida del juez, más gruesa) no dice lo
// contrario, se corre. Puro.
import { gridBeats, shiftGrid, type Grid, type GridSegment } from './grid'
import { alinear, EN_GOLPE_MS, type Golpes } from './gridjuez'

/**
 * Dónde arranca el golpe respecto de cada línea, fino: energía en cuadros de 2 ms cada 0,5 ms y el ataque es la mayor subida (en
 * 5 ms) a ±60 ms de la línea. De la mitad de los golpes más claros: la mediana (ms; + = el golpe llega después de la línea) y
 * cuánto varía (ms, de un cuarto a tres cuartos). null si hay pocos golpes claros.
 */
export function ataques(y: Float32Array, sr: number, segs: GridSegment[], from: number, to: number): { ms: number; varia: number; n: number } | null {
  const W = Math.round(0.002 * sr), H = Math.max(1, Math.round(0.0005 * sr)), back = 10, r = Math.round((0.06 * sr) / H)
  const hits: { d: number; s: number }[] = []
  for (const b of gridBeats(segs, from, to)) {
    const c = Math.round(b.time * sr)
    if (c - (r + back) * H - W < 0 || c + (r + 1) * H + W > y.length) continue
    const e: number[] = []
    for (let k = -r - back; k <= r; k++) {
      let s = 0
      const a = c + k * H
      for (let i = a; i < a + W; i++) s += y[i] * y[i]
      e.push(Math.log(s + 1e-9))
    }
    let best = -Infinity, bestK = 0
    for (let k = back; k < e.length; k++) { const d = e[k] - e[k - back]; if (d > best) { best = d; bestK = k - back - r } }
    hits.push({ d: (bestK * H * 1000) / sr, s: best })
  }
  if (hits.length < 40) return null
  const top = hits.sort((a, b) => b.s - a.s).slice(0, hits.length >> 1).map((h) => h.d).sort((a, b) => a - b)
  const q = (f: number) => top[Math.min(top.length - 1, Math.floor(f * top.length))]
  return { ms: Math.round(q(0.5) * 10) / 10, varia: Math.round((q(0.75) - q(0.25)) * 10) / 10, n: top.length }
}

/** Desde cuántos ms corridos se afina, y hasta cuántos (más es otra cosa: un contratiempo, otra grilla). */
export const FINO_DESDE_MS = 6
export const FINO_HASTA_MS = 40
/** Cuánto pueden variar los ataques (ms) para fiarse de la mediana: en un tema con golpes claros varían poco. */
export const FINO_VARIA_MS = 12

/**
 * La otra medida (el flujo, `alinear` de gridjuez.ts) tiene que estar de acuerdo: corrida, la grilla no puede quedar más lejos
 * del golpe que antes. Frena los temas donde la mayor subida de energía llega tarde (un bombo que crece lento).
 */
export function confirma(g: Golpes, segs: GridSegment[], ms: number, from: number, to: number): boolean {
  const a0 = alinear(g, segs, from, to), a1 = alinear(g, shiftGrid(segs, ms / 1000), from, to)
  return a0 != null && a1 != null && Math.abs(a1 - EN_GOLPE_MS) <= Math.abs(a0 - EN_GOLPE_MS)
}

/**
 * La grilla corrida para que sus líneas caigan donde arranca el golpe; la misma si ya cae o si no se puede saber. `golpes`: el
 * flujo del tema (gridjuez.ts, `onsets`), que se calcula solo si hace falta.
 */
export function afinar(y: Float32Array, sr: number, grid: Grid, golpes: () => Golpes): { grid: Grid; ms: number } {
  const dur = y.length / sr, from = dur * 0.05, to = dur * 0.95
  const a = ataques(y, sr, grid.segments, from, to)
  if (!a || a.varia > FINO_VARIA_MS || Math.abs(a.ms) < FINO_DESDE_MS || Math.abs(a.ms) > FINO_HASTA_MS) return { grid, ms: 0 }
  if (!confirma(golpes(), grid.segments, a.ms, from, to)) return { grid, ms: 0 }
  return { grid: { ...grid, segments: shiftGrid(grid.segments, a.ms / 1000) }, ms: a.ms }
}
