// La única forma de pasar a la base lo que un archivo tiene escrito: leerlo con ffprobe (core/probe.ts) y anotar todo lo leído, en
// estas columnas. La usan el escaneo (core/scan.ts) y lo que escribe encima de una versión que PAILA no había leído
// (core/changes-file.ts). Con dos lectores distintos la base decía una cosa y el archivo otra: en unos WAV y AIFF la librería de
// tags no ve el artista, el álbum o el título que ffprobe sí, y como el tamaño y la fecha quedaban al día, no se corregía más.
import { anotarFalla } from './fallas'
import type { Db } from './db'
import { findFfprobe, probe, type ProbeResult } from './probe'

/** Las columnas de `files` que salen de leer el archivo, en el orden de `valoresLeidos`. */
export const COLUMNAS_LEIDAS = ['codec', 'sample_rate', 'bits', 'channels', 'kbps', 'duration', 'artist', 'album_artist', 'title', 'album', 'track', 'year', 'genre', 'error', 'probed_at'] as const

/** Lo leído (o el error), como va en esas columnas. */
export const valoresLeidos = (m: Partial<ProbeResult>, error: string | null): (string | number | null)[] => [
  m.codec ?? null, m.sampleRate ?? null, m.bits ?? null, m.channels ?? null, m.kbps ?? null, m.duration ?? null,
  m.artist ?? null, m.albumArtist ?? null, m.title ?? null, m.album ?? null, m.track ?? null, m.year ?? null, m.genre ?? null,
  error, new Date().toISOString(),
]

/** Lee un archivo como el escaneo. null: ahora no se pudo (que lo lea el próximo escaneo). */
export async function leerComoElEscaneo(file: string): Promise<ProbeResult | null> {
  const ffprobe = findFfprobe()
  if (!ffprobe) return null
  try { return await probe(ffprobe, file) } catch (e) {
    anotarFalla('releer un archivo que cambió otro programa (queda para el próximo escaneo)', e)
    return null
  }
}

/** Anota lo leído en el tema. Sin nada leído, lo deja marcado (una fecha que ningún archivo tiene): el próximo escaneo lo lee sí o sí. */
export function anotarLeido(db: Db, fileId: number, m: ProbeResult | null) {
  if (!m) { db.prepare('UPDATE files SET mtime = 0 WHERE id = ?').run(fileId); return }
  db.prepare(`UPDATE files SET ${COLUMNAS_LEIDAS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...valoresLeidos(m, null), fileId)
}
