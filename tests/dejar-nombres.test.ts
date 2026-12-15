// «Dejar como está» en Nombres y tags (`tidy:keep`, core/estado-dejar.ts `dejarNombres`): decirle que no a un nombre propuesto
// para un tema que no tiene (o que dice «[unknown]») no lo esconde: sigue apareciendo en «¿De quién es?» y en el estado de la
// colección. Repaso del 15/12: «la reina momo», «Ryuichi RIP», «56. Italy» y los vinilos «Unknown Artist» quedaron dejados el
// 05/12 y no salían en ningún lado. Dejar un nombre que el tema ya tenía sigue valiendo para todo PAILA.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { dejadosDe, dejarComoEsta, dejarNombres, listaDejados } from '@paila/core/estado-dejar'
import { nombres } from '@paila/core/estado-grupos'

let dir: string
let db: Db
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-dejar-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  for (let id = 1; id <= 5; id++) db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (?, 1, ?, 10, 1, 'musica', 'mp3')").run(id, `${id}.mp3`)
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('dejar como está en Nombres', () => {
  it('un no a un nombre para un tema sin nombre no lo deja', () => {
    dejarNombres(db, [{ id: 1, from: null }, { id: 2, from: '' }, { id: 3, from: '[unknown]' }, { id: 3, from: 'I Wish' }])
    expect([...dejadosDe(db, 'nombres')]).toEqual([])
  })
  it('dejar el nombre que ya tenía sí lo deja', () => {
    dejarNombres(db, [{ id: 4, from: 'Soda Stereo' }, { id: 4, from: 'Persiana americana' }])
    expect([...dejadosDe(db, 'nombres')]).toEqual([4])
  })
  it('«Dejar como está» en «¿De quién es?» sigue dejándolo (lo dice la persona, sobre el tema entero)', () => {
    dejarComoEsta(db, 'nombres', [5])
    expect([...dejadosDe(db, 'nombres')].sort()).toEqual([4, 5])
  })
  it('la lista de dejados: cada uno con su nombre (o el del archivo si es relleno) y su carpeta, para volverlo de a uno (E49)', () => {
    db.prepare("UPDATE files SET artist = 'Soda Stereo', title = 'Persiana americana', rel_path = 'Rock/Soda/4.mp3' WHERE id = 4").run()
    db.prepare("UPDATE files SET artist = '[unknown]', title = 'x', rel_path = 'Sueltos/Ryuichi RIP.mp3' WHERE id = 5").run()
    const l = listaDejados(db, 'nombres')
    expect(l.map((f) => f.texto).sort()).toEqual(['Ryuichi RIP.mp3', 'Soda Stereo - Persiana americana'])
    expect(l.find((f) => f.ids[0] === 4)?.detalle).toBe('Rock/Soda')
    // en Inicio, el número y la lista salen de lo mismo: solo los dejados que contarían (el 4 ya tiene un nombre que sirve)
    const c = nombres(db, dejadosDe(db, 'nombres'))
    expect(c.dejados).toBe(1)
    expect(c.dejadas?.map((f) => [f.ids[0], f.texto])).toEqual([[5, 'Ryuichi RIP.mp3']])
    dejarComoEsta(db, 'nombres', [5], false)
    expect(listaDejados(db, 'nombres').map((f) => f.ids[0])).toEqual([4])
    expect(nombres(db, dejadosDe(db, 'nombres')).filas.map((f) => f.texto)).toContain('Ryuichi RIP.mp3')
    expect(() => listaDejados(db, 'otra' as never)).toThrow()
  })
  it('volver todos', () => {
    dejarNombres(db, [], true)
    expect(dejadosDe(db, 'nombres').size).toBe(0)
  })
})
