// Grilla y frases de un tema entero (Fase F): decodifica todo el tema, saca los golpes (degara de Essentia, o Beat This! si
// está la carpeta de modelos) y arma la grilla (core/analysis/grid.ts), la energía por compás y los cue points sugeridos
// (core/analysis/cues.ts). Corre en un worker: es pesado.
import fs from 'node:fs'
import { motivo } from '../freno'
import { lanzarFfmpeg } from '../sinavance'
import { getFft } from './fft'
import { T } from './errores.textos'
import { free } from './dj'
import { fitGrid, type Grid } from './grid'
import { suggestCues, type CueSuggestion } from './cues'
import { createRequire } from 'node:module'
import { BT_RATE, beatThisWindows, melSpectrogram, predict, readBeats, type BeatModel } from './beatthis'
import { kickAtOf, offbeatFixBeats } from './gridkick'
import { onsets, type Golpes, type Oido } from './gridjuez'
import { afinar } from './gridfino'

const require = createRequire(import.meta.url)
const SR = 44100

/** Todo el tema en mono, como float de 32 bits, con ffmpeg de un hilo y prioridad baja (lo mismo que el análisis). */
export function decodeMono(ffmpeg: string, file: string, rate = SR, from?: number, seconds?: number, mean = false): Promise<Float32Array> {
  // `mean`: promedio exacto de los dos canales (lo que espera Beat This!)
  const mix = mean ? ['-af', 'aformat=channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1'] : ['-ac', '1']
  const args = ['-threads', '1', '-v', 'error', '-nostdin', ...(from != null ? ['-ss', String(from)] : []), ...(seconds != null ? ['-t', String(seconds)] : []),
    '-i', file, '-map', '0:a:0', '-vn', ...mix, '-ar', String(rate), '-f', 'f32le', 'pipe:1']
  return new Promise((resolve, reject) => {
    const p = lanzarFfmpeg(ffmpeg, args, reject)
    const chunks: Buffer[] = []
    let err = ''
    p.stdout.on('data', (c: Buffer) => chunks.push(c))
    p.stderr.setEncoding('utf8').on('data', (d: string) => { err += d; if (err.length > 20_000) err = err.slice(-10_000) })
    p.on('error', reject)
    p.on('close', () => {
      // una sola copia: los pedazos van derecho al resultado (un mix de 77 minutos son 400 MB; antes se copiaba tres veces)
      const bytes = chunks.reduce((s, c) => s + c.length, 0)
      if (bytes < rate * 4 * 5) return reject(new Error(motivo(err, T.noSeLeyo)))
      const out = new Float32Array(Math.floor(bytes / 4))
      const view = new Uint8Array(out.buffer)
      let at = 0
      for (const c of chunks) { const n = Math.min(c.length, view.length - at); view.set(c.subarray(0, n), at); at += n }
      chunks.length = 0
      resolve(out)
    })
  })
}

interface EssentiaBeats {
  arrayToVector(a: Float32Array): unknown
  vectorToArray(v: unknown): Float32Array
  RhythmExtractor2013(v: unknown, maxTempo: number, method: string, minTempo: number): { bpm: number; ticks: unknown }
}
let ess: EssentiaBeats | null = null
const essentia = (): EssentiaBeats => {
  if (!ess) { const lib = require('essentia.js'); ess = new lib.Essentia(lib.EssentiaWASM) as EssentiaBeats }
  return ess
}

/**
 * degara marca cada golpe un poco después de donde lo pone Rekordbox (el ataque): medido contra la grilla de Rekordbox de
 * real en temas sin pérdida (docs/archivo/pruebas/2026-10-21-rekordbox-pro.md).
 */
export const DEGARA_LATENCY = 0.005

/** Los golpes de todo el tema con degara (el mismo método que el BPM de todos los días). */
export function degaraBeats(mono: Float32Array): number[] {
  const e = essentia()
  const v = e.arrayToVector(mono)
  try {
    const r = e.RhythmExtractor2013(v, 208, 'degara', 40)
    const ticks = Array.from(e.vectorToArray(r.ticks))
    free(r)
    return ticks
  } finally { free(v) }
}

