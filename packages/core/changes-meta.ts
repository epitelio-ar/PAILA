// Lo anotado de cada cambio pendiente (core/changes.ts), en la tabla `pending_meta`: quién lo propuso (el orden de confianza,
// core/confianza.ts) y por qué falló la última vez que se aplicó. Lo que falla queda aparte, con su motivo y "Sacarlos", y
// "Aplicar todo" ya no lo repite: antes quedaba en la barra para siempre (choques del 27/10, C4). Y la versión del archivo que se
// miró al proponerlo, para no escribir si cambió.
import fs from 'node:fs'
import type { Db } from './db'
import type { PendingChange } from '@paila/shared/types'
import { leerNota } from './changes-nota'
import { soltarSiCambio } from './revision-apagados'
import type { CoverStore } from './coverstore'

/** Un cambio pendiente con quién lo propuso (null = de antes del orden de confianza, o de algo que no lo cuida). */
export type Pending = Omit<PendingChange, 'field'> & { field: Exclude<PendingChange['field'], 'papelera' | 'mover'>; source: string | null }

/** Todo lo pendiente, con su motivo de falla (si hubo), quién lo propuso y por qué se propone (si lo dice: core/changes-nota.ts). */
export function pendingRows(db: Db): Pending[] {
  return (db.prepare(
    `SELECT p.id, p.file_id AS fileId, f.rel_path AS rel, p.field, p.before, p.after, m.error, m.source, n.nota
     FROM pending_changes p JOIN files f ON f.id = p.file_id LEFT JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field
     LEFT JOIN pending_nota n ON n.file_id = p.file_id AND n.field = p.field
     ORDER BY f.rel_path, p.id`,
  ).all() as unknown as (Pending & { error: string | null; nota: string | null })[]).map(({ error, nota: json, ...c }) => {
    const nota = leerNota(json)
    return { ...c, ...(error ? { error } : {}), ...(nota ? { nota: nota.texto, ...(nota.tip ? { notaTip: nota.tip } : {}) } : {}) }
  })
}

/** Los datos cuyo valor de hoy se lee del archivo mismo (no están en la base): la tapa, el volumen, el BPM y el tono, el comentario, Serato. */
const DEL_ARCHIVO = new Set(['cover', 'replaygain', 'bpm', 'key', 'comment', 'serato'])

/**
 * La versión del archivo (tamaño y fecha de verdad) al leerle el valor de hoy a uno de esos datos, para anotarla con lo propuesto. Antes
 * se anotaba la del último escaneo: si otro programa lo había escrito después, PAILA leía lo nuevo, proponía sobre eso y al aplicar
 * lo rechazaba como "cambió desde que PAILA lo miró" (en cuanto pasaban 2 s; con la PC cargada fallaba tests/tapas-volumen.test.ts, 08/12).
 * Se toma antes de leer: si cambia mientras se lee, al aplicar se nota. undefined para lo que sale de la base (los tags del escaneo).
 */
export function versionLeida(field: string, file: string | null): { size: number; mtime: number } | undefined {
  if (!DEL_ARCHIVO.has(field) || !file) return undefined
  try { const st = fs.statSync(file); return { size: st.size, mtime: st.mtimeMs } } catch { return undefined }
}

/**
 * Arma (o reemplaza) un cambio: quién lo propuso, y sin el error de la vez anterior (es otra propuesta). `base`: la versión del archivo
 * que se leyó para saber el valor de hoy (la tapa, el volumen, el BPM: se leen del archivo, no de la base); sin `base`, la del último
 * escaneo, que es de donde salen los tags que guarda la base.
 */
