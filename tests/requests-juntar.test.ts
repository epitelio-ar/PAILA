// Las listas traídas repetidas se juntan en una (el autor, 09/12: "junta"; core/requests-juntar.ts). En el uso real del 24 y 25/10
// quedaron cinco «Fiesta 2026» sobre la misma playlist. Queda la más nueva, con lo que decidiste ("No es", "Los dos"), lo que
// llegó y lo anotado en las otras; los temas que solo estaban en otra se suman. La playlist y «Mejorar calidad» no se tocan. Se
// deshace desde el Historial y no se vuelve a juntar sola.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { Wanted } from '@paila/core/wanted'
import { deshacerJuntada, juntadaDetalle, juntadasHistorial, juntarRepetidas, repetidas } from '@paila/core/requests-juntar'
import { listasQueFaltan } from '@paila/core/faltan-grupos'

describe('juntar las listas repetidas', () => {
  let dir: string, db: Db, req: Requests
  const archivo = (artist: string, title: string) => {
    const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', ?, ?, 200)").run(`M/${artist} - ${title}.mp3`, artist, title).lastInsertRowid)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', 'A')").run(id)
    return id
  }
  const tema = (position: number, artist: string, title: string, fileId: number | null, kind: 'exacto' | 'version' | 'none' = fileId ? 'exacto' : 'none') =>
    ({ position, artist, title, album: null, duration: 200, isrc: null, kind, why: '', decision: null, fileId })
  /** Como antes del 25/10: otro pedido con la misma lista sobre la misma playlist (hoy "Traer una lista" ofrece actualizarla). */
  const otraVez = (de: number, cambiar: (db: Db, id: number) => void = () => {}) => {
    const id = Number(db.prepare("INSERT INTO requests (name, source, playlist_id, created_at) SELECT name, source, playlist_id, 'z' FROM requests WHERE id = ?").run(de).lastInsertRowid)
    db.prepare(`INSERT INTO request_items (request_id, position, artist, title, album, duration, isrc, kind, file_id, decision, why, wanted_id, wanted_created, arrived_at)
      SELECT ?, position, artist, title, album, duration, isrc, kind, file_id, decision, why, wanted_id, 0, arrived_at FROM request_items WHERE request_id = ?`).run(id, de)
    cambiar(db, id)
    return id
  }
  const item = (requestId: number, title: string) => db.prepare('SELECT * FROM request_items WHERE request_id = ? AND title = ?').get(requestId, title) as Record<string, unknown>
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-juntar-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    req = new Requests(db, new Playlists(db, () => null), new Wanted(db), () => null)
  })
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('queda la más nueva, con lo que decidiste y lo anotado en las otras; la playlist y «Mejorar calidad» no se tocan', () => {
    const ella = archivo('Soda Stereo', 'Ella'), vogue = archivo('Madonna', 'Vogue'), take = archivo('a-ha', 'Take on Me')
    const a = req.create({ name: 'Joda', source: 'Texto', items: [tema(1, 'Soda Stereo', 'Ella', ella), tema(2, 'Madonna', 'Vogue', vogue, 'version'), tema(3, 'Wham!', 'Wake Me Up', null), tema(4, 'a-ha', 'Take on Me', take, 'version')] })
    // en la segunda dijiste "No es" a a-ha y "sí" a Madonna; la tercera (la más nueva) volvió a emparejar sin decisiones
    const b = otraVez(a.id, (d, id) => {
      d.prepare("UPDATE request_items SET decision = 'no' WHERE request_id = ? AND title = 'Take on Me'").run(id)
      d.prepare("UPDATE request_items SET decision = 'si' WHERE request_id = ? AND title = 'Vogue'").run(id)
    })
    const c = otraVez(a.id, (d, id) => d.prepare("UPDATE request_items SET wanted_id = NULL WHERE request_id = ?").run(id))
    const playlist = db.prepare('SELECT file_id FROM playlist_items WHERE playlist_id = ? ORDER BY position').all(a.playlistId)
    const anotado = db.prepare('SELECT * FROM wanted ORDER BY id').all()
    expect(repetidas(db)).toEqual([[a.id, b, c]])

    expect(juntarRepetidas(db)).toBe(2)
    expect(req.list().map((r) => r.id)).toEqual([c])
    expect(item(c, 'Take on Me')).toMatchObject({ decision: 'no' })
    expect(item(c, 'Vogue')).toMatchObject({ decision: 'si', file_id: vogue })
    // lo anotado ("Wham! falta") sigue con su lista
    const wham = item(a.id, 'Wake Me Up').wanted_id
    expect(item(c, 'Wake Me Up')).toMatchObject({ wanted_id: wham, wanted_created: 1 })
    expect(listasQueFaltan(req).map((g) => [g.clave, g.temas.map((t) => t.title)])).toEqual([[`lista:${c}`, ['Wake Me Up', 'Take on Me']]]) // "No es" también falta, como antes
    expect(db.prepare('SELECT file_id FROM playlist_items WHERE playlist_id = ? ORDER BY position').all(a.playlistId)).toEqual(playlist)
    expect(db.prepare('SELECT * FROM wanted ORDER BY id').all()).toEqual(anotado)
    // no queda nada para juntar
    expect(repetidas(db)).toEqual([])
  })

  it('lo que estaba solo en una se suma al final; "Los dos" viaja con su versión pedida', () => {
    const ella = archivo('Soda Stereo', 'Ella')
    const a = req.create({ name: 'Joda', source: 'Texto', items: [tema(1, 'Soda Stereo', 'Ella', ella), tema(2, 'Virus', 'Wadu Wadu', null)] })
    req.decide(Number(item(a.id, 'Ella').id), 'ambos')
    const b = otraVez(a.id, (d, id) => {
      d.prepare("DELETE FROM request_items WHERE request_id = ? AND title = 'Wadu Wadu'").run(id)
      d.prepare("UPDATE request_items SET decision = NULL WHERE request_id = ?").run(id)
      d.prepare("DELETE FROM request_items WHERE request_id = ? AND id NOT IN (SELECT MIN(id) FROM request_items WHERE request_id = ? GROUP BY title)").run(id, id)
    })
    juntarRepetidas(db)
    const d = req.detail(b)!
    expect(d.items.map((i) => [i.title, i.decision, i.versionOf])).toEqual([['Ella', 'ambos', null], ['Ella', null, 1], ['Wadu Wadu', null, null]])
  })

  it('se deshace desde el Historial: cada lista vuelve a estar como antes, y no se vuelve a juntar sola', () => {
    const ella = archivo('Soda Stereo', 'Ella')
    const a = req.create({ name: 'Joda', source: 'Texto', items: [tema(1, 'Soda Stereo', 'Ella', ella), tema(2, 'Virus', 'Wadu Wadu', null)] })
    const b = otraVez(a.id, (d, id) => d.prepare("UPDATE request_items SET wanted_id = NULL WHERE request_id = ?").run(id))
    const antes = db.prepare('SELECT * FROM request_items ORDER BY id').all()
    juntarRepetidas(db)
    const [e] = juntadasHistorial(db)
    expect(e).toMatchObject({ summary: 'Juntó 1 lista repetida en «Joda»', canUndo: true })
    expect(juntadaDetalle(db, e.id).map((r) => r.what)).toContain('trae lo anotado')
    expect(deshacerJuntada(db, e.id)).toBe(1)
    expect(db.prepare('SELECT * FROM request_items ORDER BY id').all()).toEqual(antes)
    expect(req.list().map((r) => r.id)).toEqual([b, a.id])
    expect(juntarRepetidas(db)).toBe(0)
    expect(juntadasHistorial(db)[0]).toMatchObject({ undone: true, canUndo: false })
  })

  it('no junta listas de otra playlist (traídas aparte), deshechas ni de Rekordbox', () => {
    const a = req.create({ name: 'Joda', source: 'Texto', items: [tema(1, 'Virus', 'Wadu Wadu', null)] })
    req.create({ name: 'Joda', source: 'Texto', items: [tema(1, 'Virus', 'Wadu Wadu', null)] }) // «Joda (2)», aparte
    const d = otraVez(a.id)
    req.undo(d)
    expect(repetidas(db)).toEqual([])
  })
})
