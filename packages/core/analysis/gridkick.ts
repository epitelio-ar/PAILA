// El contratiempo (E3, 13/12): si el detector de golpes (Beat This! o degara) siguió lo que pasa entre golpe y golpe (los
// hi-hats, un bajo que pega en el "y") en vez del golpe, toda la grilla queda medio golpe corrida. Se mira el bombo solo
// (core/analysis/gridscan.ts, `kickEnvelope`): si pega claro a medio golpe de lo que marcó el detector y no ahí, los golpes
// van al medio. Puro, sin audio. Medido en docs/pruebas/2026-12-13-grilla-vivo-y-contratiempo.md.

/** Cuánto bombo entra cerca de un momento (segundos). */
export type KickAt = (time: number) => number

/**
 * Cuánto bombo entra alrededor de un momento: el mayor salto del bombo de −60 a +20 ms (el salto aparece un poco antes que
 * el golpe: cada cuadro mira 46 ms hacia adelante). `kick`: el bombo solo, cuadro por cuadro (`kickEnvelope`).
 */
export function kickAtOf(kick: Float32Array, fps: number): KickAt {
  const jump = (c: number) => (c < 1 || c >= kick.length ? 0 : Math.max(0, Math.log1p(100 * kick[c]) - Math.log1p(100 * kick[c - 1])))
  return (t) => {
    const c = Math.round(t * fps)
    let m = 0
    for (let i = c - 6; i <= c + 2; i++) m = Math.max(m, jump(i))
    return m
  }
}

/**
 * Desde cuánto se da por hecho que el detector siguió el contratiempo: el bombo a medio golpe tiene que sumar al menos 1,6
 * veces lo que suma en los golpes marcados, y ganar en 6 de cada 10 golpes. En el banco del 13/12 (electrónica, rock, en vivo:
 * docs/pruebas/2026-12-13-grilla-vivo-y-contratiempo.md) lo que marcó Beat This! da como mucho 1,37; corrido a propósito medio
 * golpe, pasa de 1,6 en un tercio de los temas (en lo electrónico, en 7 de cada 10). Más bajo, se corrían temas buenos.
 */
export const OFFBEAT_RATIO = 1.6
export const OFFBEAT_VOTES = 0.6

/** Pares de golpes seguidos a un golpe de distancia (no a través de un hueco entre los pedazos que se escucharon). */
function pairs(beats: number[]): { ps: [number, number][]; p: number } {
  const gaps = beats.slice(1).map((x, i) => x - beats[i]).filter((g) => g > 0.2 && g < 2).sort((a, b) => a - b)
  if (gaps.length < 8) return { ps: [], p: 0 }
  const p = gaps[gaps.length >> 1]
  const ps: [number, number][] = []
  for (let i = 0; i + 1 < beats.length; i++) { const g = beats[i + 1] - beats[i]; if (g > 0.7 * p && g < 1.3 * p) ps.push([beats[i], beats[i + 1]]) }
  return { ps, p }
}

/**
 * Qué tan corrido está el detector: el bombo a medio golpe contra el bombo en los golpes que marcó (`ratio`) y en qué parte
 * de los golpes gana el medio (`votes`). null si hay pocos golpes o no hay bombo (un tema sin batería, el silencio de los tests).
 */
export function offbeatScore(beats: number[], kickAt: KickAt): { ratio: number; votes: number } | null {
  const { ps } = pairs(beats)
  if (ps.length < 16) return null
  let on = 0, off = 0, votes = 0
  for (const [x, y] of ps) {
    const a = kickAt(x), b = kickAt((x + y) / 2)
    on += a; off += b
    if (b > a) votes++
  }
  if (on + off <= 1e-6) return null
  return { ratio: off / Math.max(1e-9, on), votes: votes / ps.length }
}

/**
 * Si el detector siguió el contratiempo, los golpes y los primeros de compás corridos medio golpe; si no, null. Cada golpe va
 * al medio entre el marcado y el siguiente (si están a un golpe de distancia). Cada primero de compás va al golpe nuevo de
 * antes o al de después, el mismo lado para todos: donde las partes entran con más fuerza (`energyAt`: la energía de lo que
 * sigue a un momento; lo nuevo entra en el 1) y, si eso no lo decide claro, donde más bombo pega (en el rock y en lo
 * electrónico el 1 lleva bombo; el golpe vecino es el 2 o el 4, con el redoblante). Con temas corridos a propósito, el 1 queda
 * donde lo pone Beat This! en el 76 % (solo con el bombo, 68 %).
 */
export function offbeatFixBeats(beats: number[], downbeats: number[], kickAt: KickAt, energyAt?: (time: number) => number): { beats: number[]; downbeats: number[]; ratio: number } | null {
  const s = offbeatScore(beats, kickAt)
  if (!s || s.ratio < OFFBEAT_RATIO || s.votes < OFFBEAT_VOTES) return null
  const { ps, p } = pairs(beats)
  const moved = ps.map(([x, y]) => (x + y) / 2)
  // cada primero de compás, al golpe nuevo de antes o al de después (el mismo lado para todos), a menos de un golpe
  const nearest = (t: number, sd: 1 | -1) => {
    let best: number | null = null
    for (const m of moved) if (sd * (m - t) > 0 && Math.abs(m - t) < 0.75 * p && (best == null || Math.abs(m - t) < Math.abs(best - t))) best = m
    return best
  }
  const side = (sd: 1 | -1) => downbeats.map((d) => nearest(d, sd)).filter((x): x is number => x != null)
  const after = side(1), before = side(-1)
  const sum = (xs: number[]) => xs.reduce((acc, t) => acc + kickAt(t), 0)
  // (sin contar el principio y el final: ahí todo "entra" o "sale" del silencio)
  const first = beats[0], last = beats[beats.length - 1]
  const jumps = (xs: number[]) => xs.reduce((acc, t) => {
    if (!energyAt || t - 4 * p < first || t + 4 * p > last) return acc
    let a = 0, b = 0
    for (let i = 0; i < 4; i++) { a += energyAt(t + i * p); b += energyAt(t - (i + 1) * p) }
    const j = Math.max(0, a - b) / Math.max(1e-9, a + b)
    return acc + j * j
  }, 0)
  const ka = sum(after), kb = sum(before), ja = jumps(after), jb = jumps(before)
  const pickAfter = Math.abs(ja - jb) > 0.2 * Math.max(ja, jb) ? ja > jb : ka >= kb
  const db = pickAfter ? after : before
  return { beats: moved, downbeats: [...new Set(db)], ratio: s.ratio }
}
