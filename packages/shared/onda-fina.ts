// La onda de cerca (Escuchando, con la grilla encima): del audio en mono a un número por cada centésima de segundo, el pico
// de todo el sonido y el de los graves (bombo y bajo, para ver dónde pega cada golpe). Puro; el audio lo saca ffmpeg en
// apps/paila/electron/ondafina.ts y lo prueba tests/grilla-ver.test.ts.

/** Cuántos valores por segundo (uno cada 10 ms: alcanza para ver si una línea cae justo en el golpe). */
export const ONDA_POR_SEG = 100

export interface OndaFina { porSeg: number; total: Uint8Array; graves: Uint8Array }

/**
 * Picos de cada tramo de 1/porSeg segundos, de 0 a 255 (con raíz cuadrada, como la onda de abajo: lo bajo se ve). Los graves
 * pasan antes por dos filtros simples de 150 Hz. Cada banda se lleva a su propio máximo.
 */
export function picosDe(pcm: Int16Array, sr: number, porSeg = ONDA_POR_SEG): OndaFina {
  const paso = sr / porSeg
  const n = Math.max(0, Math.ceil(pcm.length / paso))
  const tot = new Float32Array(n), gra = new Float32Array(n)
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sr)
  let l1 = 0, l2 = 0
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i] / 32768
    l1 += a * (x - l1); l2 += a * (l1 - l2)
    const b = Math.floor(i / paso)
    const ax = Math.abs(x), ag = Math.abs(l2)
    if (ax > tot[b]) tot[b] = ax
    if (ag > gra[b]) gra[b] = ag
  }
  const escala = (v: Float32Array) => {
    let max = 0
    for (const x of v) if (x > max) max = x
    const out = new Uint8Array(v.length)
    if (max > 0) for (let i = 0; i < v.length; i++) out[i] = Math.round(Math.sqrt(v[i] / max) * 255)
    return out
  }
  return { porSeg, total: escala(tot), graves: escala(gra) }
}
