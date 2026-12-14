// Laboratorio de separadores de voz (docs/pruebas/2026-12-13-separadores.md): separa un pedazo de un tema con el modelo de
// hoy (MDX-Net Inst_HQ_3, el mismo código de la app) o con un candidato (Mel-Band RoFormer "Kim", Duality, Duality chico o el BS-RoFormer de anvuew),
// con onnxruntime-node en el procesador o en la placa de video (DirectML), y anota cuánto tardó y cuánta memoria usó. Con
// --suma, la mezcla es acapella + instrumental oficiales y además mide el SDR de cada parte. No toca la Música: lee copias y
// escribe WAV en la carpeta de salida. Los modelos y onnxruntime-node, en --base (se bajan aparte).
// Uso: node scripts/run-ts.mjs scripts/separadores-prueba.ts --modelo actual|kim|bs-anvuew|duality|duality-chico|duality-kara2 --tema x.flac
//      [--suma acapella,instrumental] [--desde 60 --segundos 45] [--ep cpu|dml] [--hilos 4] [--salida dir --nombre 01-actual]
//      [--archivo otro.onnx (en lugar del de --modelo, p. ej. uno cuantizado)] [--paso 8 (Duality: segundos entre ventanas)]
import path from 'node:path'
import { INST_HQ3, STEMS_RATE as SR, istftStereo, mdxSeparate, sdr, stftStereo, type MdxModel, type Stereo } from '@paila/core/analysis/stems'
import { anotar, arg, cargar, decodificar, escribirWav, medida, reflect, restar, type Run } from './separadores-comun'

const MODELOS: Record<string, string> = {
  actual: 'inst_hq3/UVR-MDX-NET-Inst_HQ_3.onnx',
  kim: 'kim/mel-roformer.fp16.onnx',
  duality: 'duality/duality_core_t1100.onnx',
  'duality-chico': 'duality-student/duality_student_core_t1100.onnx',
  'duality-kara2': 'duality-kara2/duality_kara2_student_core_t1100.onnx',
  'bs-anvuew': 'bs-anvuew/bs-anvuew.fp16.onnx',
}

/** Kim (audiojs): STFT 2048/441, pedazos de 8 s cada 4 s; entra [1, 4, 1025, 801] y sale la voz igual. */
const RFS = {
  kim: { nfft: 2048, hop: 441, chunk: 352800, overlap: 2 },
  /** BS-RoFormer de anvuew (exportado con export-roformer.py de audiojs): STFT 2048/512, 948 cuadros (512 × 947 muestras, ~11 s:
   * el pedazo tiene que ser múltiplo del salto para que la iSTFT lo cubra entero) cada la mitad. */
  'bs-anvuew': { nfft: 2048, hop: 512, chunk: 484864, overlap: 2 },
}
type RfConfig = (typeof RFS)['kim']
/** Duality (musetric): STFT 2048/441, 1100 cuadros (~11 s) cada 8 s; entra [1, 2050, 1100, 2] y salen máscaras igual. */
const DU = { nfft: 2048, hop: 441, frames: 1100, step: Math.round(Number(arg('paso', '8')) * 44100) }
const DU_CHUNK = DU.hop * (DU.frames - 1)

