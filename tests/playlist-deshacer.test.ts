// Deshacer «Sacar de la playlist» y «Limpiar playlist» (E211, ronda 2, 25/12). Lo que encontró la revisión: podía devolver el tema a
// OTRA playlist (SQLite le da a una nueva el número de la última borrada), con la playlist borrada quedaba «ya se deshizo» sin haber
// devuelto nada, pisaba lo reordenado después y, deshaciendo dos sacadas de la más vieja a la más nueva, dejaba un tema al final.
// Base inventada, sin archivos de música. El lugar de cada tema: core/playlist-reponer.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Playlists } from '@paila/core/playlists'
import { PlaylistOps } from '@paila/core/playlistops'
import { reponer } from '@paila/core/playlist-reponer'

let dir: string, db: Db, pl: Playlists, ops: PlaylistOps, ids: number[]
const tema = (rel: string, title: string, kbps = 320) => Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration, kbps) VALUES (1, ?, 1, 1, 'musica', 'mp3', 'La Banda', ?, 200, ?)").run(rel, title, kbps).lastInsertRowid)
const nombre = (i: number) => (db.prepare('SELECT rel_path AS r FROM files WHERE id = ?').get(i) as { r: string }).r.replace('.mp3', '')
const ver = (l: number) => pl.trackIds(l).map(nombre).join('')
const entrada = (id: number) => ops.entries().find((e) => e.id === id)!
/** Pasa un rato: cada playlist y cada anotación llevan su hora. */
const pasa = () => { vi.setSystemTime(Date.now() + 60_000) }
const [A, B, C, D, E] = [0, 1, 2, 3, 4]
/** Una playlist con ABCDE. */
const nueva = (n = 'P') => { const l = pl.create(n); pl.addTracks(l, ids); pasa(); return l }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-25T10:00:00Z'))
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-deshacer-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  ids = ['A', 'B', 'C', 'D', 'E'].map((t) => tema(`${t}.mp3`, `Tema ${t}`))
  pl = new Playlists(db, () => null); ops = new PlaylistOps(db, pl)
})
afterEach(() => { vi.useRealTimers(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('deshacer «Sacar de la playlist»', () => {
  it('nunca devuelve el tema a otra playlist que quedó con el mismo número', () => {
    const vieja = nueva('Vieja'), s = ops.sacar(vieja, [ids[B]]).batchId!
    pasa(); const borrado = ops.remove(vieja)!; pasa()
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E], ids[D]]); pasa()
    expect(otra).toBe(vieja) // el caso: SQLite reusó el número
    // no manda a deshacer el borrado: con «Nueva» en su lugar, ese borrado tampoco se puede deshacer
    expect(entrada(s)).toMatchObject({ canUndo: false, undone: false, whyNot: 'No se puede deshacer mientras exista la playlist «Nueva», que se creó después y quedó en su lugar.' })
    expect(entrada(borrado).whyNot).toBe(entrada(s).whyNot)
    expect([ops.undo(s), ops.undo(borrado), ver(otra), entrada(s).undone]).toEqual([0, 0, 'ED', false])
    // y es cierto lo que dice: sin «Nueva», se deshace el borrado y después la sacada
    pasa(); pl.remove(otra)
    expect([entrada(borrado).canUndo, ops.undo(borrado), entrada(s).canUndo, ops.undo(s), ver(vieja)]).toEqual([true, 1, true, 1, 'ABCDE'])
  })

  it('con la playlist borrada no se marca como deshecho: cuando la playlist vuelve, se puede deshacer', () => {
    const l = nueva(), s = ops.sacar(l, [ids[B]]).batchId!
    pasa(); const borrado = ops.remove(l)!
    expect([ops.undo(s), entrada(s).undone, entrada(s).canUndo, entrada(s).whyNot]).toEqual([0, false, false, 'Esa playlist ya no existe. Si la borraste, deshacé primero el borrado.'])
    pasa(); ops.undo(borrado)
    expect([ver(l), entrada(s).canUndo, entrada(s).whyNot]).toEqual(['ACDE', true, null])
    expect([ops.undo(s), ver(l), entrada(s).undone]).toEqual([1, 'ABCDE', true])
  })

  it('dos sacadas, deshechas en cualquier orden, dejan la lista como estaba', () => {
    for (const [primero, segundo] of [[B, C], [C, B], [A, B], [B, A], [D, E], [E, D]]) for (const alReves of [false, true]) {
      const l = nueva(), s1 = ops.sacar(l, [ids[primero]]).batchId!, s2 = ops.sacar(l, [ids[segundo]]).batchId!
      for (const s of alReves ? [s2, s1] : [s1, s2]) { pasa(); ops.undo(s) }
      expect([nombre(ids[primero]), nombre(ids[segundo]), alReves, ver(l)]).toEqual([nombre(ids[primero]), nombre(ids[segundo]), alReves, 'ABCDE'])
    }
  })

  it('no pisa lo que se reordenó después: el tema vuelve al lado del vecino que tenía', () => {
    const l = nueva(), s = ops.sacar(l, [ids[B]]).batchId!
    pl.moveTrack(l, ids[E], 0); pl.moveTrack(l, ids[A], 3)
    expect(ver(l)).toBe('ECDA')
    expect([ops.undo(s), ver(l)]).toEqual([1, 'ECDAB'])
  })

  it('lo que se agregó después queda donde está, y el primero de la lista vuelve a ser el primero', () => {
    const l = nueva(), s = ops.sacar(l, [ids[A], ids[C]]).batchId!, x = tema('X.mp3', 'Tema X')
    pl.addTracks(l, [x]); pl.moveTrack(l, x, 1)
    expect(ver(l)).toBe('BXDE')
    expect([ops.undo(s), ver(l)]).toEqual([2, 'ABCXDE'])
  })

  it('una anotación de antes (sin la fecha de la playlist) se deshace igual, y tampoco va a una playlist creada después', () => {
    const sinFecha = (id: number) => { const d = JSON.parse((db.prepare('SELECT data FROM playlist_ops WHERE id = ?').get(id) as { data: string }).data); delete d.creada; db.prepare('UPDATE playlist_ops SET data = ? WHERE id = ?').run(JSON.stringify(d), id) }
    const l = nueva(), s = ops.sacar(l, [ids[B]]).batchId!
    sinFecha(s)
    expect([entrada(s).canUndo, ops.undo(s), ver(l)]).toEqual([true, 1, 'ABCDE'])
    const s2 = ops.sacar(l, [ids[C]]).batchId!
    sinFecha(s2); pasa(); ops.remove(l); pasa()
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]])
    expect([otra, entrada(s2).canUndo, ops.undo(s2), ver(otra)]).toEqual([l, false, 0, 'E'])
  })

  it('de una playlist automática no se saca nada ni se anota', () => {
    const auto = pl.create('Auto', 'smart', null, {})
    expect(pl.trackIds(auto).length).toBeGreaterThan(0)
    expect([ops.sacar(auto, pl.trackIds(auto).slice(0, 1)), ops.entries()]).toEqual([{ batchId: null, removed: 0 }, []])
  })
})