/**
 * Cuánto bombo entra en cada momento (flujo espectral hasta ~150 Hz, 100 cuadros por segundo), la energía de cada cuadro y
 * el bombo solo (`kick`: la parte percusiva de los graves, ver `kickEnvelope`). Con el bombo se ve si la grilla quedó en
 * el contratiempo; con la energía, el 1 del compás, la curva por compás y los cues.
 */
export function envelopes(mono: Float32Array, sr = SR): { bass: Float32Array; energy: Float32Array; kick: Float32Array; fps: number } {
  const n = sr >= 44100 ? 2048 : 1024, hop = Math.round(sr / 100) // ~21,5 Hz por banda a 44,1 y a 22,05 kHz
  const frames = Math.max(0, Math.floor((mono.length - n) / hop) + 1)
  const fft = getFft(n)
  const bass = new Float32Array(frames), energy = new Float32Array(frames)
  const low = new Float32Array(frames * KICK_BINS)
  const re = new Float64Array(n), im = new Float64Array(n)
  const bins = 8
  let prev = new Float64Array(bins), cur = new Float64Array(bins)
  for (let f = 0; f < frames; f++) {
    let e = 0
    for (let i = 0; i < n; i++) { const x = mono[f * hop + i]; re[i] = x * fft.win[i]; im[i] = 0; e += x * x }
    fft.run(re, im)
    for (let k = 0; k < KICK_BINS; k++) low[f * KICK_BINS + k] = Math.hypot(re[k], im[k])
    for (let k = 1; k < bins; k++) {
      cur[k] = Math.log1p(100 * low[f * KICK_BINS + k])
      const d = cur[k] - prev[k]
      if (d > 0) bass[f] += d
    }
    energy[f] = e / n
    const t = prev; prev = cur; cur = t
  }
  return { bass, energy, kick: kickEnvelope(low, frames), fps: sr / hop }
}

/** Cuántas bandas graves (de ~21,5 Hz) se miran para el bombo: hasta ~500 Hz. */
const KICK_BINS = 24

/**
 * El bombo solo, cuadro por cuadro: de los graves (~40 a ~200 Hz), la parte percusiva, separada de lo que suena parejo (el
 * bajo, un colchón) con medianas (HPSS, Fitzgerald 2010). Un golpe de bombo llena de golpe muchas bandas graves en un cuadro
 * (mediana a lo largo de la frecuencia); una nota del bajo es una banda sola que dura (mediana a lo largo del tiempo). Así un
 * bajo que pega en el contratiempo (el house, el reggaetón) no se confunde con el bombo, cosa que sí pasa con `bass`.
 * `low`: magnitudes de las primeras KICK_BINS bandas de cada cuadro, una fila por cuadro.
 */
export function kickEnvelope(low: Float32Array, frames: number): Float32Array {
  const K = KICK_BINS, kick = new Float32Array(frames), bufP = new Float32Array(13), bufH = new Float32Array(17)
  const med = (b: Float32Array) => { b.sort(); return b[b.length >> 1] }
  for (let f = 0; f < frames; f++) {
    let s = 0
    for (let k = 2; k <= 9; k++) {
      for (let j = 0; j < 13; j++) bufP[j] = low[f * K + Math.min(K - 1, Math.max(1, k - 6 + j))]
      for (let j = 0; j < 17; j++) bufH[j] = low[Math.min(frames - 1, Math.max(0, f - 8 + j)) * K + k]
      const P = med(bufP), H = med(bufH)
      s += (P * P / (P * P + H * H + 1e-12)) * low[f * K + k]
    }
    kick[f] = s
  }
  return kick
}

/** Lo que se mide del audio para la grilla (`envelopes`); `kick` puede faltar (sin él no se mira el contratiempo de Beat This!). */
export type Envelopes = { bass: Float32Array; energy: Float32Array; kick?: Float32Array; fps: number }

export interface GridAnalysis {
  grid: Grid | null
  /** Energía de cada compás (0–1, relativa al compás más fuerte del tema): la curva de energía y los cues. */
  barEnergy: number[]
  cues: CueSuggestion[]
  method: 'degara' | 'beatthis'
  /** Cuánto tardó (ms). */
  ms: number
  /** En qué se fue el tiempo (ms): leer el audio, el modelo (Beat This!) y el resto. */
  stages?: { decode: number; model: number; rest: number }
  /** Cuántos pedazos de 29,5 s escuchó Beat This! (3, o el tema entero si el tempo no es parejo o el 1 se corre). */
  windows?: number
  /** Lo que oye el juez (core/analysis/gridjuez.ts), si se pidió: para comparar con la grilla de Rekordbox. No se guarda. */
  oido?: Oido
}

