// El juez de scripts/grilla-rekordbox.ts: qué grilla (PAILA o Rekordbox) cae mejor en el audio, sin Beat This! (así la
// comparación no se favorece a sí misma). Golpes que se oyen: flujo espectral menos el promedio de alrededor (como
// scripts/grilla-vivo.ts). El 1 del compás: en la música con frases, lo nuevo entra en el 1 (las subidas de energía más
// grandes caen ahí). Y cómo se agrupa cada tema por género. Puro, sin archivos.
import { getFft } from '@paila/core/analysis/fft'
import { gridBeats, type GridSegment } from '@paila/core/analysis/grid'
import type { envelopes } from '@paila/core/analysis/gridscan'

const ESR = 22050, N = 1024, HOP = 110 // ~200 cuadros por segundo
const FPS = ESR / HOP
const frameAt = (t: number) => Math.round((t * ESR - N / 2) / HOP)

/** Dónde empieza un golpe que se oye (audio mono a 22050 Hz). */
export function onsets(x: Float32Array): Float32Array {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1)
  const fft = getFft(N), re = new Float64Array(N), im = new Float64Array(N)
  let prev = new Float64Array(N / 2), cur = new Float64Array(N / 2)
  const flux = new Float32Array(frames)
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * fft.win[i]; im[i] = 0 }
    fft.run(re, im)
    let s = 0
    for (let k = 1; k < N / 2; k++) { cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k])); const d = cur[k] - prev[k]; if (d > 0) s += d }
    flux[f] = s
    const t = prev; prev = cur; cur = t
  }
  const w = Math.round(FPS / 4), out = new Float32Array(frames)
  let acc = 0
  for (let f = 0; f < frames; f++) {
    acc += flux[f]; if (f - 2 * w - 1 >= 0) acc -= flux[f - 2 * w - 1]
    const c = f - w
    if (c >= 0) out[c] = Math.max(0, flux[c] - acc / Math.min(f + 1, 2 * w + 1))
  }
  return out
}

/** Qué tan fuerte cae una grilla en los golpes (1 = al azar) y, por tramo de 8 compases, cuánto se corre (ms, el peor). */
function fuerza(env: Float32Array, mean: number, segs: GridSegment[], from: number, to: number, corrida = 0) {
  const beats = gridBeats(segs, from, to)
  let sum = 0
  const offs: number[] = []
  const r = Math.round(0.07 * FPS)
  for (let i = 0; i < beats.length; i++) {
    const per = i + 1 < beats.length ? beats[i + 1].time - beats[i].time : 0.5
    const c = frameAt(beats[i].time + corrida * per)
    let hit = 0
    for (let d = -2; d <= 2; d++) hit = Math.max(hit, env[c + d] ?? 0)
    sum += hit
    let best = 0, bestD = 0
    for (let d = -r; d <= r; d++) { const v = env[c + d] ?? 0; if (v > best) { best = v; bestD = d } }
    offs.push(best > mean * 1.5 ? (bestD * 1000) / FPS : NaN)
  }
  const tramos: number[] = []
  for (let i = 0; i + 16 <= offs.length; i += 32) {
    const xs = offs.slice(i, i + 32).filter((o) => !Number.isNaN(o)).sort((a, b) => a - b)
    if (xs.length >= 10) tramos.push(Math.abs(xs[xs.length >> 1]))
  }
  return { f: beats.length ? sum / beats.length / mean : 0, peor: tramos.length ? Math.max(...tramos) : NaN }
}

/**
 * En qué golpe de la grilla (0 = el 1) caen las subidas de energía más grandes: por cada golpe, la energía de los 4 que
 * siguen contra los 4 de antes; se toman las 12 subidas más grandes del tema y se cuenta dónde caen. Devuelve la parte que
 * cae en el 1 (0–1) y el golpe más votado.
 */
function uno(e: ReturnType<typeof envelopes>, segs: GridSegment[], from: number, to: number) {
  const beats = gridBeats(segs, from, to)
  if (beats.length < 40) return { enUno: NaN, gana: -1 }
  const at = (t: number, len: number) => {
    const a = Math.max(0, Math.round(t * e.fps)), b = Math.min(e.energy.length, a + Math.max(1, Math.round(len * e.fps)))
    let s = 0
    for (let i = a; i < b; i++) s += e.energy[i]
    return s / Math.max(1, b - a)
  }
  const jumps: { j: number; beat: number }[] = []
  for (let i = 4; i + 4 < beats.length; i++) {
    const len = beats[i + 4].time - beats[i].time
    const before = at(beats[i - 4].time, beats[i].time - beats[i - 4].time), after = at(beats[i].time, len)
    jumps.push({ j: (after - before) / Math.max(1e-9, after + before), beat: beats[i].beat })
  }
  const top = jumps.filter((x) => x.j > 0.08).sort((a, b) => b.j - a.j).slice(0, 12)
  if (top.length < 4) return { enUno: NaN, gana: -1 }
  const votes = [0, 0, 0, 0]
  for (const x of top) votes[(x.beat - 1 + 4) % 4]++
  return { enUno: votes[0] / top.length, gana: votes.indexOf(Math.max(...votes)) }
}

