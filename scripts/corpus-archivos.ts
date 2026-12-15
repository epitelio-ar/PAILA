// Laboratorio de archivos difíciles (scripts/corpus.ts): mirar un archivo por dentro sin cambiarlo. Su huella sha256, sus
// etiquetas como las ve ffprobe y qué cambió entre dos lecturas, y cuántas marcas de Serato quedan al principio.
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { findFfprobe } from '@paila/core/probe'

export function sha256(file: string): Promise<string> {
  return new Promise((ok, ko) => {
    const h = crypto.createHash('sha256')
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', () => ok(h.digest('hex'))).on('error', ko)
  })
}

/** Todas las etiquetas como las ve ffprobe (archivo y pista), sin el título (la prueba lo cambia). */
export function tagsOf(file: string): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    const j = JSON.parse(execFileSync(findFfprobe()!, ['-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', file]).toString())
    for (const t of [j.format?.tags, ...(j.streams ?? []).map((x: { tags?: object }) => x.tags)]) if (t) for (const [k, v] of Object.entries(t)) if (k.toLowerCase() !== 'title') out[k.toLowerCase()] = String(v)
  } catch { /* ffprobe no lo lee: no se compara */ }
  return out
}
// Datos del contenedor, no etiquetas: cambian cuando un M4A fragmentado de YouTube se reacomoda para poder escribirle tags
// (core/tagio.ts, remuxFragmented); ahí también cambia el programa que lo armó.
const CONTAINER = ['major_brand', 'minor_version', 'compatible_brands']
export function tagsDiff(a: Record<string, string>, b: Record<string, string>): string[] {
  const remuxed = CONTAINER.some((k) => a[k] !== b[k])
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && !CONTAINER.includes(k) && !(remuxed && k === 'encoder'))
}

/** Cuántas veces aparece una marca en el principio del archivo (los tags ID3 van ahí): sirve para ver si Serato sigue. */
export function countMarks(file: string, mark: string): number {
  const fd = fs.openSync(file, 'r')
  try {
    const b = Buffer.alloc(Math.min(fs.fstatSync(fd).size, 2 * 1024 * 1024))
    fs.readSync(fd, b, 0, b.length, 0)
    let n = 0, i = -1
    while ((i = b.indexOf(mark, i + 1)) >= 0) n++
    return n
  } finally { fs.closeSync(fd) }
}
