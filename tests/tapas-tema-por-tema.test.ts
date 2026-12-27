// «Para aplicar», tema por tema (el autor, 16/12: «los que ya tienen tapa es mejor que la que me proponen y no puedo aplicar la del
// resto que sí está buena a los faltantes»): la tapa que tiene y la nueva se ven juntas, y cualquier cambio de una tanda se puede
// dejar como está en un tema solo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { CoverStore } from '@paila/core/coverstore'
import { tapaPendiente } from '@paila/core/changes-meta'

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })
// un JPG mínimo: lo justo para que imageInfo lo reconozca
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x10, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])

describe('la tapa nueva de un cambio pendiente', () => {
  it('se lee de lo guardado; lo que no es una tapa, null', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tapa-tema-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec('PRAGMA foreign_keys = OFF')
    const covers = new CoverStore(path.join(dir, 'tapas'))
    const valor = covers.refValue(JPG)
    db.prepare("INSERT INTO pending_changes (id, file_id, field, before, after, created_at) VALUES (1, 1, 'cover', NULL, ?, ''), (2, 1, 'title', 'a', 'b', '')").run(valor)
    expect([...tapaPendiente(db, covers, 1)!]).toEqual([...JPG])
    expect(tapaPendiente(db, covers, 2)).toBeNull()
    expect(tapaPendiente(db, covers, 99)).toBeNull()
  })
})

describe('la tabla de «Para aplicar»', () => {
  it('cada fila trae su «Dejar como está» (en las tapas, «Dejar la que tiene») que saca solo ese cambio, y las tapas se ven', () => {
    const fila = fs.readFileSync('apps/paila/ui/src/ChangesFila.tsx', 'utf8')
    expect(fila).toMatch(/<Tapa id=\{p\.fileId\}/)
    expect(fila).toMatch(/<TapaNueva id=\{p\.id\} \/>/)
    expect(fs.readFileSync('apps/paila/ui/src/AplicarAntes.tsx', 'utf8')).toMatch(/onDejar=\{\(\) => p\.onDescartar\(\[x\]\)\}/) // apretado, en tests/barra-aplica-lo-que-dice.test.tsx
  })
})