export function saveRow(db: Db, id: number, field: string, before: string | null, after: string | null, source: string | null, base?: { size: number; mtime: number }) {
  db.prepare(
    `INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (file_id, field) DO UPDATE SET after = excluded.after, before = excluded.before, created_at = excluded.created_at`,
  ).run(id, field, before, after, new Date().toISOString())
  // si pisó un cambio que la persona había elegido a mano y ahora dice otra cosa, ya no es el elegido (core/revision-apagados.ts)
  soltarSiCambio(db, { fileId: id, field })
  db.prepare(`INSERT INTO pending_meta (file_id, field, source, error, error_at) VALUES (?, ?, ?, NULL, NULL)
    ON CONFLICT (file_id, field) DO UPDATE SET source = excluded.source, error = NULL, error_at = NULL`).run(id, field, source)
  // es otra propuesta: la nota de la anterior ya no vale (quien la arma la vuelve a anotar después: core/changes-nota.ts)
  db.prepare('DELETE FROM pending_nota WHERE file_id = ? AND field = ?').run(id, field)
  // la versión del archivo que se miró al proponerlo: al aplicar, si cambió, no se escribe (riesgo 2, MASTERPLAN-5; core/propuestas.ts)
  if (base) db.prepare(`INSERT INTO pending_base (file_id, field, size, mtime) VALUES (?, ?, ?, ?)
    ON CONFLICT (file_id, field) DO UPDATE SET size = excluded.size, mtime = excluded.mtime`).run(id, field, base.size, base.mtime)
  else db.prepare(`INSERT INTO pending_base (file_id, field, size, mtime) SELECT id, ?, size, mtime FROM files WHERE id = ?
    ON CONFLICT (file_id, field) DO UPDATE SET size = excluded.size, mtime = excluded.mtime`).run(field, id)
}

/** Saca un cambio (el valor nuevo es igual al de hoy). */
export function dropRow(db: Db, id: number, field: string) {
  db.prepare('DELETE FROM pending_changes WHERE file_id = ? AND field = ?').run(id, field)
  db.prepare('DELETE FROM pending_meta WHERE file_id = ? AND field = ?').run(id, field)
  db.prepare('DELETE FROM pending_base WHERE file_id = ? AND field = ?').run(id, field)
  db.prepare('DELETE FROM pending_nota WHERE file_id = ? AND field = ?').run(id, field)
}

/** Anota por qué no se pudo aplicar: el cambio sigue pendiente, pero aparte y con el motivo. */
export function markFailed(db: Db, cs: PendingChange[], error: string) {
  const st = db.prepare(`INSERT INTO pending_meta (file_id, field, error, error_at) SELECT file_id, field, ?, ? FROM pending_changes WHERE id = ?
    ON CONFLICT (file_id, field) DO UPDATE SET error = excluded.error, error_at = excluded.error_at`)
  const at = new Date().toISOString()
  for (const c of cs) st.run(error, at, c.id)
}


/** Lo anotado de cambios que ya no están pendientes (aplicados, descartados, de temas que se fueron) no sirve más. */
export function tidyMeta(db: Db) {
  db.exec('DELETE FROM pending_meta WHERE NOT EXISTS (SELECT 1 FROM pending_changes p WHERE p.file_id = pending_meta.file_id AND p.field = pending_meta.field)')
  db.exec('DELETE FROM pending_base WHERE NOT EXISTS (SELECT 1 FROM pending_changes p WHERE p.file_id = pending_base.file_id AND p.field = pending_base.field)')
  db.exec('DELETE FROM pending_nota WHERE NOT EXISTS (SELECT 1 FROM pending_changes p WHERE p.file_id = pending_nota.file_id AND p.field = pending_nota.field)')
}

/**
 * Los bytes de la tapa nueva de un cambio pendiente, para verla al lado de la que tiene en «Para aplicar» y elegir tema por tema
 * (el autor, 16/12: «los que ya tienen tapa es mejor que la que me proponen»). null si no es una tapa o ya no está guardada.
 */
export function tapaPendiente(db: Db, covers: CoverStore, id: number): Buffer | null {
  const r = db.prepare("SELECT after FROM pending_changes WHERE id = ? AND field IN ('cover', 'folderCover')").get(id) as { after: string | null } | undefined
  if (!r?.after) return null
  try {
    const v = JSON.parse(r.after) as { ref?: string; data?: string }
    return v.ref ? covers.get(v.ref) : v.data ? Buffer.from(v.data, 'base64') : null
  } catch { return null }
}
