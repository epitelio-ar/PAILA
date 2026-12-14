// Lo común de los laboratorios de separadores (scripts/separadores-prueba.ts, voz; scripts/separadores-cuatro.ts, 4 partes):
// argumentos, cargar un ONNX con onnxruntime-node (procesador o DirectML) midiendo cuánto tarda cada pasada, leer un pedazo de
// un tema con ffmpeg y escribir WAV. No toca la Música: lee copias y escribe donde se le diga.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { STEMS_RATE as SR, type Stereo } from '@paila/core/analysis/stems'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
export const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
export const base = arg('base', 'D:/PAILA-trabajo/separadores-prueba')!
export const reflect = (n: number, i: number) => { while (i < 0 || i >= n) { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i } return i }

export type Run = (data: Float32Array, dims: number[]) => Promise<Float32Array>
export interface Reloj { modelo: number; veces: number; primera: number }

/** Carga `archivo` (relativo a <base>/modelos) y devuelve la pasada del modelo con su reloj. */
export async function cargar(archivo: string, ep: string, hilos: number) {
  const ort = createRequire(path.join(base, 'npm', 'package.json'))('onnxruntime-node')
  const opts = ep === 'dml'
    ? { executionProviders: ['dml'], graphOptimizationLevel: 'all', enableMemPattern: false, executionMode: 'sequential', logSeverityLevel: 3 }
    : { executionProviders: ['cpu'], intraOpNumThreads: hilos, interOpNumThreads: 1, graphOptimizationLevel: 'all', logSeverityLevel: 3 }
  const t0 = Date.now()
  const s = await ort.InferenceSession.create(path.join(base, 'modelos', archivo), opts)
  const carga = Date.now() - t0
  const reloj: Reloj = { modelo: 0, veces: 0, primera: 0 }
  const run: Run = async (data, dims) => {
    const t = Date.now()
    const o = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, dims) }))[s.outputNames[0]].data as Float32Array
    const ms = Date.now() - t
    if (!reloj.veces) reloj.primera = ms
    reloj.modelo += ms; reloj.veces++
    return o
  }
  return { run, reloj, carga, soltar: () => s.release() as Promise<void> }
}

/** Un pedazo del tema en estéreo a 44,1 kHz. */
export function decodificar(file: string, desde: number, segundos: number): Promise<Stereo> {
  const a = ['-v', 'error', '-ss', String(desde), '-i', file, '-t', String(segundos), '-map', '0:a:0', '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-']
  return new Promise((ok, mal) => {
    const p = spawn(ffmpeg, a, { windowsHide: true }), partes: Buffer[] = []
    p.stdout.on('data', (d: Buffer) => partes.push(d))
    p.on('close', (c) => {
      if (c) return mal(new Error(`ffmpeg ${c}`))
      const b = Buffer.concat(partes), f = new Float32Array(b.buffer, b.byteOffset, b.length / 4), n = f.length / 2
      const L = new Float32Array(n), R = new Float32Array(n)
      for (let i = 0; i < n; i++) { L[i] = f[2 * i]; R[i] = f[2 * i + 1] }
      ok([L, R])
    })
  })
}

/** WAV de 16 bits, estéreo, 44,1 kHz. */
export function escribirWav(file: string, [L, R]: Stereo) {
  const n = L.length, b = Buffer.alloc(44 + n * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(n * 4, 40)
  const q = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))
  for (let i = 0; i < n; i++) { b.writeInt16LE(q(L[i]), 44 + i * 4); b.writeInt16LE(q(R[i]), 46 + i * 4) }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, b)
}

export const restar = (a: Stereo, b: Stereo): Stereo => [a[0].map((v, k) => v - b[0][k]), a[1].map((v, k) => v - b[1][k])]
export const sumar = (xs: Stereo[]): Stereo => [0, 1].map((c) => xs[0][c].map((_, k) => xs.reduce((s, x) => s + x[c][k], 0))) as Stereo

/** Lo que se anota de cada corrida: tiempos (por pedazo, sin el primero, que calienta, y por minuto de tema) y memoria. */
export function medida(reloj: Reloj, ms: number, pedazosPorMinuto: number, extra: Record<string, unknown>) {
  const msPedazo = (ms - reloj.primera) / Math.max(1, reloj.veces - 1)
  return {
    ...extra, separar_s: +(ms / 1000).toFixed(1), pedazos: reloj.veces, primer_pedazo_s: +(reloj.primera / 1000).toFixed(1),
    s_por_pedazo: +(msPedazo / 1000).toFixed(2), s_por_minuto_de_tema: +((pedazosPorMinuto * msPedazo) / 1000).toFixed(0),
    veces_lo_que_dura: +((pedazosPorMinuto * msPedazo) / 60000).toFixed(2),
    memoria_pico_mb: Math.round(process.resourceUsage().maxRSS / 1024), modelo_pct: +((100 * reloj.modelo) / ms).toFixed(0),
  }
}

export function anotar(out: object) {
  console.log(JSON.stringify(out))
  const log = arg('log')
  if (log) fs.appendFileSync(log, JSON.stringify(out) + '\n')
}
