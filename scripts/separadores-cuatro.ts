// Laboratorio de Separar en 4 (docs/pruebas/2026-12-13-separadores.md): separa un pedazo de un tema en voz, batería, bajo y
// resto con SCNet / SCNet-large / SCNet XL (starrytong, MIT; ONNX de audiojs) como lo corre
// @audio/neural-separate (demix() de Music-Source-Separation-Training: 11 s cada 2,75 s, fundidos lineales de 1,1 s, la
// entrada normalizada). Anota tiempo y memoria; con --suma (acapella,instrumental) o --partes (carpeta con voz, bateria, bajo
// y resto .wav) mide además el SDR de cada parte. No toca la Música: lee copias y escribe WAV en la carpeta de salida.
// (HT-Demucs, que se comparó acá el 13/12, salió de PAILA: sus pesos son solo para investigación.) La app usa core/stems/scnet.ts.
// Uso: node scripts/run-ts.mjs scripts/separadores-cuatro.ts --modelo scnet|scnet-large|scnet-xl (--tema x |
//      --suma a,i | --partes dir) [--desde 60 --segundos 45] [--hilos 4] [--salida dir --nombre 01-demucs] [--log x.jsonl]
import path from 'node:path'
import { STEMS_RATE as SR, fft, fftPlan, sdr, type Stereo } from '@paila/core/analysis/stems'
import { SCNET_PARTES as DEMUCS_PARTES, type ScnetParte as DemucsParte } from '@paila/core/stems/scnet'
import { anotar, arg, cargar, decodificar, escribirWav, medida, reflect, sumar, type Reloj, type Run } from './separadores-comun'

const SCNET: Record<string, string> = { scnet: 'scnet/scnet.int8.onnx', 'scnet-large': 'scnet-large/scnet-large.int8.onnx', 'scnet-xl': 'scnet-xl/scnet-xl.fp16.onnx' }
/** SCNet XL IHF (ZFTurbo) se entrenó sin normalizar la entrada (su config: inference.normalize false). */
const SIN_NORMALIZAR = new Set(['scnet-xl'])
/** SCNet: STFT 4096/1024 sin ventana, normalizada (× 1/√n), 476 cuadros; pedazos de 11 s cada un cuarto. */
const SC = { n: 4096, hop: 1024, L: 485100, T: 476 }
const SC_STEP = Math.floor(SC.L * 0.25)
const NOMBRES: Record<DemucsParte, string> = { voz: 'voz', bateria: 'bateria', bajo: 'bajo', resto: 'resto' }

/** STFT de un canal (centrada, reflejo, sin ventana) → planos re e im [F, T], × scale. */
function stftUno(x: Float32Array, T: number, scale: number, re: Float32Array, im: Float32Array) {
  const { n, hop } = SC, F = n / 2 + 1, pl = fftPlan(n), half = n / 2
  const zr = new Float64Array(n), zi = new Float64Array(n), Zr = new Float64Array(n), Zi = new Float64Array(n)
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < n; i++) { zr[i] = x[reflect(x.length, t * hop - half + i)]; zi[i] = 0 }
    fft(pl, zr, zi, Zr, Zi)
    for (let f = 0; f < F; f++) { re[f * T + t] = Zr[f] * scale; im[f * T + t] = Zi[f] * scale }
  }
}

/** iSTFT de planos re e im [F, T] (sin ventana: se divide por cuántos cuadros caen en cada muestra) → `len` muestras. */
function istftUno(re: Float32Array, im: Float32Array, T: number, scale: number, len: number): Float32Array {
  const { n, hop } = SC, F = n / 2 + 1, pl = fftPlan(n), half = n / 2
  const zr = new Float64Array(n), zi = new Float64Array(n), Zr = new Float64Array(n), Zi = new Float64Array(n)
  const y = new Float64Array((T - 1) * hop + n), env = new Float64Array(y.length)
  for (let t = 0; t < T; t++) {
    // la inversa como conj(FFT(conj(X)))/n, con el espectro completado por simetría
    for (let f = 0; f < F; f++) { zr[f] = re[f * T + t] / scale; zi[f] = -(f === 0 || f === F - 1 ? 0 : im[f * T + t] / scale) }
    for (let f = 1; f < F - 1; f++) { zr[n - f] = zr[f]; zi[n - f] = -zi[f] }
    fft(pl, zr, zi, Zr, Zi)
    for (let i = 0; i < n; i++) { y[t * hop + i] += Zr[i] / n; env[t * hop + i] += 1 }
  }
  const out = new Float32Array(len)
  for (let i = 0; i < len; i++) { const e = env[i + half]; out[i] = e > 1e-8 ? y[i + half] / e : 0 }
  return out
}

