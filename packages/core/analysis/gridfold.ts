// La grilla en el rango de BPM del género (bpmrange.ts), como el BPM de la ficha: Beat This! a veces marca el doble (un rock
// a 200 en vez de 100) o la mitad (64 en vez de 128), y la grilla salía así a Rekordbox (AverageBpm y TEMPO) aunque la ficha
// dijera otra cosa (docs/pruebas/grilla-rekordbox-2026-12-08.md). Puro.
import type { Grid, GridSegment } from './gridbase'
import { DEFAULT_RANGE, styleOf, type BpmStyle } from './bpmrange'

const r2 = (x: number) => Math.round(x * 100) / 100
const r3 = (x: number) => Math.round(x * 1000) / 1000

/** Golpes al doble: entre cada golpe va otro; el 1 y el 3 de antes son el 1 de cada compás nuevo. */
function doubled(segs: GridSegment[]): GridSegment[] {
  return segs.map((s) => ({ start: s.start, bpm: s.bpm * 2, beat: (((s.beat - 1) * 2) % 4) + 1 }))
}

/**
 * Golpes a la mitad: queda uno de cada dos, contando desde el primer 1 (el 1 y el 3 de antes son el 1 y el 2 nuevos). La
 * cuenta sigue de un tramo al otro, así un tema con un tramo por compás no arranca un compás nuevo en cada tramo.
 */
function halved(segs: GridSegment[]): GridSegment[] {
  const g0 = (5 - segs[0].beat) % 4 // el primer 1, en golpes desde el principio
  let g = 0 // golpes desde el principio hasta el tramo
  return segs.map((s, i) => {
    const at = g
    if (i + 1 < segs.length) g += Math.round(((segs[i + 1].start - s.start) * s.bpm) / 60)
    const skip = (((at - g0) % 2) + 2) % 2
    const k = (at + skip - g0) / 2
    return { start: skip ? r3(s.start + 60 / s.bpm) : s.start, bpm: s.bpm / 2, beat: (((k % 4) + 4) % 4) + 1 }
  }).filter((s, i, a) => i + 1 >= a.length || s.start < a[i + 1].start) // un tramo de un golpe solo puede quedar sin golpes
}

/**
 * La grilla con el BPM entre `min` y `max` (sin incluirlo), doblando o partiendo a la mitad todos los tramos juntos. Si la
 * ficha ya tiene BPM (`card`) y la grilla va justo al doble o a la mitad (±4 %), va a la octava de la ficha: el rango
 * general (70–180) es más que una octava y en un rock caben 77 y 154 a la vez. En la comparación con Rekordbox, en esos
 * casos la ficha acertó tantas veces como la grilla: gana que las dos digan lo mismo.
 */
export function foldGrid(grid: Grid, min = DEFAULT_RANGE.min, max = DEFAULT_RANGE.max, card?: number | null): Grid {
  let g = grid
  const near = (r: number) => Math.abs(r - 1) < 0.04
  for (let i = 0; card && card > 0 && i < 2; i++) {
    if (near(g.bpm / card / 2)) g = { ...g, bpm: r2(g.bpm / 2), segments: halved(g.segments) }
    else if (near((g.bpm * 2) / card)) g = { ...g, bpm: r2(g.bpm * 2), segments: doubled(g.segments) }
  }
  if (g !== grid) return g
  for (let i = 0; i < 3 && g.bpm < min; i++) g = { ...g, bpm: r2(g.bpm * 2), segments: doubled(g.segments) }
  for (let i = 0; i < 3 && g.bpm >= max; i++) g = { ...g, bpm: r2(g.bpm / 2), segments: halved(g.segments) }
  return g
}

/**
 * Lo mismo con la energía de cada compás (`barEnergy`, desde el primer 1): al doble, cada compás de antes son dos; a la
 * mitad, cada compás nuevo junta dos de antes. Vuelve a quedar con el más fuerte en 1.
 */
export function foldGridAnalysis<T extends { grid: Grid | null; barEnergy: number[] }>(g: T, min = DEFAULT_RANGE.min, max = DEFAULT_RANGE.max, card?: number | null): T {
  if (!g.grid) return g
  const grid = foldGrid(g.grid, min, max, card)
  if (grid === g.grid) return g
  let e = g.barEnergy
  for (let f = grid.bpm / g.grid.bpm; f > 1.5; f /= 2) e = e.flatMap((x) => [x, x])
  for (let f = grid.bpm / g.grid.bpm; f < 0.75; f *= 2) e = Array.from({ length: Math.ceil(e.length / 2) }, (_, i) => Math.sqrt(((e[2 * i] ** 2) + ((e[2 * i + 1] ?? e[2 * i]) ** 2)) / 2))
  const top = Math.max(1e-9, ...e)
  return { ...g, grid, barEnergy: e.map((x) => Math.round((x / top) * 1000) / 1000) }
}

/** El rango de BPM de un tema según su género o sus carpetas, como el BPM de la ficha (`styledBpm`, core/reanalysis.ts). */
export function styleRange(genre: string | null, relPath: string, styles?: BpmStyle[]): { min: number; max: number } {
  const dir = relPath.replaceAll('\\', '/').split('/').slice(0, -1).join('/')
  const st = styleOf(genre, dir || null, styles)
  return st ? { min: st.min, max: st.min * 2 } : DEFAULT_RANGE
}
