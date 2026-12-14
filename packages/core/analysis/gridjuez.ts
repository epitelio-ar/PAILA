// El juez de la grilla (E25, 13/12): cuando un tema tiene la grilla de PAILA y la que trajo Rekordbox (o Serato), cuál cae
// mejor en el audio. Mide cada grilla contra lo que se oye, sin Beat This! (así no se favorece a sí misma): en cuántas líneas
// hay un golpe claro y pega más bombo que a medio golpe (si no, la línea está en el contratiempo). Si no está seguro, no elige:
// queda lo de siempre. Medido en docs/pruebas/2026-12-13-grilla-mejor.md. Puro, sin archivos.
import { getFft } from './fft'
import { gridBeats, nearestBeat, type GridSegment } from './grid'
import { kickAtOf, offbeatScore, OFFBEAT_RATIO, type KickAt } from './gridkick'
import type { MotivoGrilla } from '@paila/shared/types'

/** Los golpes que se oyen de un tema (`onsets`): uno por cuadro, `fps` cuadros por segundo, y cada cuadro mira `lag` s hacia adelante. */
export interface Golpes { ons: Float32Array; fps: number; lag: number }

/**
 * Dónde empieza un golpe que se oye: el flujo espectral (cuánto sube cada banda de un cuadro al siguiente) menos el promedio de
 * su cuarto de segundo, ~200 cuadros por segundo. Así lo mide también scripts/grilla-banco.ts (audio a 22050 Hz).
 */
export function onsets(x: Float32Array, sr = 22050): Golpes {
  const N = sr >= 44100 ? 2048 : 1024, hop = Math.round((sr * 110) / 22050)
  const frames = Math.max(0, Math.floor((x.length - N) / hop) + 1)
  const fft = getFft(N), re = new Float64Array(N), im = new Float64Array(N)
  let prev = new Float64Array(N / 2), cur = new Float64Array(N / 2)
  const flux = new Float32Array(frames)
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * hop + i] * fft.win[i]; im[i] = 0 }
    fft.run(re, im)
    let s = 0
    for (let k = 1; k < N / 2; k++) { cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k])); const d = cur[k] - prev[k]; if (d > 0) s += d }
    flux[f] = s
    const t = prev; prev = cur; cur = t
  }
  const fps = sr / hop, w = Math.round(fps / 4), out = new Float32Array(frames)
  let acc = 0
  for (let f = 0; f < frames; f++) {
    acc += flux[f]; if (f - 2 * w - 1 >= 0) acc -= flux[f - 2 * w - 1]
    const c = f - w
    if (c >= 0) out[c] = Math.max(0, flux[c] - acc / Math.min(f + 1, 2 * w + 1))
  }
  return { ons: out, fps, lag: N / 2 / sr }
}

/** El cuadro de los golpes que corresponde a un momento: la ventana centrada en él. */
const frameAt = (g: Golpes, t: number) => Math.round((t - g.lag) * g.fps)

/** Lo que el juez oye de un tema: los golpes (`onsets`), el bombo solo (`kickEnvelope`, `fps` cuadros por segundo) y cuánto dura. */
export interface Oido { golpes: Golpes; kick: Float32Array; fps: number; dur: number }

/**
 * Qué parte de las líneas cae en el golpe: un golpe claro (el flujo, al menos el doble del promedio del tema) a ±35 ms de la
 * línea (el flujo marca el golpe ~12 ms antes: se mira alrededor de línea − 12 ms), con más bombo en la línea que a medio
 * golpe para cada lado. Se mira el bombo y no todo el flujo porque los hi-hats del house pegan a medio golpe (E3, 13/12).
 * `compases`: solo las líneas del 1; `golpes`: todas.
 */