/**
 * Cuánto habría que correr una grilla para que caiga justo en los golpes que se oyen (ms, de −80 a +80, de a un cuadro):
 * + = la grilla está antes del audio. NaN si no hay un pico claro.
 */
export function alinear(env: Float32Array, mean: number, segs: GridSegment[], from: number, to: number): number {
  const frames = gridBeats(segs, from, to).map((b) => (b.time * ESR - N / 2) / HOP)
  let best = -1, bestD = 0, sum = 0, cnt = 0
  const r = Math.round(0.08 * FPS)
  for (let d = -r; d <= r; d++) {
    let s = 0
    for (const f of frames) { const c = Math.round(f + d); s += Math.max(env[c] ?? 0, 0.5 * ((env[c - 1] ?? 0) + (env[c + 1] ?? 0))) }
    s /= Math.max(1, frames.length)
    sum += s; cnt++
    if (s > best) { best = s; bestD = d }
  }
  return best > 1.5 * (sum / cnt) && best > 1.5 * mean ? Math.round((bestD * 1000) / FPS) : NaN
}

/**
 * Dónde arranca el golpe respecto de cada línea de la grilla, fino (sin la ventana de 46 ms del flujo): energía en
 * cuadros de 2 ms cada 0,5 ms, y el ataque es la mayor subida (en 5 ms) a ±60 ms de la línea. Mediana de la mitad de los
 * golpes más claros, en ms: + = el golpe llega después de la línea (la grilla va antes). NaN si hay pocos golpes claros.
 */
export function ataque(y: Float32Array, segs: GridSegment[], from: number, to: number): number {
  const W = Math.round(0.002 * ESR), H = Math.max(1, Math.round(0.0005 * ESR)), back = 10, r = Math.round(0.06 * ESR / H)
  const hits: { d: number; s: number }[] = []
  for (const b of gridBeats(segs, from, to)) {
    const c = Math.round(b.time * ESR)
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
    hits.push({ d: (bestK * H * 1000) / ESR, s: best })
  }
  if (hits.length < 20) return NaN
  const top = hits.sort((a, b) => b.s - a.s).slice(0, hits.length >> 1).map((h) => h.d).sort((a, b) => a - b)
  return Math.round(top[top.length >> 1] * 10) / 10
}

/**
 * Dónde empieza el compás según cómo cambia la música: lo nuevo (una entrada, un corte) cae en el 1, así que con los
 * compases bien puestos la energía salta más de un compás al siguiente que con los compases corridos (los saltos quedan
 * repartidos entre dos). Para cada corrimiento de 0 a 3 golpes, la suma de |log E(compás) − log E(anterior)|. Devuelve el
 * corrimiento que gana (0 = el 1 de la grilla está bien) y cuánto le saca al segundo (1 = nada).
 */
export function compas(y: Float32Array, segs: GridSegment[], from: number, to: number): { corre: number; ventaja: number } {
  const beats = gridBeats(segs, from, to)
  if (beats.length < 48) return { corre: -1, ventaja: NaN }
  const e: number[] = []
  for (let i = 0; i + 1 < beats.length; i++) {
    const a = Math.round(beats[i].time * ESR), b = Math.round(beats[i + 1].time * ESR)
    let s = 0
    for (let k = a; k < b; k++) s += y[k] * y[k]
    e.push(s / Math.max(1, b - a))
  }
  const first1 = beats.findIndex((b) => b.beat === 1)
  const score = [0, 1, 2, 3].map((p) => {
    const bars: number[] = []
    for (let i = first1 + p; i + 4 <= e.length; i += 4) bars.push(Math.log(1e-9 + (e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / 4))
    let t = 0
    for (let k = 1; k < bars.length; k++) t += Math.abs(bars[k] - bars[k - 1])
    return t / Math.max(1, bars.length - 1)
  })
  const order = [0, 1, 2, 3].sort((a, b) => score[b] - score[a])
  return { corre: order[0], ventaja: Math.round((score[order[0]] / Math.max(1e-9, score[order[1]])) * 100) / 100 }
}

export interface Juicio {
  /** Cuánto habría que correr cada grilla para caer justo en el audio (ms; + = la grilla va antes). */
  pAlinear: number; rbAlinear: number
  pFuerza: number; rbFuerza: number; pMedio: number; rbMedio: number; pPeorMs: number; rbPeorMs: number
  pUno: number; rbUno: number
  /** Dónde arranca el golpe respecto de cada grilla, fino (ms; + = la grilla va antes), con `ataque`. */
  pAtaque: number; rbAtaque: number
  /** Quién cae mejor en los golpes: paila, rekordbox o empate (menos del 8 % de diferencia). */
  gana: string
  /** Quién pone el 1 donde entran las frases. */
  ganaUno: string
}

const r2 = (x: number) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : NaN)