/** Mel-Band RoFormer Kim como demix() de Music-Source-Separation-Training (num_overlap 2, fundido lineal de C/10): la voz. */
async function separarKim(run: Run, L: Float32Array, R: Float32Array, RF: RfConfig = RFS.kim): Promise<Stereo> {
  const C = RF.chunk, step = C / RF.overlap, fade = Math.floor(C / 10), border = C - step, n0 = L.length, conBorde = n0 > 2 * border
  let xL = L, xR = R
  if (conBorde) { xL = new Float32Array(n0 + 2 * border); xR = new Float32Array(n0 + 2 * border); for (let i = 0; i < xL.length; i++) { const j = reflect(n0, i - border); xL[i] = L[j]; xR[i] = R[j] } }
  const n = xL.length, resL = new Float64Array(n), resR = new Float64Array(n), cnt = new Float64Array(n), win = new Float64Array(C).fill(1)
  for (let i = 0; i < fade; i++) { win[i] = i / (fade - 1); win[C - fade + i] = 1 - i / (fade - 1) }
  for (let i = 0; i < n; i += step) {
    const len = Math.min(C, n - i), pL = new Float32Array(C), pR = new Float32Array(C)
    pL.set(xL.subarray(i, i + len)); pR.set(xR.subarray(i, i + len))
    if (len < C && len > C / 2) for (let j = len; j < C; j++) { const k = reflect(len, j); pL[j] = xL[i + k]; pR[j] = xR[i + k] }
    const bins = RF.nfft / 2 + 1, { data, T } = stftStereo(pL, pR, RF.nfft, RF.hop, bins)
    const [oL, oR] = istftStereo(await run(data, [1, 4, bins, T]), bins, T, RF.nfft, RF.hop)
    const w = Float64Array.from(win)
    if (i === 0) w.fill(1, 0, fade)
    if (i + step >= n) w.fill(1, C - fade)
    for (let j = 0; j < len; j++) { resL[i + j] += oL[j] * w[j]; resR[i + j] += oR[j] * w[j]; cnt[i + j] += w[j] }
  }
  const o = conBorde ? border : 0, outL = new Float32Array(n0), outR = new Float32Array(n0)
  for (let j = 0; j < n0; j++) { const c = cnt[j + o]; outL[j] = c > 0 ? resL[j + o] / c : 0; outR[j] = c > 0 ? resR[j + o] / c : 0 }
  return [outL, outR]
}

/** Duality (y su versión chica) como separationPlan/separationFold de musetric: ventanas de 1100 cuadros cada 8 s, la última
 * pegada al final, sumadas con una ventana de Hamming. El modelo da una máscara compleja por bin: voz = STFT × máscara. */
async function separarDuality(run: Run, L: Float32Array, R: Float32Array): Promise<Stereo> {
  const n = L.length, C = DU_CHUNK
  const units: { start: number; length: number }[] = []
  for (let off = 0; off < n; off += DU.step) {
    if (off + C <= n) units.push({ start: off, length: C })
    else if (n >= C) units.push({ start: n - C, length: C })
    else units.push({ start: 0, length: n })
  }
  const resL = new Float64Array(n), resR = new Float64Array(n), cnt = new Float64Array(n)
  const bins = DU.nfft / 2 + 1
  for (const u of units) {
    const pL = new Float32Array(C), pR = new Float32Array(C)
    pL.set(L.subarray(u.start, u.start + u.length)); pR.set(R.subarray(u.start, u.start + u.length))
    const { data, T } = stftStereo(pL, pR, DU.nfft, DU.hop, bins) // [4, bins, T]: L re, L im, R re, R im
    const plane = bins * T
    // [1, (f s), T, 2]: frecuencia por fuera, canal por dentro (como 'b s f t c -> b (f s) t c' de BS-RoFormer)
    const x = new Float32Array(2 * bins * T * 2)
    for (let f = 0; f < bins; f++) for (let s = 0; s < 2; s++) for (let t = 0; t < T; t++) {
      const o = (((f * 2 + s) * T) + t) * 2, i = f * T + t
      x[o] = data[2 * s * plane + i]; x[o + 1] = data[(2 * s + 1) * plane + i]
    }
    const m = await run(x, [1, 2 * bins, T, 2])
    const y = new Float32Array(4 * plane)
    for (let f = 0; f < bins; f++) for (let s = 0; s < 2; s++) for (let t = 0; t < T; t++) {
      const o = (((f * 2 + s) * T) + t) * 2, i = f * T + t
      const ar = x[o], ai = x[o + 1], mr = m[o], mi = m[o + 1]
      y[2 * s * plane + i] = ar * mr - ai * mi; y[(2 * s + 1) * plane + i] = ar * mi + ai * mr
    }
    const [oL, oR] = istftStereo(y, bins, T, DU.nfft, DU.hop)
    for (let j = 0; j < u.length; j++) {
      const w = 0.54 - 0.46 * Math.cos((2 * Math.PI * j) / C)
      resL[u.start + j] += oL[j] * w; resR[u.start + j] += oR[j] * w; cnt[u.start + j] += w
    }
  }
  const outL = new Float32Array(n), outR = new Float32Array(n)
  for (let j = 0; j < n; j++) { const c = Math.max(cnt[j], 1e-10); outL[j] = resL[j] / c; outR[j] = resR[j] / c }
  return [outL, outR]
}

