// El valor que tiene hoy un campo de un tema, para armar un cambio pendiente (core/changes.ts): lo que va adentro del archivo
// (tapa, volumen parejo, comentario, cues de Serato, BPM y tono) se lee del archivo; el nombre y la extensión, de su ruta; los
// demás tags, de la base. Salió de changes.ts para que no crezca.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import type { ChangeField } from './changes'
import type { CoverStore } from './coverstore'
import { readDjTag } from './djtag'
import { anotarFalla } from './fallas'
import { readFolderCover } from './foldercover'
import { readSeratoTag } from './seratotag'
import { COLUMN, clean, readComment, readCover, readReplayGain } from './tagio'

/** Valor actual de un campo. `null`: no tiene, o el archivo no está. */
export function valorActual(db: Db, pathOf: (fileId: number) => string | null, covers: CoverStore, fileId: number, field: ChangeField): string | null {
  if (field === 'trim') return null
  if (field === 'bpm' || field === 'key') { const p = pathOf(fileId); return p && fs.existsSync(p) ? readDjTag(p)[field] : null }
  if (field === 'cover' || field === 'replaygain' || field === 'folderCover' || field === 'comment' || field === 'serato') {
    const p = pathOf(fileId)
    if (!p || !fs.existsSync(p)) return null
    // un MP3 con ceros antes del audio no lo abre la librería de tags: antes se caía todo el armado (volumen parejo de una
    // biblioteca entera; corrida del respaldo liviano, 24/10). Se arma igual: al aplicar se arregla y se verifica el sonido, y
    // deshacer vuelve byte a byte desde el respaldo.
    try {
      return field === 'cover' ? covers.compact(readCover(p)) : field === 'replaygain' ? readReplayGain(p) : field === 'serato' ? readSeratoTag(p) : field === 'comment' ? clean(readComment(p)) : readFolderCover(p, covers)
    } catch (e) { anotarFalla('leer cómo está hoy el archivo al armar un cambio', e); return null }
  }
  if (field === 'extension') {
    const r = db.prepare('SELECT rel_path AS rel FROM files WHERE id = ?').get(fileId) as { rel: string } | undefined
    return r ? path.extname(r.rel).slice(1) || null : null // tal cual (".Mp3"), para que deshacer lo deje igual
  }
  if (field === 'filename') {
    const r = db.prepare('SELECT rel_path AS rel FROM files WHERE id = ?').get(fileId) as { rel: string } | undefined
    return r ? path.basename(r.rel, path.extname(r.rel)) : null
  }
  const r = db.prepare(`SELECT ${COLUMN[field]} AS v FROM files WHERE id = ?`).get(fileId) as { v: string | null } | undefined
  return r?.v ?? null
}
