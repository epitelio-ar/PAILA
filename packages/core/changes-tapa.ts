// Deshacer el cover.jpg de la carpeta de una tanda de tags (core/changes.ts), un renglón del diario a la vez, con su respaldo. La
// tapa es de la carpeta, no del tema. Si el tema «desde» el que se puso sigue, es la carpeta donde está hoy. Si después se borró para
// siempre (D229), lo demás de ese tema no vuelve, pero su renglón de tapa sigue contando en el Historial (core/history-files.ts,
// core/history-cadena.ts) y la tapa se repone en la carpeta que tenía el tema en ese renglón (ahí pueden quedar otros temas, o
// ninguno). Lo que movió esa carpeta después va en la cadena y se deshace antes, así que al llegar acá la carpeta está en su lugar.
// Si igual no está (se sacó por fuera de PAILA, o lo que quedaba se borró para siempre), no hay dónde reponerla: el renglón se cierra
// sin tocar nada, y no es una falla (no traba lo demás). Sin el disco no se sabe: falla, como siempre.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import type { CoverStore } from './coverstore'
import { saveFolderCovers } from './changes-backup'
import { writeFolderCover } from './foldercover'
import type { StepBackup } from './ops/backup'
import { raizDe, type tapaAPapelera } from './restos'

/** Dónde se repone: el disco, su carpeta de música, la carpeta de la tapa adentro de ella y la ruta que tenía el tema ahí. */
export interface CarpetaDeTapa { rootId: number; raiz: string; relDir: string; track: string }

/**
 * Dónde reponer la tapa de un renglón (`rel`: dónde estaba el tema cuando se puso) cuyo tema se borró para siempre. La carpeta de
 * música sale de la fila del tema, que sigue en la base con su ruta en la papelera. 'no-esta' = el disco está y esa carpeta no;
 * null = no se sabe dónde (sin el disco).
 */
export function dondeReponer(db: Db, pathOf: (fileId: number) => string | null, r: { fileId: number; rel: string }): CarpetaDeTapa | 'no-esta' | null {
  const f = db.prepare('SELECT root_id AS rootId, rel_path AS rel FROM files WHERE id = ?').get(r.fileId) as { rootId: number; rel: string } | undefined
  const abs = pathOf(r.fileId)
  if (!f || !abs) return null
  const raiz = raizDe(abs, f.rel) // la ruta de hoy del tema (en la papelera) menos su ruta en la base, comprobada
  if (!raiz || !fs.existsSync(raiz)) return null
  const relDir = path.posix.dirname(r.rel)
  let esCarpeta = false
  try { esCarpeta = fs.statSync(path.join(raiz, ...relDir.split('/'))).isDirectory() } catch { /* no está */ }
  return esCarpeta ? { rootId: f.rootId, raiz, relDir, track: path.join(raiz, ...r.rel.split('/')) } : 'no-esta'
}

/** Lo que hace falta para deshacer una tapa: el respaldo de la tanda, a dónde va la tapa que se saca y los temas borrados para siempre. */
export interface TapaCtx { db: Db; pathOf: (fileId: number) => string | null; covers: CoverStore; bk: StepBackup; quitar: ReturnType<typeof tapaAPapelera>; idos: Set<number> }

/**
 * Deshace un renglón de tapa de carpeta: guarda en el respaldo la que hay, repone la de antes (la que se saca va a la papelera de
 * PAILA, nunca se pisa ni se borra) y lo anota. Devuelve false si el tema se borró para siempre y su carpeta ya no está: no se toca
 * nada y el renglón queda cerrado.
 */
export async function deshacerTapa(c: TapaCtx, r: { id: number; fileId: number; rel: string; before: string | null }): Promise<boolean> {
  const ido = c.idos.has(r.fileId) ? dondeReponer(c.db, c.pathOf, r) : undefined
  const cerrar = () => c.db.prepare('UPDATE journal SET undone_at = ? WHERE id = ?').run(new Date().toISOString(), r.id)
  if (ido === 'no-esta') {
    cerrar()
    return false
  }
  const track = ido === undefined ? c.pathOf(r.fileId) : ido?.track ?? null
  await saveFolderCovers(c.db, c.pathOf, c.bk, r.fileId, ido)
  await writeFolderCover(track, r.before, c.covers, c.quitar(r.fileId, track ?? '', ido?.raiz))
  cerrar()
  return true
}
