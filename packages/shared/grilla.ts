// La grilla para verla (el reproductor y Escuchando): de los tramos guardados (como el TEMPO de rekordbox.xml) a cada golpe
// con su número dentro del compás, y qué líneas se dibujan según el lugar que hay (todas, los 1 de cada compás o cada 4 u 8
// compases, como hace Rekordbox al alejar la onda). Puro, sin React; lo prueba tests/grilla-ver.test.ts.

/** Un tramo de la grilla: desde `start` (segundos) los golpes van cada 60/bpm; `beat` = qué golpe del compás (1–4) cae ahí. */
export interface Tramo { start: number; bpm: number; beat: number }

/** Un golpe: cuándo cae, qué número es en el compás (1–4) y en qué compás está (0 = el del primer 1 del tema; -1 = antes). */
export interface Golpe { t: number; n: number; compas: number }

/** Qué tan marcada va una línea: 0 = un golpe, 1 = el 1 de un compás, 2 = cada 4 compases, 3 = cada 8 (una frase). */
export type Fuerza = 0 | 1 | 2 | 3
export interface Linea { t: number; fuerza: Fuerza; compas: number }

const mod4 = (k: number) => ((k % 4) + 4) % 4

/**
 * Todos los golpes de 0 a `hasta`. El primer tramo se estira hacia atrás hasta el principio (Rekordbox hace lo mismo); cada
 * tramo sigue hasta que empieza el próximo (si el próximo cae casi encima de un golpe, ese golpe es del próximo). El número
 * del golpe lo pone cada tramo: así un tramo nuevo puede correr el 1 del compás (las grillas de Rekordbox lo hacen).
 */
export function golpes(tramos: Tramo[], hasta: number): Golpe[] {
  const ts = tramos.filter((s) => s.bpm > 0 && Number.isFinite(s.start)).sort((a, b) => a.start - b.start)
  if (!ts.length || !(hasta > 0)) return []
  const out: { t: number; n: number }[] = []
  ts.forEach((s, i) => {
    const p = 60 / s.bpm
    const fin = i + 1 < ts.length ? ts[i + 1].start - p * 0.25 : hasta
    const desde = i === 0 ? -Math.floor(s.start / p + 1e-9) : 0
    for (let k = desde; ; k++) {
      const t = s.start + k * p
      if (t >= fin || t > hasta) break
      if (t >= 0) out.push({ t, n: mod4(s.beat - 1 + k) + 1 })
    }
  })
  let compas = -1
  return out.map((g) => { if (g.n === 1) compas++; return { t: g.t, n: g.n, compas } })
}

/** Cuántos compases separan las líneas de cada fuerza. */
const CADA: Record<Fuerza, number> = { 0: 0.25, 1: 1, 2: 4, 3: 8 }
const fuerzaDe = (g: Golpe): Fuerza => (g.n !== 1 || g.compas < 0 ? 0 : g.compas % 8 === 0 ? 3 : g.compas % 4 === 0 ? 2 : 1)

/**
 * Las líneas que entran entre `desde` y `hasta` en `anchoPx` píxeles: las de la fuerza más baja que deja al menos `minPx`
 * entre línea y línea, y todas las más marcadas. En la barra de abajo (un tema entero en 500 px) quedan las de cada 4 u 8
 * compases; en la onda de cerca, todos los golpes.
 */
export function lineas(gs: Golpe[], desde: number, hasta: number, anchoPx: number, minPx = 6): Linea[] {
  if (!gs.length || !(hasta > desde) || !(anchoPx > 0)) return []
  const periodo = gs.length > 1 ? (gs[gs.length - 1].t - gs[0].t) / (gs.length - 1) : 0.5
  const pxGolpe = (periodo / (hasta - desde)) * anchoPx
  // si ni una línea cada 8 compases entra (la onda chiquita de la notebook), no se dibuja ninguna: quedan solo los cues
  const minima = ([0, 1, 2, 3] as Fuerza[]).find((f) => pxGolpe * CADA[f] * 4 >= minPx)
  if (minima == null) return []
  const out: Linea[] = []
  for (const g of gs) {
    if (g.t < desde || g.t > hasta) continue
    const f = fuerzaDe(g)
    if (f >= minima) out.push({ t: g.t, fuerza: f, compas: g.compas })
  }
  return out
}

/** De qué fuerza para arriba se dibuja con ese lugar (para decir en pantalla "una línea cada 4 compases"). */
export function fuerzaMinima(gs: Golpe[], desde: number, hasta: number, anchoPx: number, minPx = 6): Fuerza | null {
  const ls = lineas(gs, desde, hasta, anchoPx, minPx)
  return ls.length ? (Math.min(...ls.map((l) => l.fuerza)) as Fuerza) : null
}

/**
 * Entre qué BPM se mueve una grilla de varios tramos (para mostrar algo honesto en vez de un solo número): del 10 % al 90 %
 * de los compases, así un compás suelto (un redoble, un corte) no estira el rango. null si es de un solo tramo.
 */
export function tempoRange<S extends { bpm: number }>(tramos: S[]): { lo: number; hi: number } | null {
  if (tramos.length < 2) return null
  const xs = tramos.map((s) => s.bpm).sort((a, b) => a - b)
  const at = (q: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(q * (xs.length - 1))))]
  return { lo: Math.round(at(0.1) * 10) / 10, hi: Math.round(at(0.9) * 10) / 10 }
}

/** El BPM de la grilla en un momento (el del tramo que está sonando): en una grilla variable cambia compás por compás. */
export function bpmEn(tramos: Tramo[], t: number): number | null {
  let bpm: number | null = null
  for (const s of tramos) if (s.start <= t + 1e-6 || bpm == null) bpm = s.bpm; else break
  return bpm
}
