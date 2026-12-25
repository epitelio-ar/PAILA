// Un FLAC de 24 bits que se va escribiendo de a pedazos (Separar voz de a tramos, stems/correr.ts): un ffmpeg abierto que recibe
// las muestras por la entrada a medida que salen del modelo, así un set de una hora nunca está entero en memoria.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { conFreno } from '../freno'
import { STEMS_RATE } from '../analysis/stems'
import { lowPriority } from '../lowpriority'
import { textos } from '@paila/shared/idioma'

const T = textos({
  noSeEscribe: { es: (e: string) => `No se pudo escribir el archivo: ${e}`, en: (e: string) => `Couldn't write the file: ${e}` },
})

export class FlacEnVivo {
  private p: ChildProcessWithoutNullStreams
  private fin: Promise<void>
  private err = ''

  constructor(ffmpeg: string, out: string) {
    fs.mkdirSync(path.dirname(out), { recursive: true })
    this.p = spawn(ffmpeg, conFreno(['-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', String(STEMS_RATE), '-i', '-', '-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24', out]), { windowsHide: true })
    lowPriority(this.p.pid)
    this.p.stderr.setEncoding('utf8').on('data', (d: string) => { this.err += d })
    this.p.stdin.on('error', () => { /* lo dice el 'close' */ })
    this.fin = new Promise((ok, mal) => {
      this.p.on('error', (e) => mal(new Error(T.noSeEscribe(e.message))))
      this.p.on('close', (c) => (c ? mal(new Error(T.noSeEscribe(this.err.trim().split('\n').pop() || String(c)))) : ok()))
    })
    this.fin.catch(() => { /* se ve al cerrar */ })
  }

  /** Manda [L, R] intercalados, de a pedazos de ~1 MB, esperando a ffmpeg cuando se llena. */
  async escribir(L: Float32Array, R: Float32Array): Promise<void> {
    const step = 131072
    for (let i = 0; i < L.length; i += step) {
      const n = Math.min(step, L.length - i), f = new Float32Array(n * 2)
      for (let k = 0; k < n; k++) { f[2 * k] = L[i + k]; f[2 * k + 1] = R[i + k] }
      if (!this.p.stdin.write(Buffer.from(f.buffer))) {
        await new Promise<void>((ok) => { const listo = () => { this.p.stdin.off('drain', listo); this.p.off('close', listo); ok() }; this.p.stdin.once('drain', listo); this.p.once('close', listo) })
      }
    }
  }

  /** Termina el archivo y espera a que ffmpeg lo cierre bien. */
  cerrar(): Promise<void> { this.p.stdin.end(); return this.fin }

  /** Corta sin terminar (falló o se canceló): el archivo a medias lo saca quien lo pidió (la carpeta de trabajo). */
  cortar(): void { try { this.p.kill() } catch { /* ya cerrado */ } }
}
