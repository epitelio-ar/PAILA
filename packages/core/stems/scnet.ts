// SCNet y SCNet-large (starrytong, MIT; los ONNX int8 son de audiojs/scnet y audiojs/scnet-large, MIT): separan en 4 partes
// (batería, bajo, resto y voz). Separar voz usa la voz y arma el instrumental con las otras tres; Separar en 4 usa las cuatro.
// Se corre como demix() de Music-Source-Separation-Training (lo mismo que @audio/neural-separate): la entrada normalizada
// (media y desvío del tema), pedazos de 11 s cada un cuarto (2,75 s) que se juntan con fundidos lineales de 1,1 s, y el tema
// con un borde reflejado para que el principio y el final no queden con menos pedazos. El modelo recibe la STFT (4096/1024,
// sin ventana, × 1/√n) de cada canal y devuelve la de cada parte. Medido el 13/12 (docs/pruebas/2026-12-13-separadores.md).
import { fft, fftPlan, type Stereo } from '../analysis/stems'

/** STFT 4096/1024; 476 cuadros = 11 s (485.100 muestras) por pedazo. */
const N_FFT = 4096, HOP = 1024, LARGO = 485100, CUADROS = 476, BINS = N_FFT / 2 + 1
const PASO = Math.floor(LARGO * 0.25), FUNDIDO = Math.floor(LARGO * 0.1), BORDE = LARGO - PASO
/** Las partes, en el orden en que salen del modelo. */
export const SCNET_PARTES = ['bateria', 'bajo', 'resto', 'voz'] as const
export type ScnetParte = typeof SCNET_PARTES[number]
/** El modelo: recibe [1, 4, 2049, 476] (L re, L im, R re, R im) y devuelve [1, 4 partes × 4, 2049, 476]. */
export type ScnetModel = (spec: Float32Array, dims: number[]) => Promise<Float32Array>

const reflect = (n: number, i: number) => { while (i < 0 || i >= n) { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i } return i }
const conBorde = (n: number) => n > 2 * BORDE

/** Dónde empieza cada pedazo, sobre el tema con su borde. */
function inicios(n: number): number[] {
  const m = conBorde(n) ? n + 2 * BORDE : n, out: number[] = []
  for (let s = 0; ; s += PASO) { out.push(s); if (s + LARGO >= m) break }
  return out
}
/** Cuántas veces corre el modelo para un tema de `n` muestras (para el avance). */
export const scnetChunks = (n: number) => inicios(n).length

const plan = fftPlan(N_FFT)
const ESCALA = 1 / Math.sqrt(N_FFT)

/** STFT de un canal (centrada, con reflejo, sin ventana) → planos re e im [F, T]. */
function stft(x: Float32Array, re: Float32Array, im: Float32Array) {
  const zr = new Float64Array(N_FFT), zi = new Float64Array(N_FFT), Zr = new Float64Array(N_FFT), Zi = new Float64Array(N_FFT), half = N_FFT / 2
  for (let t = 0; t < CUADROS; t++) {
    for (let i = 0; i < N_FFT; i++) { zr[i] = x[reflect(x.length, t * HOP - half + i)]; zi[i] = 0 }
    fft(plan, zr, zi, Zr, Zi)
    for (let f = 0; f < BINS; f++) { re[f * CUADROS + t] = Zr[f] * ESCALA; im[f * CUADROS + t] = Zi[f] * ESCALA }
  }
}

/** iSTFT de planos re e im [F, T] (sin ventana: se divide por cuántos cuadros caen en cada muestra) → LARGO muestras. */
function istft(re: Float32Array, im: Float32Array): Float32Array {
  const zr = new Float64Array(N_FFT), zi = new Float64Array(N_FFT), Zr = new Float64Array(N_FFT), Zi = new Float64Array(N_FFT), half = N_FFT / 2
  const y = new Float64Array((CUADROS - 1) * HOP + N_FFT), env = new Float64Array(y.length)
  for (let t = 0; t < CUADROS; t++) {
    // la inversa como conj(FFT(conj(X)))/n, con el espectro completado por simetría
    for (let f = 0; f < BINS; f++) { zr[f] = re[f * CUADROS + t] / ESCALA; zi[f] = -(f === 0 || f === BINS - 1 ? 0 : im[f * CUADROS + t] / ESCALA) }
    for (let f = 1; f < BINS - 1; f++) { zr[N_FFT - f] = zr[f]; zi[N_FFT - f] = -zi[f] }
    fft(plan, zr, zi, Zr, Zi)
    for (let i = 0; i < N_FFT; i++) { y[t * HOP + i] += Zr[i] / N_FFT; env[t * HOP + i] += 1 }
  }
  const out = new Float32Array(LARGO)
  for (let i = 0; i < LARGO; i++) { const e = env[i + half]; out[i] = e > 1e-8 ? y[i + half] / e : 0 }
  return out
}

