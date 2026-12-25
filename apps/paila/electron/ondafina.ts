// La onda de cerca de un tema (Escuchando, con la grilla encima, como la de arriba de Rekordbox): ffmpeg lo pasa a mono de
// 4.000 muestras por segundo y shared/onda-fina.ts saca un pico cada 10 ms (todo el sonido y tres bandas: graves, medios y agudos). Se guarda en
// userData/onda-fina/ (unos 150 kB por tema) y se arma de a uno: tarda un par de segundos la primera vez.
import fs from 'node:fs'
import path from 'node:path'
import { motivo } from '@paila/core/freno'
import { lanzarFfmpeg } from '@paila/core/sinavance'
import { picosDe, type OndaFina } from '@paila/shared/onda-fina'

const SR = 11025 // alcanza para separar los agudos (hasta 5 kHz); a 4 kHz solo había graves y total
type Archivo = { path: string; size: number; mtime: number }

let cola: Promise<unknown> = Promise.resolve()
const deAUno = <T>(f: () => Promise<T>): Promise<T> => { const p = cola.then(f, f); cola = p.catch(() => null); return p }

/** El audio en mono a 11 kHz, como enteros de 16 bits (por stdout, sin archivo intermedio). */
function pcm(ffmpeg: string, file: string): Promise<Int16Array> {
  return new Promise((resolve, reject) => {
    const p = lanzarFfmpeg(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 's16le', 'pipe:1'], reject, { apuro: true })
    const partes: Buffer[] = []
    let err = ''
    p.stdout.on('data', (b: Buffer) => partes.push(b))
    p.stderr.setEncoding('utf8').on('data', (b: string) => { err += b })
    p.on('error', reject)
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(motivo(err, `ffmpeg ${code}`)))
      const todo = Buffer.concat(partes)
      resolve(new Int16Array(todo.buffer.slice(todo.byteOffset, todo.byteOffset + (todo.length & ~1))))
    })
  })
}

/** La onda de cerca de un tema (de la caché si ya está y el archivo no cambió). */
export async function ondaFina(ffmpeg: string, dir: string, id: number, f: Archivo): Promise<OndaFina> {
  fs.mkdirSync(dir, { recursive: true })
  const out = path.join(dir, `${id}-${f.size}-${Math.round(f.mtime)}.v2.bin`)
  if (fs.existsSync(out)) {
    const b = fs.readFileSync(out), n = (b.length - 1) >> 2, parte = (k: number) => new Uint8Array(b.subarray(1 + k * n, 1 + (k + 1) * n))
    return { porSeg: b[0], total: parte(0), graves: parte(1), medios: parte(2), agudos: parte(3) }
  }
  return deAUno(async () => {
    const o = picosDe(await pcm(ffmpeg, f.path), SR)
    fs.writeFileSync(out, Buffer.concat([Buffer.from([o.porSeg]), Buffer.from(o.total), Buffer.from(o.graves), Buffer.from(o.medios!), Buffer.from(o.agudos!)]))
    podar(dir)
    return o
  })
}

/** Deja las 300 más nuevas (unos 45 MB). */
function podar(dir: string) {
  try {
    const xs = fs.readdirSync(dir).map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.t - a.t)
    for (const x of xs.slice(300)) fs.rmSync(path.join(dir, x.n), { force: true })
  } catch { /* se poda la próxima */ }
}