/** `judge`: el tema ya tiene grilla de Rekordbox o Serato; se devuelve lo que el juez necesita para elegir entre las dos. */
export interface GridJob { ffmpeg: string; file: string; judge?: boolean }

/**
 * Lo que hace la grilla con los golpes ya detectados: ajusta la grilla (con los primeros de compás si los hay, si no con
 * los acentos), mide la energía de cada compás y sugiere los cues. Separado para usarlo con degara y con Beat This!.
 */
export function gridFromBeats(beats: number[], env: Envelopes, duration: number, downbeats?: number[], latency = 0, sparse = false): { grid: Grid | null; barEnergy: number[]; cues: CueSuggestion[] } {
  const { energy, bass, kick, fps } = env
  // energía de los 0,4 s que siguen a un golpe
  const beatEnergy = (t: number) => {
    const a = Math.max(0, Math.round(t * fps)), b = Math.min(energy.length, a + Math.round(0.4 * fps))
    let s = 0
    for (let i = a; i < b; i++) s += energy[i]
    return Math.sqrt(s / Math.max(1, b - a))
  }
  // Beat This! siguió el contratiempo (los hi-hats, un bajo que pega en el "y"): el bombo pega a medio golpe de lo que marcó.
  // Los golpes van al medio (core/analysis/gridkick.ts, E3 del 13/12). Con degara lo mira fitGrid, con los graves (`bassAt`).
  if (kick && downbeats) {
    const fix = offbeatFixBeats(beats, downbeats, kickAtOf(kick, fps), beatEnergy)
    if (fix) { beats = fix.beats; downbeats = fix.downbeats }
  }
  // bombo en ±20 ms de un momento
  const bassAt = (t: number) => {
    const c = Math.round(t * fps)
    let m = 0
    for (let i = Math.max(0, c - 2); i <= Math.min(bass.length - 1, c + 2); i++) m = Math.max(m, bass[i])
    return m
  }
  const grid = fitGrid(beats, { downbeats, beatEnergy, latency, bassAt, sparse })
  if (!grid) return { grid: null, barEnergy: [], cues: [] }
  // energía de cada compás según la grilla
  const s0 = grid.segments[0]
  const barLen = 240 / grid.bpm
  const firstBar = s0.start + ((5 - s0.beat) % 4) * (60 / s0.bpm)
  const bars: number[] = []
  for (let t = firstBar; t + barLen <= duration + 0.01 && bars.length < 2000; t += barLen) {
    const a = Math.floor(t * fps), b = Math.min(energy.length, Math.floor((t + barLen) * fps))
    let s = 0
    for (let i = a; i < b; i++) s += energy[i]
    bars.push(b > a ? Math.sqrt(s / (b - a)) : 0)
  }
  const top = Math.max(1e-9, ...bars)
  const barEnergy = bars.map((x) => Math.round((x / top) * 1000) / 1000)
  return { grid, barEnergy, cues: suggestCues(barEnergy, firstBar, barLen) }
}

/** Beat This! marca los golpes un poco después que Rekordbox (medido igual que degara). */
export const BEATTHIS_LATENCY = 0.004

/** Lo que oye Beat This! en unos pedazos del tema (`[desde, cuánto]`, en segundos). */
export type Listen = (ws: [number, number][]) => Promise<{ beats: number[]; downbeats: number[] }>

/** El tema entero, en pedazos de 29,5 s. */
export function wholeWindows(dur: number): [number, number][] {
  const all: [number, number][] = []
  for (let s = 0; s < dur - 1; s += 29.5) all.push([s, Math.min(29.5, dur - s)])
  return all
}

/**
 * Qué grilla lleva un tema con Beat This!: primero se escuchan unos pedazos (`ws`); si ahí el tempo es parejo, grilla
 * recta. Si no y se puede escuchar el tema entero (`whole`: con la placa de video), se escucha todo y la grilla va
 * compás por compás donde el tempo se mueve; con el procesador tardaría minutos, así que queda sin grilla.
 */