/** Separa [L, R] (44,1 kHz) en las 4 partes. `onChunk(hechos, total)` después de cada pedazo; `cancelled` corta entre pedazos. */
export async function scnetSeparate(model: ScnetModel, L: Float32Array, R: Float32Array, o: { onChunk?: (done: number, total: number) => void; cancelled?: () => boolean } = {}): Promise<Record<ScnetParte, Stereo>> {
  const n = L.length
  // la media y el desvío del tema (mono), como normalize() del original
  let media = 0, sq = 0
  for (let i = 0; i < n; i++) media += (L[i] + R[i]) / 2
  media /= n
  for (let i = 0; i < n; i++) sq += ((L[i] + R[i]) / 2 - media) ** 2
  const desvio = Math.sqrt(sq / Math.max(1, n - 1)) + 1e-8
  const borde = conBorde(n) ? BORDE : 0, m = n + 2 * borde
  const x = [L, R].map((c) => Float32Array.from({ length: m }, (_, i) => (c[reflect(n, i - borde)] - media) / desvio))
  const starts = inicios(n), total = starts.length
  // lo que se acumula de cada parte, ya en el largo del tema (lo del borde no hace falta)
  const acc = SCNET_PARTES.map(() => [new Float32Array(n), new Float32Array(n)] as Stereo), peso = new Float32Array(n)
  const seg = new Float32Array(Math.max(LARGO, (CUADROS - 1) * HOP)), plano = BINS * CUADROS
  for (let k = 0; k < total; k++) {
    if (o.cancelled?.()) throw new Error('cancelado')
    const start = starts[k], len = Math.min(LARGO, m - start), refl = len > LARGO / 2
    const spec = new Float32Array(4 * plano)
    for (let c = 0; c < 2; c++) {
      seg.fill(0)
      for (let i = 0; i < LARGO; i++) seg[i] = i < len ? x[c][start + i] : refl ? x[c][start + reflect(len, i)] : 0
      stft(seg, spec.subarray(2 * c * plano, (2 * c + 1) * plano), spec.subarray((2 * c + 1) * plano, (2 * c + 2) * plano))
    }
    const z = await model(spec, [1, 4, BINS, CUADROS])
    // el fundido de este pedazo: sube al principio y baja al final, salvo contra el principio o el final del tema
    const w = new Float32Array(len)
    for (let i = 0; i < len; i++) {
      let v = 1
      if (k > 0 && i < FUNDIDO) v = i / (FUNDIDO - 1)
      if (k < total - 1 && i >= LARGO - FUNDIDO) v = Math.min(v, (LARGO - 1 - i) / (FUNDIDO - 1))
      w[i] = v
    }
    for (let i = 0; i < len; i++) { const j = start + i - borde; if (j >= 0 && j < n) peso[j] += w[i] }
    for (let s = 0; s < 4; s++) for (let c = 0; c < 2; c++) {
      const b = 2 * (s * 2 + c) * plano
      const y = istft(z.subarray(b, b + plano), z.subarray(b + plano, b + 2 * plano)), a = acc[s][c]
      for (let i = 0; i < len; i++) { const j = start + i - borde; if (j >= 0 && j < n) a[j] += y[i] * w[i] }
    }
    o.onChunk?.(k + 1, total)
  }
  for (const st of acc) for (const a of st) for (let i = 0; i < n; i++) a[i] = peso[i] > 0 ? (a[i] / peso[i]) * desvio : 0
  // la media que se sacó al normalizar vuelve repartida en partes iguales (es continua: no es de ninguna parte)
  if (media) for (const st of acc) for (const a of st) for (let i = 0; i < n; i++) a[i] += media / 4
  return Object.fromEntries(SCNET_PARTES.map((p, i) => [p, acc[i]])) as Record<ScnetParte, Stereo>
}
