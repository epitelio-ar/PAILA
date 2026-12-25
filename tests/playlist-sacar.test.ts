// Sacar temas de una playlist se puede deshacer (E211, 25/12): era lo único de las playlists que no quedaba en el Historial. Acá, con el
// pedido de verdad de la pantalla (electron/ipc/playlists.ts, «pl:remove») y una base inventada, sin Electron ni archivos de música:
// queda anotado, el Historial lo deshace y, si una PAILA anterior abre la base, lee esa anotación como una limpieza y la deshace igual.
// El motor (core/playlistops.ts, `sacar`), con el orden y lo agregado después: tests/playlistops.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Playlists } from '@paila/core/playlists'
import { PlaylistOps } from '@paila/core/playlistops'
import type { Ctx } from '../apps/paila/electron/context'

const h = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('electron', () => ({ app: { getPath: () => '', getVersion: () => '0', once: () => {}, on: () => {}, isPackaged: false }, dialog: {}, shell: {}, ipcMain: { handle: () => {}, on: () => {} } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { h.pedidos.set(n, f) } }))
const { registerPlaylists } = await import('../apps/paila/electron/ipc/playlists')

describe('sacar temas de una playlist, desde el pedido de la pantalla', () => {
  let dir: string, db: Db, pl: Playlists, ops: PlaylistOps, ids: number[], lista: number
  const pedir = <T,>(n: string, ...a: unknown[]) => Promise.resolve(h.pedidos.get(n)!(null, ...a)) as Promise<T>
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-sacar-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    ids = ['Uno', 'Dos', 'Tres', 'Cuatro'].map((t) => Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, 1, 1, 'musica', 'mp3', 'La Banda', ?, 200)").run(`${t}.mp3`, t).lastInsertRowid))
    pl = new Playlists(db, () => null); ops = new PlaylistOps(db, pl)
    h.pedidos.clear()
    registerPlaylists({ lib: { db }, playlists: pl, playlistOps: ops, improver: {}, exporter: {}, rekordbox: {}, win: () => null } as unknown as Ctx)
    lista = pl.create('Para el sábado')
    pl.addTracks(lista, ids)
  })
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('queda en el Historial y deshacer los devuelve a su lugar', async () => {
    await pedir('pl:remove', lista, [ids[1], ids[3]])
    expect(await pedir('pl:tracks', lista)).toEqual([ids[0], ids[2]])
    const [e] = ops.entries()
    expect(e).toMatchObject({ kind: 'listas', files: 2, summary: 'De la playlist «Para el sábado» sacaste 2 temas', canUndo: true })
    expect(ops.detail(e.id).map((r) => [r.rel, r.what])).toEqual([['Dos.mp3', 'Sacado a mano'], ['Cuatro.mp3', 'Sacado a mano']])
    expect(ops.undo(e.id)).toBe(2)
    expect(await pedir('pl:tracks', lista)).toEqual(ids)
  })

  it('sacar lo que no está no deja nada anotado', async () => {
    await pedir('pl:remove', lista, [ids[0]])
    await pedir('pl:remove', lista, [ids[0]])
    expect(ops.entries()).toHaveLength(1)
  })

  it('lo anotado es una limpieza con otro porqué: una PAILA anterior lo lee y lo deshace', async () => {
    await pedir('pl:remove', lista, [ids[2]])
    const fila = db.prepare('SELECT kind, data FROM playlist_ops').get() as { kind: string; data: string }
    // los mismos campos que usa la 1.1.14 para mostrar y deshacer una limpieza (type, playlistId, playlistName, order, removed[].fileId/why/keptId)
    expect(fila.kind).toBe('clean')
    expect(JSON.parse(fila.data)).toEqual({ type: 'clean', playlistId: lista, playlistName: 'Para el sábado', creada: expect.any(String), order: ids, removed: [{ fileId: ids[2], why: 'aMano', keptId: null }] })
  })
})