export async function beatThisGrid(dur: number, env: Envelopes, ws: [number, number][], listen: Listen, whole: boolean) {
  const got = await listen(ws)
  const r = gridFromBeats(got.beats, env, dur, got.downbeats, BEATTHIS_LATENCY, true)
  if (r.grid || !whole) return r
  const all = wholeWindows(dur)
  if (all.length <= ws.length) return r
  const every = await listen(all)
  return gridFromBeats(every.beats, env, dur, every.downbeats, BEATTHIS_LATENCY)
}

/**
 * Grilla de un tema con Beat This! (`model`): el tema entero a 22050 Hz una sola vez; el modelo escucha `windows` pedazos
 * de 29,5 s (2 con el procesador, 3 con la placa de video: core/analysis/beatrun.ts).
 */
export async function analyzeGridBeatThis(job: GridJob, model: BeatModel, fb: Float32Array, windows: number): Promise<GridAnalysis> {
  const t0 = Date.now()
  const y = await decodeMono(job.ffmpeg, job.file, BT_RATE, undefined, undefined, true)
  const decode = Date.now() - t0
  let modelMs = 0, heard = 0
  const dur = y.length / BT_RATE
  const listen = async (ws: [number, number][]) => {
    heard += ws.length
    const beats: number[] = [], downbeats: number[] = []
    for (const [from, len] of ws) {
      const part = y.subarray(Math.floor(from * BT_RATE), Math.floor((from + len) * BT_RATE))
      const spect = melSpectrogram(part, fb)
      const tm = Date.now()
      const r = await predict(spect, model)
      modelMs += Date.now() - tm
      const got = readBeats(r.beat, r.downbeat)
      beats.push(...got.beats.map((t) => t + from)); downbeats.push(...got.downbeats.map((t) => t + from))
    }
    return { beats, downbeats }
  }
  const env = envelopes(y, BT_RATE)
  const ws = beatThisWindows(dur, windows)
  const r0 = await beatThisGrid(dur, env, ws, listen, windows >= 3)
  // el golpe fino: Beat This! marca en cuadros de 20 ms y a veces toda la grilla queda unos ms corrida (gridfino.ts)
  let ons: Golpes | null = null
  const golpes = () => (ons ??= onsets(y, BT_RATE))
  const f = r0.grid ? afinar(y, BT_RATE, r0.grid, golpes) : null
  const r = f?.ms ? { ...r0, grid: f.grid, cues: r0.cues.map((c) => ({ ...c, time: Math.round((c.time + f.ms / 1000) * 1000) / 1000 })) } : r0
  const pieces = heard
  // para desarrollo: PAILA_GRID_BEATS=<carpeta> guarda los golpes de los pedazos y los del tema entero (scripts/grilla-vivo.ts --golpes)
  const dump = process.env.PAILA_GRID_BEATS
  if (dump) {
    const sparse = await listen(ws)
    const whole = await listen(wholeWindows(dur))
    const name = job.file.replace(/[\\/:*?"<>|]/g, '_').slice(-120)
    fs.mkdirSync(dump, { recursive: true })
    fs.writeFileSync(`${dump}/${name}.json`, JSON.stringify({ file: job.file, dur, windows: ws, sparse, whole }))
  }
  const oido = job.judge && env.kick ? { golpes: golpes(), kick: env.kick, fps: env.fps, dur } : undefined
  const ms = Date.now() - t0
  return { ...r, method: 'beatthis', ms, stages: { decode, model: modelMs, rest: ms - decode - modelMs }, windows: pieces, oido }
}

/** Grilla con degara: el tema entero, unos segundos por tema. */
export async function analyzeGrid(job: GridJob): Promise<GridAnalysis> {
  const t0 = Date.now()
  const mono = await decodeMono(job.ffmpeg, job.file)
  const beats = degaraBeats(mono)
  const env = envelopes(mono)
  const r = gridFromBeats(beats, env, mono.length / SR, undefined, DEGARA_LATENCY)
  const oido = job.judge ? { golpes: onsets(mono, SR), kick: env.kick, fps: env.fps, dur: mono.length / SR } : undefined
  return { ...r, method: 'degara', ms: Date.now() - t0, oido }
}
