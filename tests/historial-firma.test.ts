// La firma del Historial (core/history-firma.ts): no cambia con escrituras que el Historial no muestra (análisis, ajustes), sí con
// lo que PAILA hizo y con deshacer. Antes se rearmaba con cualquier escritura: 333 veces en un día, hasta 0,7 s cada una (17/12).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { consultaFirma } from '@paila/core/history-firma'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-firma-'))
const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la firma del Historial', () => {
  it('cambia con lo que hizo PAILA y con deshacer, y no con lo demás', () => {
    const db = lib.db, firma = consultaFirma(db)
    db.exec('PRAGMA foreign_keys = OFF') // solo las filas que hacen falta, sin armar discos ni volúmenes
    db.prepare(`INSERT INTO roots (volume_id, rel_path, added_at) VALUES ('v', 'm', '2026-12-18')`).run()
    const root = (db.prepare('SELECT id FROM roots').get() as { id: number }).id
    db.prepare(`INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (?, 'a.mp3', 1, 1, 'musica', 'mp3')`).run(root)
    const file = (db.prepare('SELECT id FROM files').get() as { id: number }).id
    const f0 = firma()
    db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('algo', 'x')`).run()
    expect(firma()).toBe(f0)
    db.prepare(`INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at) VALUES (1, ?, 'a.mp3', 'title', 'a', 'b', '2026-12-18')`).run(file)
    const f1 = firma()
    expect(f1).not.toBe(f0)
    db.prepare(`UPDATE journal SET undone_at = '2026-12-18'`).run()
    expect(firma()).not.toBe(f1)
  })
})