describe('«Limpiar playlist» usa el mismo deshacer', () => {
  it('no pisa lo reordenado después ni va a otra playlist con el mismo número', () => {
    const peor = tema('Bpeor.mp3', 'Tema B', 128), l = pl.create('P')
    pl.addTracks(l, [ids[A], ids[B], peor, ids[C]]); pasa()
    const p = ops.previewClean(l)
    expect(p.groups.map((g) => [g.keep.id, g.drop.map((d) => d.id)])).toEqual([[ids[B], [peor]]])
    const c = ops.clean(l, [peor]).batchId!
    // guarda cuál playlist era (número y fecha de creación), como «Sacar»
    expect(JSON.parse((db.prepare('SELECT data FROM playlist_ops WHERE id = ?').get(c) as { data: string }).data)).toMatchObject({ playlistId: l, creada: (db.prepare('SELECT created_at AS c FROM playlists WHERE id = ?').get(l) as { c: string }).c })
    pl.moveTrack(l, ids[C], 0)
    expect(ver(l)).toBe('CAB')
    expect([ops.undo(c), ver(l)]).toEqual([1, 'CABBpeor'])
    const c2 = ops.clean(l, [peor]).batchId!
    pasa(); ops.remove(l); pasa()
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]])
    expect([otra, entrada(c2).canUndo, ops.undo(c2), ver(otra), entrada(c2).undone]).toEqual([l, false, 0, 'E', false])
  })
})

