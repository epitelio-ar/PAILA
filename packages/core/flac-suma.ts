// La revisión de los FLAC por dentro (V24e): cada FLAC trae guardada adentro una «suma» (un MD5 de su audio, en el bloque
// STREAMINFO) que puso el programa que lo armó. Si el audio se daña después (un disco que falla, una copia cortada), la suma ya
// no coincide aunque el tema se siga abriendo. Acá: leer esa suma, calcular la del audio con ffmpeg (decodificado al mismo
// formato que usa FLAC, así se comparan directo) y guardar cómo dio, por tema, en `flac_suma` (migración 68).
// Lo corre PAILA sola de noche, con la compu quieta y enchufada (electron/flac-noche.ts), de a un tema y con prioridad baja;
// cada FLAC se vuelve a revisar cada 30 días o si cambió. Un FLAC con la suma mal sale como «Dañado» (FLAGS_CON_SUMA).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { conFreno, frenado } from './freno'
import { visible, type Db } from './db'

/** Cada cuánto se vuelve a revisar un FLAC que dio bien (lo que se daña con el tiempo, aparece en la vuelta siguiente). */
export const CADA_DIAS = 30

export type EstadoSuma = 'bien' | 'mal' | 'sinSuma' | 'noSe'
export interface SumaGuardada { md5: string | null; bits: number; canales: number; muestras: number }

/** El tamaño de una etiqueta ID3v2 al principio (algunos programas la ponen delante del FLAC, aunque no va), o 0. */
function id3Delante(b: Buffer): number {
  if (b.length < 10 || b.toString('latin1', 0, 3) !== 'ID3') return 0
  const largo = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f)
  return 10 + largo + (b[5] & 0x10 ? 10 : 0)
}

/** La suma guardada en el FLAC (null si no es un FLAC que se pueda leer). `md5` null: el programa que lo armó no la puso. */
export function leerSumaFlac(archivo: string): SumaGuardada | null {
  let fd: number | null = null
  try {
    fd = fs.openSync(archivo, 'r')
    const cab = Buffer.alloc(10)
    fs.readSync(fd, cab, 0, 10, 0)
    const desde = id3Delante(cab)
    const b = Buffer.alloc(4 + 4 + 34)
    if (fs.readSync(fd, b, 0, b.length, desde) < b.length) return null
    if (b.toString('latin1', 0, 4) !== 'fLaC' || (b[4] & 0x7f) !== 0) return null // el primer bloque tiene que ser STREAMINFO
    const si = b.subarray(8)
    const canales = ((si[12] >> 1) & 0x7) + 1
    const bits = (((si[12] & 1) << 4) | (si[13] >> 4)) + 1
    const muestras = (si[13] & 0x0f) * 2 ** 32 + si.readUInt32BE(14)
    const md5 = si.subarray(18, 34).toString('hex')
    return { md5: /^0+$/.test(md5) ? null : md5, bits, canales, muestras }
  } catch {
    return null
  } finally {
    if (fd != null) try { fs.closeSync(fd) } catch { /* ya cerrado */ }
  }
}

/** El formato al que ffmpeg tiene que pasar el audio para que su MD5 sea el mismo que calcula FLAC (muestras enteras, little endian). */
export function formatoDeLaSuma(bits: number): string | null {
  return bits === 8 ? 's8' : bits === 16 ? 's16le' : bits === 24 ? 's24le' : bits === 32 ? 's32le' : null
}

/** Lo que dio la revisión de un FLAC. */
export interface Revision { estado: EstadoSuma; /** si salió mal: qué dijo ffmpeg (la primera línea), para el detalle */ detalle?: string }

/** Calcula el MD5 del audio con ffmpeg y lo compara con la suma guardada. Con prioridad baja; `cortar` lo frena (da 'noSe'). */
export function revisarFlac(ffmpeg: string, archivo: string, cortar?: AbortSignal): Promise<Revision> {
  const g = leerSumaFlac(archivo)
  if (!g) return Promise.resolve({ estado: 'noSe' })
  if (!g.md5) return Promise.resolve({ estado: 'sinSuma' })
  const fmt = formatoDeLaSuma(g.bits)
  if (!fmt) return Promise.resolve({ estado: 'noSe' }) // 12 o 20 bits: casi no existen y FLAC los suma distinto
  return new Promise((resolve) => {
    const p = spawn(ffmpeg, conFreno(['-v', 'error', '-nostdin', '-threads', '1', '-i', archivo, '-map', '0:a:0', '-c:a', `pcm_${fmt}`, '-f', 'hash', '-hash', 'md5', '-']),
      { windowsHide: true, ...(cortar ? { signal: cortar } : {}) })
    try { if (p.pid) os.setPriority(p.pid, os.constants.priority.PRIORITY_LOW) } catch { /* sin permiso: sigue con la normal */ }
    let out = '', err = ''
    p.stdout.setEncoding('utf8').on('data', (d: string) => { out += d })
    p.stderr.setEncoding('utf8').on('data', (d: string) => { if (err.length < 4000) err += d })
    p.on('error', () => resolve({ estado: 'noSe' }))
    p.on('close', (code) => {
      if (cortar?.aborted) return resolve({ estado: 'noSe' })
      const md5 = out.match(/MD5=([0-9a-f]{32})/i)?.[1]?.toLowerCase()
      const linea = err.split(/\r?\n/).find((l) => l.trim())?.trim().slice(0, 200)
      if (md5 && md5 === g.md5) return resolve({ estado: 'bien' })
      if (md5) return resolve({ estado: 'mal', ...(linea ? { detalle: linea } : {}) })
      // no llegó a terminar: si ffmpeg dijo que el audio tiene errores, está dañado; si no, no se sabe
      resolve(code !== 0 && !frenado(err) && linea && /invalid|error|corrupt|crc|mismatch/i.test(linea) ? { estado: 'mal', detalle: linea } : { estado: 'noSe' })
    })
  })
}

