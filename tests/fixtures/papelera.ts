// Una papelera de prueba armada a mano, sin ffmpeg (tests/papelera-vaciar*.test.ts): la base con su carpeta de música y los archivos
// en el disco, para ver qué dice «Vaciar papelera» (core/papelera-pierde.ts, @paila/shared/papelera-vaciar.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDb, type Db } from '@paila/core/db'
import { trashUsage } from '@paila/core/purge'
import { conPerdida } from '@paila/core/papelera-pierde'

export const AHORA = '2026-12-08T00:55:00.000Z'

export interface Papelera {
  db: Db; M: string; dir: string
  /** Las carpetas de música; la 2 (si se usa) puede estar desenchufada. */
  raices: { id: number; path: string; available: boolean; rules: { rel: string; kind: string }[] }[]
  roots: () => Papelera['raices']
  escribir: (rel: string, bytes?: number) => void
  tema: (rel: string, o?: { trashed?: boolean; missing?: boolean; md5?: string; root?: number; sinArchivo?: boolean }) => number
  reemplazo: (k: number, viejo: string, nuevo: string, batch: string | null) => void
  tanda: (b: number, temas: { rel: string; kept: number | null; md5?: string }[]) => void
  usage: () => ReturnType<typeof conPerdida>
  cerrar: () => void
}

export function papelera(): Papelera {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-vaciar-'))
  const M = path.join(dir, 'M'); fs.mkdirSync(M)
  const db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(AHORA)
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, '', ?)").run(AHORA)
  const raices: Papelera['raices'] = [{ id: 1, path: M, available: true, rules: [{ rel: '', kind: 'musica' }] }]
  const roots = () => raices
  const raizDe = (id: number) => raices.find((r) => r.id === id)?.path ?? M
  const escribir = (rel: string, bytes = 1000, root = 1) => { const a = path.join(raizDe(root), ...rel.split('/')); fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a, Buffer.alloc(bytes)) }
  let sig = 1
  const tema: Papelera['tema'] = (rel, o = {}) => {
    const id = sig++
    db.prepare('INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, trashed_at, missing_at) VALUES (?, ?, ?, 1000, 0, ?, ?, ?, ?)')
      .run(id, o.root ?? 1, rel, 'musica', path.posix.extname(rel).slice(1), o.trashed ? AHORA : null, o.missing ? AHORA : null)
    if (!o.trashed && !o.missing && !o.sinArchivo) escribir(rel, 1000, o.root ?? 1)
    // la huella, vigente: del mismo tamaño y fecha que el archivo
    if (o.md5) db.prepare('INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, audio_md5, audio_size, audio_mtime) VALUES (?, 1, 1000, 0, ?, ?, 1000, 0)').run(id, AHORA, o.md5)
    return id
  }
  const reemplazo: Papelera['reemplazo'] = (k, viejo, nuevo, batch) => {
    const id = tema(nuevo)
    const trashRel = `_PAILA/papelera/2026-12-01_10-00-${String(k % 60).padStart(2, '0')}_reemplazo-${k}_ab${k}c/${viejo}`
    escribir(trashRel)
    db.prepare('INSERT INTO replacements (id, file_id, old_row, old_trash_rel, new_rel, created_at, batch) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(k, id, JSON.stringify({ rel_path: viejo }), trashRel, nuevo, AHORA, batch)
  }
  const tanda: Papelera['tanda'] = (b, temas) => {
    const carpeta = `2026-12-02_10-00-0${b}_tanda-${b}_zz${b}z`
    for (const t of temas) {
      const trashRel = `_PAILA/papelera/${carpeta}/${t.rel}`
      const id = tema(trashRel, { trashed: true, md5: t.md5 })
      escribir(trashRel)
      db.prepare('INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, kept_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(b, id, t.rel, trashRel, 'Duplicados', t.kept, AHORA)
    }
  }
  return {
    db, M, dir, raices, roots, escribir: (rel, bytes) => escribir(rel, bytes), tema, reemplazo, tanda,
    usage: () => conPerdida(db, trashUsage(db, roots), roots),
    cerrar: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
}