describe('deshacer un borrado o una fusión cuando otra playlist quedó con ese número', () => {
  it('el borrado no mete sus temas en la otra, y no queda como deshecho', () => {
    const vieja = nueva('Vieja'), borrado = ops.remove(vieja)!
    pasa(); const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]]); pasa()
    expect(otra).toBe(vieja)
    expect(entrada(borrado)).toMatchObject({ canUndo: false, whyNot: 'No se puede deshacer mientras exista la playlist «Nueva», que se creó después y quedó en su lugar.' })
    expect([ops.undo(borrado), ver(otra), entrada(borrado).undone]).toEqual([0, 'E', false])
  })

  it('la fusión no borra la otra', () => {
    const a = nueva('Una'), b = pl.create('Dos'); pl.addTracks(b, [ids[A]]); pasa()
    const f = ops.merge([a, b], 'Juntas', false)
    pasa(); ops.remove(f.id); pasa()
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]]); pasa()
    expect(otra).toBe(f.id)
    ops.undo(f.batchId)
    expect([ver(otra), (db.prepare('SELECT name FROM playlists WHERE id = ?').get(otra) as { name: string } | undefined)?.name]).toEqual(['E', 'Nueva'])
  })
})

describe('deshacer un borrado o una fusión de varias playlists, con el número de UNA de ellas en otra', () => {
  const arbol = () => (db.prepare('SELECT id, name, parent_id AS p FROM playlists ORDER BY id').all() as { id: number; name: string; p: number | null }[]).map((x) => `${x.name}${x.p != null ? `<${x.p}` : ''}`).join(' ')

  it('la fusión no se deshace a medias: no toca nada, no queda como deshecha y dice por qué; sin la otra, vuelven todas', () => {
    const una = nueva('Una'), dos = pl.create('Dos'); pl.addTracks(dos, [ids[A], ids[B]]); pasa()
    const f = ops.merge([una, dos], 'Juntas', true)
    pasa(); ops.remove(f.id); pasa() // no queda ninguna: la próxima se lleva el número de «Una»
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]]); pasa()
    expect(otra).toBe(una)
    expect(entrada(f.batchId)).toMatchObject({ canUndo: false, undone: false, whyNot: 'No se puede deshacer mientras exista la playlist «Nueva», que se creó después y quedó en su lugar.' })
    expect([ops.undo(f.batchId), arbol(), ver(otra), entrada(f.batchId).undone]).toEqual([0, 'Nueva', 'E', false])
    pasa(); pl.remove(otra)
    expect([ops.undo(f.batchId), arbol(), ver(una), ver(dos)]).toEqual([2, 'Una Dos', 'ABCDE', 'AB'])
  })

  it('el borrado de una carpeta tampoco: lo de adentro no queda colgado de la playlist que tiene el número de la carpeta', () => {
    const base = nueva('Base'), carpeta = pl.create('Carpeta', 'folder'), a = pl.create('Adentro 1', 'list', carpeta), b = pl.create('Adentro 2', 'list', carpeta)
    pl.addTracks(a, [ids[A], ids[B]]); pl.addTracks(b, [ids[C]]); pasa()
    const borrado = ops.remove(carpeta)!; pasa() // se van la carpeta y las dos de adentro: la próxima se lleva el número de la carpeta
    const otra = pl.create('Nueva'); pl.addTracks(otra, [ids[E]]); pasa()
    expect(otra).toBe(carpeta)
    expect(entrada(borrado)).toMatchObject({ canUndo: false, whyNot: 'No se puede deshacer mientras exista la playlist «Nueva», que se creó después y quedó en su lugar.' })
    expect([ops.undo(borrado), arbol(), ver(otra), entrada(borrado).undone]).toEqual([0, 'Base Nueva', 'E', false])
    pasa(); pl.remove(otra)
    expect([ops.undo(borrado), arbol(), ver(a), ver(b), ver(base)]).toEqual([3, `Base Carpeta Adentro 1<${carpeta} Adentro 2<${carpeta}`, 'AB', 'C', 'ABCDE'])
  })

  const sinPadre = (id: number) => { const d = JSON.parse((db.prepare('SELECT data FROM playlist_ops WHERE id = ?').get(id) as { data: string }).data); for (const l of d.removedLists) delete l.padre; db.prepare('UPDATE playlist_ops SET data = ? WHERE id = ?').run(JSON.stringify(d), id) }

  it('una playlist borrada no vuelve adentro de otra (playlist o carpeta) que quedó con el número de su carpeta: queda suelta, también con una anotación de antes', () => {
    for (const deAntes of [false, true]) for (const tipo of ['list', 'folder'] as const) {
      const carpeta = pl.create('Carpeta', 'folder'), x = pl.create('Adentro', 'list', carpeta); pl.addTracks(x, [ids[A]]); pasa()
      const b1 = ops.remove(x)!; pasa()
      if (deAntes) sinPadre(b1)
      ops.remove(carpeta); pasa()
      const otra = pl.create('Nueva', tipo); pasa()
      expect(otra).toBe(carpeta)
      expect([deAntes, tipo, ops.undo(b1), arbol()]).toEqual([deAntes, tipo, 1, 'Nueva Adentro'])
      pl.remove(otra); pl.remove(x); pasa()
    }
  })

  it('ni adentro de una más vieja que volvió con ese número (por eso se guarda la fecha de la carpeta, y se mira que sea una carpeta)', () => {
    for (const [tipo, deAntes] of [['folder', false], ['list', true]] as const) {
      const vieja = pl.create('Vieja', tipo); pasa()
      const bVieja = ops.remove(vieja)!; pasa()
      const carpeta = pl.create('Carpeta', 'folder'), x = pl.create('Adentro', 'list', carpeta); pasa()
      expect(carpeta).toBe(vieja)
      const bX = ops.remove(x)!; pasa()
      if (deAntes) sinPadre(bX)
      ops.remove(carpeta); pasa()
      expect(ops.undo(bVieja)).toBe(1) // vuelve «Vieja», con el número que después tuvo la carpeta
      expect([tipo, ops.undo(bX), arbol()]).toEqual([tipo, 1, 'Vieja Adentro'])
      pl.remove(vieja); pl.remove(x); pasa()
    }
  })

  it('y si la carpeta sigue siendo esa, vuelve adentro', () => {
    const carpeta = pl.create('Carpeta', 'folder'), x = pl.create('Adentro', 'list', carpeta); pasa()
    const b = ops.remove(x)!; pasa()
    expect([ops.undo(b), arbol()]).toEqual([1, `Carpeta Adentro<${carpeta}`])
  })
})

