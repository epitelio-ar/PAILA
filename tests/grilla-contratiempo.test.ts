// Tests de la grilla a contratiempo (E3, 13/12; docs/pruebas/2026-12-13-grilla-vivo-y-contratiempo.md): si Beat This! marca
// los golpes a medio golpe del bombo (siguió los hi-hats o un bajo que pega en el "y"), la grilla vuelve al bombo. Y lo
// contrario, que es lo que pasa casi siempre (Danza Kuduro, Otto's Chant): el bajo y los hi-hats pegan en el "y" pero lo que
// marcó Beat This! está en el bombo, y la grilla no se toca. Con audio sintético: bombo, bajo y hi-hats donde se quiera.
import { describe, expect, it } from 'vitest'
import { gridBeats, nearestBeat } from '@paila/core/analysis/grid'
import { kickAtOf, offbeatFixBeats, offbeatScore } from '@paila/core/analysis/gridkick'
import { BEATTHIS_LATENCY, envelopes, gridFromBeats } from '@paila/core/analysis/gridscan'

const SR = 22050
const BPM = 125, P = 60 / BPM, DUR = 40, T0 = 0.5

/**
 * Un tema de house: bombo en cada golpe (más fuerte en el 1), hi-hat abierto y bajo en el "y" (a medio golpe), y desde el
 * compás 9 todo más fuerte (lo nuevo entra en el 1). `bajo`: "largo", una nota que cambia en el "y" y suena hasta el
 * siguiente (como en Danza Kuduro); "corto", una nota seca y corta en el "y", que pega casi como un bombo.
 */
function house({ bajo = 'largo', bombo = true }: { bajo?: 'largo' | 'corto' | 'no'; bombo?: boolean } = {}): Float32Array {
  const y = new Float32Array(SR * DUR)
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1
  let ph = 0
  for (let i = 0; T0 + i * P < DUR - 1; i++) {
    const t = T0 + i * P, fuerte = i >= 32 ? 1.6 : 1
    const s = Math.round(t * SR)
    if (bombo) {
      const amp = (i % 4 === 0 ? 1 : 0.8) * fuerte
      // bombo: el golpe del parche (un chasquido que suena en todas las frecuencias) y un seno que cae de 160 a 50 Hz
      let fk = 0
      for (let k = 0; k < 0.2 * SR && s + k < y.length; k++) {
        fk += (2 * Math.PI * (50 + 110 * Math.exp(-k / (0.015 * SR)))) / SR
        y[s + k] += amp * (Math.sin(fk) * Math.exp(-k / (0.06 * SR)) + 0.6 * rnd() * Math.exp(-k / (0.004 * SR)))
      }
    }
    // hi-hat abierto en el "y": ruido sin graves
    const m = Math.round((t + P / 2) * SR)
    let prev = 0
    for (let k = 0; k < 0.08 * SR && m + k < y.length; k++) { const n = rnd(); y[m + k] += 0.35 * fuerte * (n - prev) * Math.exp(-k / (0.02 * SR)); prev = n }
    // el bajo, en el "y"
    const f = i % 2 ? 55 : 65
    if (bajo === 'largo') {
      for (let k = 0; k < P * SR && m + k < y.length; k++) { ph += (2 * Math.PI * f) / SR; y[m + k] += 0.5 * fuerte * Math.sin(ph) }
    } else if (bajo === 'corto') {
      const largo = 0.15 * SR
      for (let k = 0; k < largo && m + k < y.length; k++) {
        const env = Math.min(1, k / (0.002 * SR)) * Math.min(1, (largo - k) / (0.03 * SR))
        y[m + k] += 0.5 * fuerte * env * Math.sin((2 * Math.PI * f * k) / SR)
      }
    }
  }
  return y
}

/** Los golpes "de verdad" (en el bombo) y los primeros de compás, como los marcaría Beat This!. */
const golpes = (corrido = 0) => {
  const beats: number[] = [], downbeats: number[] = []
  for (let i = 0; T0 + i * P < DUR - 1.2; i++) {
    const t = T0 + i * P + corrido
    beats.push(t)
    if (i % 4 === 0) downbeats.push(t)
  }
  return { beats, downbeats }
}