export function enGolpe(g: Golpes, segs: GridSegment[], from: number, to: number, kickAt: KickAt) {
  const ons = g.ons
  let mean = 0
  for (const v of ons) mean += v
  mean /= Math.max(1, ons.length)
  const ls = gridBeats(segs, from, to), w = Math.round(0.035 * g.fps)
  const maxAt = (t: number) => { const c = frameAt(g, t - 0.012); let m = 0; for (let d = -w; d <= w; d++) m = Math.max(m, ons[c + d] ?? 0); return m }
  let n = 0, hit = 0, nb = 0, hitb = 0
  for (let i = 0; i < ls.length; i++) {
    const t = ls[i].time, p = i + 1 < ls.length ? ls[i + 1].time - t : t - (ls[i - 1]?.time ?? t - 0.5)
    const ok = maxAt(t) >= 2 * mean && kickAt(t) >= Math.max(kickAt(t - p / 2), kickAt(t + p / 2))
    n++; if (ok) hit++
    if (ls[i].beat === 1) { nb++; if (ok) hitb++ }
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return { compases: nb ? r3(hitb / nb) : null, golpes: n ? r3(hit / n) : null, lineas: nb }
}

/**
 * Cuánto habría que correr una grilla para que sus líneas caigan justo en los golpes que se oyen (ms, de −80 a +80, de a un
 * cuadro de 5 ms; + = la grilla va antes del golpe). El flujo marca el golpe unos 10 ms antes de que arranque: una grilla en el
 * golpe da cerca de EN_GOLPE_MS. null si no hay un pico claro.
 */
export function alinear(g: Golpes, segs: GridSegment[], from: number, to: number): number | null {
  const env = g.ons, frames = gridBeats(segs, from, to).map((b) => (b.time - g.lag) * g.fps)
  let mean = 0
  for (const v of env) mean += v
  mean = mean / Math.max(1, env.length) || 1e-9
  let best = -1, bestD = 0, sum = 0, cnt = 0
  const r = Math.round(0.08 * g.fps)
  for (let d = -r; d <= r; d++) {
    let s = 0
    for (const f of frames) { const c = Math.round(f + d); s += Math.max(env[c] ?? 0, 0.5 * ((env[c - 1] ?? 0) + (env[c + 1] ?? 0))) }
    s /= Math.max(1, frames.length)
    sum += s; cnt++
    if (s > best) { best = s; bestD = d }
  }
  return best > 1.5 * (sum / cnt) && best > 1.5 * mean ? Math.round((bestD * 1000) / g.fps) : null
}

/** Dónde da `alinear` una grilla puesta justo donde arranca el golpe (medido en el banco del 13/12: la mediana de las de PAILA). */
export const EN_GOLPE_MS = -10

/**
 * Cómo cae una grilla en el audio: qué parte de las líneas (todas y las del 1) cae en el golpe, el bombo a medio golpe contra
 * en las líneas y cuánto habría que correrla para que caiga justo (`alinear`, ms).
 */
export interface Medida { golpes: number; compases: number; lineas: number; bombo: number | null; al: number | null }

export function medir(o: Oido, segs: GridSegment[], kickAt = kickAtOf(o.kick, o.fps)): Medida | null {
  const a = o.dur * 0.05, b = o.dur * 0.95
  const m = enGolpe(o.golpes, segs, a, b, kickAt)
  if (m.golpes == null || m.compases == null) return null
  const s = offbeatScore(gridBeats(segs, a, b).map((x) => x.time), kickAt)
  return { golpes: m.golpes, compases: m.compases, lineas: m.lineas, bombo: s ? Math.round(s.ratio * 100) / 100 : null, al: alinear(o.golpes, segs, a, b) }
}

/**
 * Dónde cae una grilla respecto de la otra, en el medio del tema (del 20 % al 80 %): cuánto se corre (ms, la mediana; + = la de
 * PAILA va después), qué parte de un golpe es eso, cuánto varía (ms, de un cuarto a tres cuartos de los golpes: si las dos van
 * parejas, poco; si una se mueve y la otra no, mucho) y en qué golpe de la otra cae el 1 de la de PAILA (1 = el mismo).
 */
export function cruce(paila: GridSegment[], suya: GridSegment[], dur: number) {
  const bs = gridBeats(paila, dur * 0.2, dur * 0.8)
  const offs: number[] = [], votes = [0, 0, 0, 0, 0]
  let per = 0
  for (const x of bs) {
    const n = nearestBeat(suya, x.time)
    if (!n) continue
    offs.push(n.offset)
    if (x.beat === 1) votes[n.beat]++
  }
  if (offs.length < 16) return null
  for (let i = 1; i < bs.length; i++) per += bs[i].time - bs[i - 1].time
  per /= Math.max(1, bs.length - 1)
  const s = [...offs].sort((x, y) => x - y), q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))]
  const med = q(0.5)
  return { ms: Math.round(med * 1000), golpe: Math.round((med / per) * 100) / 100, varia: Math.round((q(0.75) - q(0.25)) * 1000), uno: votes.indexOf(Math.max(...votes)) }
}

/** Por qué se eligió una grilla, o por qué no (sin 'sin-juicio', que es de la vista: shared/types/dj.ts). */
export type Motivo = Exclude<MotivoGrilla, 'sin-juicio'>

export interface Juicio {
  /** La que cae mejor: la de PAILA, la que trajo Rekordbox o Serato (`suya`), o ninguna si no está seguro (queda lo de siempre). */
  elige: 'paila' | 'suya' | null
  motivo: Motivo
  paila: Medida | null
  suya: Medida | null
  cruce: ReturnType<typeof cruce>
}