describe('reponer, suelto', () => {
  it('sin vecinos que queden va al final; lo que ya está no se repite', () => {
    expect(reponer([9, 8], [1, 2, 3], [2])).toEqual([9, 8, 2])
    expect(reponer([1, 2, 3], [1, 2, 3], [2])).toEqual([1, 2, 3])
    expect(reponer([1, 4], [1, 2, 3, 4], [3, 2])).toEqual([1, 2, 3, 4])
  })

  it('una sacada que dejó la lista vacía: deshechas de la más vieja a la más nueva, queda como estaba', () => {
    // 1234 → se sacan 2 y 4 → se sacan 1 y 3 (vacía) → vuelve la primera y después la segunda
    const medio = reponer([], [1, 2, 3, 4], [2, 4], [[1, 3]])
    expect([medio, reponer(medio, [1, 3], [1, 3], [[1, 2, 3, 4]])]).toEqual([[2, 4], [1, 2, 3, 4]])
    const l = nueva(), s1 = ops.sacar(l, [ids[B], ids[D]]).batchId!, s2 = ops.sacar(l, [ids[A], ids[C], ids[E]]).batchId!
    expect(ver(l)).toBe('')
    ops.undo(s1); ops.undo(s2)
    expect(ver(l)).toBe('ABCDE')
  })
})