/** Un FLAC para revisar. */
export interface FlacPendiente { id: number; size: number; mtime: number }

/** Los FLAC visibles nunca revisados, que cambiaron desde la última vez o que se revisaron hace más de `CADA_DIAS` (los nunca vistos primero). */
export function flacsPendientes(db: Db, raices: number[], limite = 50, ahora = Date.now()): FlacPendiente[] {
  if (!raices.length) return []
  const antes = new Date(ahora - CADA_DIAS * 86_400_000).toISOString()
  return db.prepare(
    `SELECT f.id, f.size, f.mtime FROM files f LEFT JOIN flac_suma s ON s.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.ext = 'flac' AND f.root_id IN (${raices.map(() => '?').join(',')})
       AND (s.file_id IS NULL OR s.size != f.size OR s.mtime != f.mtime OR s.at < ?)
     ORDER BY s.file_id IS NOT NULL, s.at, f.id LIMIT ?`,
  ).all(...raices, antes, limite) as unknown as FlacPendiente[]
}

/** Anota cómo dio un FLAC (con el tamaño y la fecha que tenía: si cambia, se vuelve a revisar). 'noSe' no se anota: se reintenta. */
export function guardarRevision(db: Db, p: FlacPendiente, r: Revision, ahora = new Date()) {
  if (r.estado === 'noSe') return
  db.prepare(`INSERT INTO flac_suma (file_id, size, mtime, estado, detalle, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (file_id) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, estado = excluded.estado, detalle = excluded.detalle, at = excluded.at`)
    .run(p.id, p.size, p.mtime, r.estado, r.detalle ?? null, ahora.toISOString())
}

/** Cuántos FLAC hay revisados, cuántos dieron mal y cuántos faltan (para Configuración). */
export function resumenFlac(db: Db, raices: number[], ahora = Date.now()): { flac: number; revisados: number; mal: number; sinSuma: number; faltan: number } {
  if (!raices.length) return { flac: 0, revisados: 0, mal: 0, sinSuma: 0, faltan: 0 }
  const antes = new Date(ahora - CADA_DIAS * 86_400_000).toISOString()
  const r = db.prepare(
    `SELECT COUNT(*) AS flac,
       SUM(CASE WHEN s.file_id IS NOT NULL AND s.size = f.size AND s.mtime = f.mtime THEN 1 ELSE 0 END) AS revisados,
       SUM(CASE WHEN s.estado = 'mal' AND s.size = f.size AND s.mtime = f.mtime THEN 1 ELSE 0 END) AS mal,
       SUM(CASE WHEN s.estado = 'sinSuma' AND s.size = f.size AND s.mtime = f.mtime THEN 1 ELSE 0 END) AS sinSuma,
       SUM(CASE WHEN s.file_id IS NULL OR s.size != f.size OR s.mtime != f.mtime OR s.at < ? THEN 1 ELSE 0 END) AS faltan
     FROM files f LEFT JOIN flac_suma s ON s.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.ext = 'flac' AND f.root_id IN (${raices.map(() => '?').join(',')})`,
  ).get(antes, ...raices) as Record<string, number | null>
  return { flac: r.flac ?? 0, revisados: r.revisados ?? 0, mal: r.mal ?? 0, sinSuma: r.sinSuma ?? 0, faltan: r.faltan ?? 0 }
}

/**
 * Las marcas del tema con lo que dio la revisión: un FLAC con la suma mal (y el archivo igual que cuando se revisó) suma
 * `damaged` y `flac_suma`, así sale en «Dañados» y en Duplicados pierde contra una copia sana. Va en lugar de `a.flags` en las
 * consultas de la tabla (alias `f` para files y `a` para analysis).
 */
export const FLAGS_CON_SUMA = `CASE WHEN EXISTS (SELECT 1 FROM flac_suma s WHERE s.file_id = f.id AND s.estado = 'mal' AND s.size = f.size AND s.mtime = f.mtime)
  THEN COALESCE(NULLIF(a.flags, '') || ',', '') || 'damaged,flac_suma' ELSE a.flags END`

/** Revisa FLAC de a uno mientras `seguir()` diga que sí. Devuelve cuántos revisó. */
export async function revisarTanda(o: {
  pendientes: () => FlacPendiente[]
  revisar: (p: FlacPendiente, cortar: AbortSignal) => Promise<Revision>
  guardar: (p: FlacPendiente, r: Revision) => void
  seguir: () => boolean
  cortar: AbortSignal
  alRevisar?: (p: FlacPendiente, r: Revision) => void
}): Promise<number> {
  let hechos = 0
  const vistos = new Set<number>() // los que dieron 'noSe' no se repiten en la misma tanda
  while (o.seguir() && !o.cortar.aborted) {
    const lote = o.pendientes().filter((p) => !vistos.has(p.id))
    if (!lote.length) break
    for (const p of lote) {
      if (!o.seguir() || o.cortar.aborted) break
      vistos.add(p.id)
      const r = await o.revisar(p, o.cortar)
      if (o.cortar.aborted) break
      o.guardar(p, r)
      o.alRevisar?.(p, r)
      hechos++
    }
  }
  return hechos
}