/** SCNet como separateComplex() de @audio/neural-separate. Devuelve las 4 partes en el orden del modelo (batería, bajo, resto, voz). */
async function separarScnet(run: Run, mix: Stereo, normalizar = true): Promise<Stereo[]> {
  const N = mix[0].length, { L, T, n } = SC, F = n / 2 + 1, scale = 1 / Math.sqrt(n)
  let mean = 0, sq = 0
  const mono = Float64Array.from({ length: N }, (_, i) => (mix[0][i] + mix[1][i]) / 2)
  for (let i = 0; i < N; i++) mean += mono[i]
  mean /= N
  for (let i = 0; i < N; i++) sq += (mono[i] - mean) ** 2
  let std = Math.sqrt(sq / Math.max(1, N - 1)) + 1e-8
  if (!normalizar) { mean = 0; std = 1 }
  const border = L - SC_STEP, wide = N > 2 * border
  const x = mix.map((c) => wide ? Float32Array.from({ length: N + 2 * border }, (_, i) => (c[reflect(N, i - border)] - mean) / std) : c.map((v) => (v - mean) / std))
  const M = x[0].length, fade = Math.floor(L * 0.1), starts: number[] = []
  for (let s = 0; ; s += SC_STEP) { starts.push(s); if (s + L >= M) break }
  const acc = [0, 1, 2, 3].map(() => [new Float64Array(M), new Float64Array(M)]), wsum = new Float64Array(M)
  const padN = Math.max(L, (T - 1) * SC.hop)
  for (let k = 0; k < starts.length; k++) {
    const start = starts[k], len = Math.min(L, M - start), refl = len > L / 2
    const spec = new Float32Array(4 * F * T)
    for (let c = 0; c < 2; c++) {
      const seg = new Float32Array(padN)
      for (let i = 0; i < L; i++) seg[i] = i < len ? x[c][start + i] : refl ? x[c][start + reflect(len, i)] : 0
      stftUno(seg, T, scale, spec.subarray(2 * c * F * T, (2 * c + 1) * F * T), spec.subarray((2 * c + 1) * F * T, (2 * c + 2) * F * T))
    }
    const z = await run(spec, [1, 4, F, T])
    for (let s = 0; s < 4; s++) for (let c = 0; c < 2; c++) {
      const b = 2 * (s * 2 + c) * F * T
      const y = istftUno(z.subarray(b, b + F * T), z.subarray(b + F * T, b + 2 * F * T), T, scale, L)
      for (let i = 0; i < len; i++) {
        let w = 1
        if (k > 0 && i < fade) w = i / (fade - 1)
        if (k < starts.length - 1 && i >= L - fade) w = Math.min(w, (L - 1 - i) / (fade - 1))
        if (s === 0 && c === 0) wsum[start + i] += w
        acc[s][c][start + i] += y[i] * w
      }
    }
  }
  const o = wide ? border : 0
  return acc.map((st) => st.map((a) => Float32Array.from({ length: N }, (_, i) => wsum[i + o] > 0 ? (a[i + o] / wsum[i + o]) * std : 0))) as Stereo[]
}

async function main() {
  const modelo = arg('modelo', 'scnet')!, hilos = Number(arg('hilos', '4'))
  const desde = Number(arg('desde', '60')), segundos = Number(arg('segundos', '45'))
  const tema = arg('tema'), suma = arg('suma'), partesDir = arg('partes')
  let mix: Stereo, ref: Partial<Record<DemucsParte | 'instrumental', Stereo>> | null = null
  if (suma) {
    const [va, vi] = await Promise.all(suma.split(',').map((f) => decodificar(f, desde, segundos)))
    const n = Math.min(va[0].length, vi[0].length), cut = (s: Stereo): Stereo => [s[0].slice(0, n), s[1].slice(0, n)]
    ref = { voz: cut(va), instrumental: cut(vi) }
    mix = sumar([ref.voz!, ref.instrumental!])
  } else if (partesDir) {
    const p = await Promise.all(DEMUCS_PARTES.map((x) => decodificar(path.join(partesDir, `${NOMBRES[x]}.wav`), 0, 999)))
    ref = Object.fromEntries(DEMUCS_PARTES.map((x, i) => [x, p[i]]))
    ref.instrumental = sumar([ref.bateria!, ref.bajo!, ref.resto!])
    mix = sumar(p)
  } else mix = await decodificar(tema!, desde, segundos)
  const reloj: Reloj = { modelo: 0, veces: 0, primera: 0 }
  const sumarReloj = (r: Reloj) => { if (!reloj.veces) reloj.primera = r.primera; reloj.modelo += r.modelo; reloj.veces += r.veces }
  let carga = 0, out: Record<DemucsParte, Stereo>
  const t0 = Date.now()
  {
    const m = await cargar(SCNET[modelo], 'cpu', hilos)
    carga = m.carga
    const r = await separarScnet(m.run, mix, !SIN_NORMALIZAR.has(modelo))
    out = Object.fromEntries(DEMUCS_PARTES.map((p, i) => [p, r[i]])) as Record<DemucsParte, Stereo>
    sumarReloj(m.reloj)
  }
  const ms = Date.now() - t0
  const porMinuto = (60 * SR) / SC_STEP
  const res = medida(reloj, ms, porMinuto, { modelo, hilos, tema: path.basename(suma ? suma.split(',')[0] : partesDir ?? tema!), segundos: mix[0].length / SR, carga_s: +(carga / 1000).toFixed(1) })
  if (ref) {
    for (const p of DEMUCS_PARTES) if (ref[p]) Object.assign(res, { [`sdr_${p}`]: +sdr(ref[p]!, out[p]).toFixed(2) })
    Object.assign(res, { sdr_instrumental: +sdr(ref.instrumental!, sumar([out.bateria, out.bajo, out.resto])).toFixed(2) })
  }
  const salida = arg('salida'), nombre = arg('nombre', modelo)
  if (salida) for (const p of DEMUCS_PARTES) escribirWav(path.join(salida, `${nombre}-${NOMBRES[p]}.wav`), out[p])
  if (arg('original') && salida) escribirWav(path.join(salida, arg('original')!), mix)
  anotar(res)
}

main().catch((e) => { console.error(e); process.exit(1) })