/** Pedazos por minuto de tema (lo que tarda un tema entero sale de acá: pedazos × lo que tarda uno). */
const porMinuto = (m: string) => m === 'actual' ? (60 * SR) / Math.floor(0.75 * INST_HQ3.hop * (INST_HQ3.dimT - 1)) : m in RFS ? (60 * SR) / (RFS[m as keyof typeof RFS].chunk / RFS[m as keyof typeof RFS].overlap) : (60 * SR) / DU.step

async function main() {
  const modelo = arg('modelo', 'actual')!, ep = arg('ep', 'cpu')!, hilos = Number(arg('hilos', '4'))
  const desde = Number(arg('desde', '60')), segundos = Number(arg('segundos', '45'))
  const tema = arg('tema'), suma = arg('suma')
  if (!MODELOS[modelo]) throw new Error(`modelo desconocido: ${modelo}`)
  let mix: Stereo, ref: { voz: Stereo; inst: Stereo } | null = null
  if (suma) {
    const [a, i] = suma.split(',')
    const [va, vi] = await Promise.all([decodificar(a, desde, segundos), decodificar(i, desde, segundos)])
    const n = Math.min(va[0].length, vi[0].length)
    const cut = (s: Stereo): Stereo => [s[0].slice(0, n), s[1].slice(0, n)]
    ref = { voz: cut(va), inst: cut(vi) }
    mix = [ref.voz[0].map((v, k) => v + ref!.inst[0][k]), ref.voz[1].map((v, k) => v + ref!.inst[1][k])]
  } else mix = await decodificar(tema!, desde, segundos)
  const [L, R] = mix
  const archivo = arg('archivo')
  const m = await cargar(archivo ?? MODELOS[modelo], ep, hilos)
  const t0 = Date.now()
  let voz: Stereo, inst: Stereo
  if (modelo === 'actual') {
    const mdx: MdxModel = (d, dims) => m.run(d, dims)
    ;({ vocals: voz, instrumental: inst } = await mdxSeparate(INST_HQ3, mdx, L, R))
  } else {
    voz = modelo in RFS ? await separarKim(m.run, L, R, RFS[modelo as keyof typeof RFS]) : await separarDuality(m.run, L, R)
    inst = restar(mix, voz)
  }
  const ms = Date.now() - t0
  const out = medida(m.reloj, ms, porMinuto(modelo), {
    modelo, ...(archivo ? { archivo } : {}), ...(modelo.startsWith('duality') ? { paso_s: DU.step / SR } : {}), ep, hilos,
    tema: path.basename(suma ? suma.split(',')[0] : tema!), segundos: L.length / SR, carga_s: +(m.carga / 1000).toFixed(1),
  })
  if (ref) Object.assign(out, { sdr_voz: +sdr(ref.voz, voz).toFixed(2), sdr_instrumental: +sdr(ref.inst, inst).toFixed(2) })
  const salida = arg('salida'), nombre = arg('nombre', modelo)
  if (salida) { escribirWav(path.join(salida, `${nombre}-voz.wav`), voz); escribirWav(path.join(salida, `${nombre}-instrumental.wav`), inst) }
  if (arg('original') && salida) escribirWav(path.join(salida, arg('original')!), mix)
  anotar(out)
}

main().catch((e) => { console.error(e); process.exit(1) })
