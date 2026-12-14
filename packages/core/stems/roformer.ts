// La opción lenta de Separar voz: el BS-RoFormer de anvuew (ft1, GPL-3.0, https://huggingface.co/anvuew/BS-RoFormer), pasado a
// ONNX en fp16 con export-roformer.py de audiojs. Recibe la STFT del tema (2048/512, ventana de Hann) y devuelve la de la voz;
// el instrumental es el tema menos la voz. Se corre como demix() de Music-Source-Separation-Training (num_overlap 2): pedazos
// de 948 cuadros (~11 s) cada la mitad, juntados con fundidos lineales de un décimo, y el tema con un borde reflejado.
// Medido el 13/12 (docs/pruebas/2026-12-13-separadores.md): el que mejor separa la voz de los que se pueden repartir.
import { istftStereo, stftStereo, type Stereo } from '../analysis/stems'

const N_FFT = 2048, HOP = 512, BINS = N_FFT / 2 + 1
/** 512 × 947 muestras: múltiplo del salto, así la iSTFT cubre el pedazo entero. */
export const ROFORMER_N = 484864
const PASO = ROFORMER_N / 2, FUNDIDO = Math.floor(ROFORMER_N / 10), BORDE = ROFORMER_N - PASO

/** El modelo: recibe [1, 4, 1025, T] (L re, L im, R re, R im) y devuelve la voz igual. */
export type RoformerModel = (spec: Float32Array, dims: number[]) => Promise<Float32Array>

const reflect = (n: number, i: number) => { while (i < 0 || i >= n) { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i } return i }
const conBorde = (n: number) => n > 2 * BORDE
/** Cuántas veces corre el modelo para un tema de `n` muestras (para el avance). */
export const roformerChunks = (n: number) => Math.ceil((conBorde(n) ? n + 2 * BORDE : n) / PASO)

/** Separa [L, R] en voz e instrumental (el tema menos la voz). */
export async function roformerSeparate(model: RoformerModel, L: Float32Array, R: Float32Array, o: { onChunk?: (done: number, total: number) => void; cancelled?: () => boolean } = {}): Promise<{ voz: Stereo; instrumental: Stereo }> {
  const n0 = L.length, borde = conBorde(n0) ? BORDE : 0, n = n0 + 2 * borde
  const xL = borde ? Float32Array.from({ length: n }, (_, i) => L[reflect(n0, i - borde)]) : L
  const xR = borde ? Float32Array.from({ length: n }, (_, i) => R[reflect(n0, i - borde)]) : R
  const resL = new Float32Array(n0), resR = new Float32Array(n0), cnt = new Float32Array(n0)
  const total = roformerChunks(n0), pL = new Float32Array(ROFORMER_N), pR = new Float32Array(ROFORMER_N)
  for (let k = 0, i = 0; i < n; i += PASO, k++) {
    if (o.cancelled?.()) throw new Error('cancelado')
    const len = Math.min(ROFORMER_N, n - i)
    pL.fill(0); pR.fill(0); pL.set(xL.subarray(i, i + len)); pR.set(xR.subarray(i, i + len))
    if (len < ROFORMER_N && len > ROFORMER_N / 2) for (let j = len; j < ROFORMER_N; j++) { const r = reflect(len, j); pL[j] = xL[i + r]; pR[j] = xR[i + r] }
    const { data, T } = stftStereo(pL, pR, N_FFT, HOP, BINS)
    const [oL, oR] = istftStereo(await model(data, [1, 4, BINS, T]), BINS, T, N_FFT, HOP)
    const primero = i === 0, ultimo = i + PASO >= n
    for (let j = 0; j < len; j++) {
      let w = 1
      if (!primero && j < FUNDIDO) w = j / (FUNDIDO - 1)
      if (!ultimo && j >= ROFORMER_N - FUNDIDO) w = 1 - (j - (ROFORMER_N - FUNDIDO)) / (FUNDIDO - 1)
      const d = i + j - borde
      if (d < 0 || d >= n0) continue
      resL[d] += oL[j] * w; resR[d] += oR[j] * w; cnt[d] += w
    }
    o.onChunk?.(k + 1, total)
  }
  const voz: Stereo = [new Float32Array(n0), new Float32Array(n0)], instrumental: Stereo = [new Float32Array(n0), new Float32Array(n0)]
  for (let j = 0; j < n0; j++) {
    const c = cnt[j]
    voz[0][j] = c > 0 ? resL[j] / c : 0; voz[1][j] = c > 0 ? resR[j] / c : 0
    instrumental[0][j] = L[j] - voz[0][j]; instrumental[1][j] = R[j] - voz[1][j]
  }
  return { voz, instrumental }
}
