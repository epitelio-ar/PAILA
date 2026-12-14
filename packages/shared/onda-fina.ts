// La onda de cerca (Escuchando, con la grilla encima): del audio en mono a un número por cada centésima de segundo, el pico
// de todo el sonido y el de los graves (bombo y bajo, para ver dónde pega cada golpe). Puro; el audio lo saca ffmpeg en
// apps/paila/electron/ondafina.ts y lo prueba tests/grilla-ver.test.ts.

/** Cuántos valores por segundo (uno cada 10 ms: alcanza para ver si una línea cae justo en el golpe). */
export const ONDA_POR_SEG = 100

/** `medios` y `agudos` (de 150 Hz a 1,5 kHz y de ahí para arriba) vienen en las ondas armadas desde la 1.1.4: sin ellos se dibuja una sola banda. */
export interface OndaFina { porSeg: number; total: Uint8Array; graves: Uint8Array; medios?: Uint8Array; agudos?: Uint8Array }

/**
 * Picos de cada tramo de 1/porSeg segundos, de 0 a 255 (con raíz cuadrada, como la onda de abajo: lo bajo se ve). Los graves
 * pasan antes por dos filtros simples de 150 Hz. Cada banda se lleva a su propio máximo.
 */
export function picosDe(pcm: Int16Array, sr: number, porSeg = ONDA_POR_SEG): OndaFina {
  const paso = sr / porSeg
  const n = Math.max(0, Math.ceil(pcm.length / paso))
  const tot = new Float32Array(n), gra = new Float32Array(n), med = new Float32Array(n), agu = new Float32Array(n)
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sr)
  const a2 = 1 - Math.exp((-2 * Math.PI * Math.min(1500, sr * 0.3)) / sr) // el corte de los agudos (con 4 kHz de muestreo queda en 1,2 kHz)
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i] / 32768
    l1 += a * (x - l1); l2 += a * (l1 - l2)
    h1 += a2 * (x - h1); h2 += a2 * (h1 - h2)
    const b = Math.floor(i / paso)
    const ax = Math.abs(x), ag = Math.abs(l2), am = Math.abs(h2 - l2), aa = Math.abs(x - h2)
    if (ax > tot[b]) tot[b] = ax
    if (ag > gra[b]) gra[b] = ag
    if (am > med[b]) med[b] = am
    if (aa > agu[b]) agu[b] = aa
  }
  const escala = (v: Float32Array) => {
    let max = 0
    for (const x of v) if (x > max) max = x
    const out = new Uint8Array(v.length)
    if (max > 0) for (let i = 0; i < v.length; i++) out[i] = Math.round(Math.sqrt(v[i] / max) * 255)
    return out
  }
  return { porSeg, total: escala(tot), graves: escala(gra), medios: escala(med), agudos: escala(agu) }
}