export function juez(y: Float32Array, e: ReturnType<typeof envelopes>, dur: number, ours: GridSegment[] | null, theirs: GridSegment[]): Juicio {
  const env = onsets(y)
  let mean = 0
  for (const v of env) mean += v
  mean = mean / Math.max(1, env.length) || 1e-9
  const a = dur * 0.05, b = dur * 0.95
  const rb = fuerza(env, mean, theirs, a, b), rbM = fuerza(env, mean, theirs, a, b, 0.5)
  const p = ours ? fuerza(env, mean, ours, a, b) : { f: NaN, peor: NaN }
  const pM = ours ? fuerza(env, mean, ours, a, b, 0.5) : { f: NaN, peor: NaN }
  const pu = ours ? uno(e, ours, a, b) : { enUno: NaN, gana: -1 }
  const ru = uno(e, theirs, a, b)
  const gana = !ours ? '-' : Math.abs(p.f - rb.f) < 0.08 * Math.max(p.f, rb.f) ? 'empate' : p.f > rb.f ? 'paila' : 'rekordbox'
  const ganaUno = !ours || !Number.isFinite(pu.enUno) || !Number.isFinite(ru.enUno) ? '-' : Math.abs(pu.enUno - ru.enUno) < 0.17 ? 'empate' : pu.enUno > ru.enUno ? 'paila' : 'rekordbox'
  const pA = ours ? alinear(env, mean, ours, a, b) : NaN, rbA = alinear(env, mean, theirs, a, b)
  return { pAlinear: pA, rbAlinear: rbA, pFuerza: r2(p.f), rbFuerza: r2(rb.f), pMedio: r2(pM.f), rbMedio: r2(rbM.f), pPeorMs: Math.round(p.peor), rbPeorMs: Math.round(rb.peor), pUno: r2(pu.enUno), rbUno: r2(ru.enUno), pAtaque: ours ? ataque(y, ours, a, b) : NaN, rbAtaque: ataque(y, theirs, a, b), gana, ganaUno }
}

/** Cómo se relacionan dos BPM: igual (±0,06), cerca (±0,5), cerca2 (±2), doble, mitad, 3:2, 2:3 u otro. */
export function claseBpm(p: number, rb: number): string {
  const d = Math.abs(p - rb)
  if (d < 0.06) return 'igual'
  if (d < 0.5) return 'cerca'
  if (d < 2) return 'cerca2'
  for (const [k, name] of [[2, 'doble'], [0.5, 'mitad'], [1.5, '3:2'], [2 / 3, '2:3'], [4 / 3, '4:3'], [0.75, '3:4']] as const) if (Math.abs(p / rb - k) < 0.02) return name
  return 'otro'
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const GRUPOS: [string, 'programada' | 'tocada' | '?', RegExp][] = [
  ['electrónica', 'programada', /house|techno|minimal|trance|electro|edm|drum|dubstep|dance|disco|acid|big beat|breaks|garage|psy|industrial|ambient|synth/],
  ['urbano', 'programada', /reggaeton|regueton|trap|hip hop|hip-hop|rap|dembow|r&b|rnb|dancehall/],
  ['cumbia y tropical', '?', /cumbia|cuarteto|merengue|salsa|tropical|bachata/],
  ['rock', 'tocada', /rock|metal|punk|blues|grunge|new wave|ska|alternative|indie/],
  ['jazz, folk y clásica', 'tocada', /jazz|folk|folcklore|folklore|clasic|classical|baroque|tango|soul|funk|bossa|soundtrack/],
  ['pop', '?', /pop|latin|top 40|80s/],
]
/** El grupo de un tema según el género del tag (el primero que coincide) y si es música programada o tocada. */
export function grupoDe(genre: string | null): { grupo: string; tipo: 'programada' | 'tocada' | '?' } {
  if (!genre?.trim() || /^(other|unknown)$/i.test(genre.trim())) return { grupo: 'sin género', tipo: '?' }
  const g = norm(genre)
  for (const [grupo, tipo, re] of GRUPOS) if (re.test(g)) return { grupo, tipo }
  return { grupo: 'otros', tipo: '?' }
}