/** Cuánto más tiene que caer en el golpe la elegida (en todas las líneas, o en las del 1 si los golpes coinciden), de 0 a 1. */
export const GANA_GOLPES = 0.15
export const GANA_COMPAS = 0.25
/** Corrida fina: la elegida cae a menos de FINO_MS del golpe y la otra, al menos FINO_GANA_MS más lejos. */
export const FINO_MS = 8
export const FINO_GANA_MS = 12
/** Desde cuántas líneas del 1 se juzga (unos 3 minutos a 120 BPM): con menos, cualquier diferencia puede ser suerte. */
export const MIN_LINEAS = 48

/**
 * Cuál de las dos grillas cae mejor en el audio (`suya` ya en el tiempo de PAILA). Elige solo si está seguro:
 * - una cae en el contratiempo (el bombo a medio golpe pega 1,6 veces más que en sus líneas, como en gridkick.ts) y la otra no;
 * - si no, la que cae en el golpe en GANA_GOLPES más de las líneas, sin perder en las del 1;
 * - con los mismos golpes y el 1 en otro lado, la que pone más 1 en el golpe (GANA_COMPAS más).
 * Con pocas líneas o sin bombo que se distinga (un tema sin batería), no elige.
 */
export function juzgar(o: Oido, paila: GridSegment[], suya: GridSegment[]): Juicio {
  const kickAt = kickAtOf(o.kick, o.fps)
  const p = medir(o, paila, kickAt), s = medir(o, suya, kickAt), c = cruce(paila, suya, o.dur)
  const no = (motivo: Motivo): Juicio => ({ elige: null, motivo, paila: p, suya: s, cruce: c })
  if (!p || !s) return no('dudoso')
  const si = (elige: 'paila' | 'suya', motivo: Motivo): Juicio => ({ elige, motivo, paila: p, suya: s, cruce: c })
  const mismos = c && Math.abs(c.ms) < 10 && c.varia < 20
  if (mismos && c.uno === 1) return no('iguales')
  const medio = !!c && Math.abs(Math.abs(c.golpe) - 0.5) < 0.15 && c.varia < 40
  const atras = (m: Medida) => m.bombo != null && m.bombo >= OFFBEAT_RATIO, firme = (m: Medida) => m.bombo != null && m.bombo < 1
  if (medio && atras(s) && firme(p) && p.compases > s.compases) return si('paila', 'contratiempo')
  if (medio && atras(p) && firme(s) && s.compases > p.compases) return si('suya', 'contratiempo')
  if (Math.min(p.lineas, s.lineas) < MIN_LINEAS) return no('dudoso')
  const dg = p.golpes - s.golpes, dc = p.compases - s.compases
  // por qué: la que gana se mueve y la otra es fija, la otra está corrida unas decenas de ms, o simplemente cae más en el golpe
  const por = (gana: GridSegment[], pierde: GridSegment[]): Motivo =>
    gana.length > 1 && new Set(pierde.map((x) => x.bpm)).size === 1 && c && c.varia >= 20 ? 'se-mueve' : c && Math.abs(c.ms) >= 15 && Math.abs(c.golpe) < 0.35 ? 'corrida' : 'golpes'
  if (dg >= GANA_GOLPES && dc > -0.05) return si('paila', por(paila, suya))
  if (-dg >= GANA_GOLPES && dc < 0.05) return si('suya', por(suya, paila))
  // los mismos golpes (a menos de 40 ms) con el 1 en otro golpe: la que pone el 1 donde pega el bombo
  const pareja = c && Math.abs(c.ms) < 40 && c.varia < 20
  if (pareja && c.uno !== 1 && Math.abs(dg) < 0.05 && Math.abs(dc) >= GANA_COMPAS) return si(dc > 0 ? 'paila' : 'suya', 'compas')
  // las dos van parejas a unas decenas de ms una de la otra (la medida de arriba tolera ±35 ms): la que va justo en el golpe
  if (c && c.varia < 15 && Math.abs(c.ms) >= 15 && Math.abs(c.ms) <= 60 && p.al != null && s.al != null) {
    const ep = Math.abs(p.al - EN_GOLPE_MS), es = Math.abs(s.al - EN_GOLPE_MS)
    if (ep <= FINO_MS && es >= ep + FINO_GANA_MS && dc > -0.05 && dg > -0.05) return si('paila', 'corrida')
    if (es <= FINO_MS && ep >= es + FINO_GANA_MS && dc < 0.05 && dg < 0.05) return si('suya', 'corrida')
  }
  return no('dudoso')
}