/** Cuánto se apartan las líneas de la grilla de los golpes del bombo (la mediana, en ms) y qué parte de los 1 cae en un 1. */
function contra(segs: Parameters<typeof gridBeats>[0]) {
  const ref = gridFromBeats(golpes().beats, envelopes(new Float32Array(SR * DUR), SR), DUR, golpes().downbeats, 0).grid!
  const ls = gridBeats(segs, 4, DUR - 4)
  const offs = ls.map((x) => Math.abs(nearestBeat(ref.segments, x.time - BEATTHIS_LATENCY)!.offset)).sort((a, b) => a - b)
  const unos = ls.filter((x) => x.beat === 1)
  return { ms: offs[offs.length >> 1] * 1000, unos: unos.filter((x) => nearestBeat(ref.segments, x.time - BEATTHIS_LATENCY)!.beat === 1).length / unos.length }
}

describe('la grilla a contratiempo con Beat This! (E3)', () => {
  // con el bajo en el "y" (como Danza Kuduro) y sin bajo (bombo y hi-hats: lo que más confunde a un detector)
  const env = envelopes(house(), SR)
  const kickAt = kickAtOf(env.kick, env.fps)
  const env0 = envelopes(house({ bajo: 'no' }), SR)
  const kickAt0 = kickAtOf(env0.kick, env0.fps)

  it('el bombo solo: pega en los golpes, no en el "y", aunque el bajo y los hi-hats peguen ahí', () => {
    expect(offbeatScore(golpes().beats, kickAt)!.ratio).toBeLessThan(0.7)
    expect(offbeatScore(golpes().beats, kickAt0)!.ratio).toBeLessThan(0.5)
    const corrido = offbeatScore(golpes(P / 2).beats, kickAt0)!
    expect(corrido.ratio).toBeGreaterThan(2)
    expect(corrido.votes).toBeGreaterThan(0.9)
  })

  it('Beat This! en el bombo (lo que pasó con Danza Kuduro y Otto\'s Chant): la grilla no se toca', () => {
    const { beats, downbeats } = golpes()
    expect(offbeatFixBeats(beats, downbeats, kickAt)).toBeNull()
    const con = gridFromBeats(beats, env, DUR, downbeats, BEATTHIS_LATENCY).grid!
    const sin = gridFromBeats(beats, { ...env, kick: undefined }, DUR, downbeats, BEATTHIS_LATENCY).grid!
    expect(con.segments).toEqual(sin.segments)
  })

  it('Beat This! a medio golpe: la grilla vuelve al bombo y el 1 al 1', () => {
    for (const lado of [1, -1]) {
      // los primeros de compás corridos medio golpe para un lado o para el otro
      const { beats, downbeats } = golpes((lado * P) / 2)
      const g = gridFromBeats(beats, env0, DUR, downbeats, BEATTHIS_LATENCY).grid!
      const c = contra(g.segments)
      expect(c.ms).toBeLessThan(15)
      expect(c.unos).toBeGreaterThan(0.9)
      // sin mirar el bombo (como antes del 13/12) quedaba medio golpe corrida
      const antes = gridFromBeats(beats, { ...env0, kick: undefined }, DUR, downbeats, BEATTHIS_LATENCY).grid!
      expect(contra(antes.segments).ms).toBeGreaterThan(200)
    }
  })

  it('un bajo corto y seco en el "y" no se confunde con el bombo', () => {
    const e2 = envelopes(house({ bajo: 'corto' }), SR)
    const k2 = kickAtOf(e2.kick, e2.fps)
    expect(offbeatFixBeats(golpes().beats, golpes().downbeats, k2)).toBeNull()
    expect(offbeatScore(golpes().beats, k2)!.ratio).toBeLessThan(0.7)
  })

  it('sin bombo (un tema sin batería) o en silencio, no hace nada', () => {
    const e3 = envelopes(house({ bombo: false }), SR)
    const { beats, downbeats } = golpes(P / 2)
    expect(offbeatFixBeats(beats, downbeats, kickAtOf(e3.kick, e3.fps))).toBeNull()
    const mudo = envelopes(new Float32Array(SR * DUR), SR)
    expect(offbeatScore(beats, kickAtOf(mudo.kick, mudo.fps))).toBeNull()
  })

  it('con pocos golpes no decide', () => {
    expect(offbeatScore(golpes(P / 2).beats.slice(0, 12), kickAt)).toBeNull()
  })
})
