// «12 temas nuevos para ordenar» (M11, core/ordenar-nuevos.ts): cuenta lo que llegó desde la última vez que ordenaste, sin marca
// no avisa, lo que está en la papelera o desaparecido no cuenta, y aplicar o quedar al día lo vuelve a cero.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { marcarOrdenado, revisionAlDia, temasNuevos } from '@paila/core/ordenar-nuevos'
import type { RevisionOrdenar } from '@paila/shared/types'

let dir: string
let db: Db
let n = 1
const tema = (kind = 'musica') => db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (?, 1, ?, 10, 1, ?, 'mp3', 'A', 'B')").run(n, `${n++}.mp3`, kind)

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-nuevos-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('temas nuevos para ordenar', () => {
  it('antes de ordenar por primera vez no avisa nada', () => {
    tema(); tema(); tema()
    expect(temasNuevos(db)).toBe(0)
  })

  it('después de ordenar, cuenta solo los temas de música que llegaron', () => {
    marcarOrdenado(db)
    expect(temasNuevos(db)).toBe(0)
    tema(); tema(); tema('sample')
    expect(temasNuevos(db)).toBe(2)
  })

  it('lo que se mandó a la papelera o desapareció no cuenta', () => {
    const papelera = n; tema()
    const falta = n; tema()
    db.prepare("UPDATE files SET trashed_at = '2026-12-12' WHERE id = ?").run(papelera)
    db.prepare("UPDATE files SET missing_at = '2026-12-12' WHERE id = ?").run(falta)
    expect(temasNuevos(db)).toBe(2)
  })

  it('ordenar de nuevo lo vuelve a cero', () => {
    marcarOrdenado(db)
    expect(temasNuevos(db)).toBe(0)
  })

  it('Ordenar está al día solo sin cambios (tildados o no) ni preguntas', () => {
    const vacia = { grupos: { rep: [], nom: [], net: [], tap: [], mov: [] }, decidir: [] } as Pick<RevisionOrdenar, 'grupos' | 'decidir'>
    expect(revisionAlDia(vacia)).toBe(true)
    const destildado = { clave: 'k', fileId: 1, rel: '1.mp3', id: 1, campo: 'artist', antes: 'a', despues: 'b', on: false }
    expect(revisionAlDia({ ...vacia, grupos: { ...vacia.grupos, nom: [destildado] } })).toBe(false)
    expect(revisionAlDia({ ...vacia, decidir: [{ tipo: 'quien', clave: 'q', fileId: 1, rel: '1.mp3', sugerido: null }] })).toBe(false)
  })
})
