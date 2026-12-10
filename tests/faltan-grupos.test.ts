// Lo que falta, con su lista (el autor, 09/12; core/faltan-grupos.ts): "de Fiesta te faltan 2", "de Signos te faltan 2 temas". Solo
// de lo que pediste: sin listas traídas ni discos para completar, nada. Lo que tenés no falta; una lista deshecha, tampoco; lo que
// llegó, se ignoró o se reemplazó, tampoco.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { Wanted } from '@paila/core/wanted'
import { discosQueFaltan, faltanPorGrupo, listasQueFaltan } from '@paila/core/faltan-grupos'

describe('lo que falta, por lista y por disco', () => {
  let dir: string, db: Db, wanted: Wanted, req: Requests
  const tema = (position: number, artist: string, title: string, fileId: number | null) =>
    ({ position, artist, title, album: null, duration: 200, isrc: null, kind: fileId ? 'exacto' as const : 'none' as const, why: '', decision: null, fileId })
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-faltan-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    wanted = new Wanted(db)
    req = new Requests(db, new Playlists(db, () => null), wanted, () => null)
  })
  afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('sin listas traídas ni discos para completar, nunca "te faltan"', () => {
    expect(faltanPorGrupo(db, req)).toEqual([])
  })

  it('de una lista traída, solo lo que no tenés; una deshecha, nada', () => {
    const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, 'M/Soda - Ella.mp3', 1000, 1, 'musica', 'mp3', 'Soda Stereo', 'Ella', 200)").run().lastInsertRowid)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', 'A')").run(id)
    const fiesta = req.create({ name: 'Fiesta', source: 'Playlist de Deezer', items: [tema(1, 'Soda Stereo', 'Ella', id), tema(2, 'Damas Gratis', 'Solo aspirina', null), tema(3, 'Pibes Chorros', 'Que calor', null)] })
    const vieja = req.create({ name: 'Vieja', source: 'Texto', items: [tema(1, 'Virus', 'Wadu Wadu', null)] })
    req.undo(vieja.id)
    const l = listasQueFaltan(req)
    expect(l.map((g) => [g.nombre, g.playlistId, g.temas.map((t) => t.title)])).toEqual([['Fiesta', fiesta.playlistId, ['Solo aspirina', 'Que calor']]])
    expect(l[0]).toMatchObject({ tipo: 'lista', clave: `lista:${fiesta.id}`, artista: null })
  })

  it('de un disco que pediste completar, lo pendiente o pedido; no lo que llegó o ignoraste', () => {
    wanted.addMissing('Soda Stereo', 'Profugos', null, 'Signos')
    wanted.addMissing('Soda Stereo', 'Sobredosis de TV', null, 'Signos')
    const llego = wanted.addMissing('Soda Stereo', 'Signos', null, 'Signos')
    wanted.addMissing('Soda Stereo', 'Cuando Pase el Temblor', null, 'Nada Personal')
    const ignorado = wanted.addMissing('Virus', 'Pronta Entrega', null, 'Relax')
    db.prepare("UPDATE wanted SET status = 'llego' WHERE id = ?").run(Number(llego.slice(1)))
    db.prepare("UPDATE wanted SET status = 'ignorar' WHERE id = ?").run(Number(ignorado.slice(1)))
    wanted.addMissing('Duki', 'Suelto', null, null) // un tema que falta sin disco: no es de un disco para completar
    const d = discosQueFaltan(db)
    expect(d.map((g) => [g.artista, g.nombre, g.temas.map((t) => t.title)])).toEqual([['Soda Stereo', 'Nada Personal', ['Cuando Pase el Temblor']], ['Soda Stereo', 'Signos', ['Profugos', 'Sobredosis de TV']]])
    expect(d[1]).toMatchObject({ tipo: 'disco', playlistId: null })
    expect(faltanPorGrupo(db, req).map((g) => g.tipo)).toEqual(['lista', 'disco', 'disco'])
  })

  it('un solo número: si «Discos completos» tiene la lista de ese disco, lo que falta es lo que dice esa lista (auditoría del 09/12)', () => {
    const falta = (title: string) => ({ disc: 1, pos: 1, title, artist: '', length: null })
    // Signos: hoy el disco dice que falta uno solo (el otro anotado ya no: otra edición, o ya lo tenés con otro nombre)
    const signos = { artist: 'Soda Stereo', album: 'Signos', status: 'faltan' as const, missing: [falta('Prófugos')] }
    // Nada Personal: hoy está completo. No aparece, aunque quede un tema anotado
    const nada = { artist: 'Soda Stereo', album: 'Nada Personal', status: 'completo' as const, missing: [] }
    const d = discosQueFaltan(db, [signos, nada])
    expect(d.map((g) => [g.nombre, g.temas.map((t) => `${t.artist} - ${t.title}`), g.anotadosDeMas ?? false])).toEqual([['Signos', ['Soda Stereo - Prófugos'], true]])
    // el mismo número que muestra Discos y tapas para ese disco
    expect(d[0].temas.length).toBe(signos.missing.length)
    // un disco sin lista con qué comparar (no se buscó, falta elegir edición): vale lo anotado
    const sinLista = discosQueFaltan(db, [{ ...signos, status: 'sin_buscar', missing: [] }, { ...nada, status: 'elegir' }])
    expect(sinLista.map((g) => [g.nombre, g.temas.length])).toEqual([['Nada Personal', 1], ['Signos', 2]])
    // lo que ignoraste a mano no se vuelve a pedir, aunque el disco lo siga listando
    wanted.addMissing('Soda Stereo', 'En Camino', null, 'Signos')
    db.prepare("UPDATE wanted SET status = 'ignorar' WHERE title = 'En Camino'").run()
    expect(discosQueFaltan(db, [{ ...signos, missing: [falta('Prófugos'), falta('En camino')] }])[1].temas.map((t) => t.title)).toEqual(['Prófugos'])
    db.prepare("DELETE FROM wanted WHERE title = 'En Camino'").run()
    // dos discos con el mismo nombre: se toma el del artista; si no se sabe cuál, vale lo anotado
    const otro = { artist: 'Otra Banda', album: 'Signos', status: 'completo' as const, missing: [] }
    expect(discosQueFaltan(db, [otro, signos]).find((g) => g.nombre === 'Signos')!.temas.length).toBe(1)
    expect(faltanPorGrupo(db, req, [signos, nada]).map((g) => g.tipo)).toEqual(['lista', 'disco'])
  })

  it('"Los dos": la versión que pediste aparece con su lista, marcada, y NAPIA no la saltea aunque tengas la tuya', () => {
    const vivo = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, 'M/Virus - Wadu Wadu (en vivo).mp3', 1000, 1, 'musica', 'mp3', 'Virus', 'Wadu Wadu (en vivo)', 200)").run().lastInsertRowid)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', 'A')").run(vivo)
    const r = req.create({ name: 'Ochentas', source: 'Texto', items: [{ ...tema(1, 'Virus', 'Wadu Wadu', vivo), kind: 'version' as const }, tema(2, 'Los Prisioneros', 'Tren al Sur', null)] })
    req.decide(req.detail(r.id)!.items[0].id, 'ambos')
    const g = listasQueFaltan(req).find((x) => x.clave === `lista:${r.id}`)!
    expect(g.temas).toEqual([{ artist: 'Virus', title: 'Wadu Wadu', album: null, duration: 200, version: true }, { artist: 'Los Prisioneros', title: 'Tren al Sur', album: null, duration: 200 }])
    // "Bajar con NAPIA" de esa lista: la versión pedida va, marcada como otra versión (NAPIA saltea lo que ya tenés)
    const csv = wanted.export('napia-csv', undefined, { playlistId: r.playlistId, que: 'faltan' }).text.split(/\r?\n/)
    expect(csv[0]).toContain('Other Version')
    expect(csv.find((l) => l.startsWith('Virus,Wadu Wadu'))).toMatch(/,yes$/)
    expect(csv.find((l) => l.startsWith('Los Prisioneros,Tren al Sur'))).not.toMatch(/,yes$/)
  })
})
