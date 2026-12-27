// «Deshacer», en la ventana de limpiar una playlist, deshace ESA limpieza (E121). Buscaba el último cambio de listas del Historial: si
// después de limpiar se había sacado, fusionado o borrado otra playlist, deshacía eso y decía que la playlist estaba como antes. Acá
// se dibuja la ventana de verdad y se aprietan sus botones, con las playlists y el Historial de verdad sobre una base en memoria.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PlaylistNode } from '@paila/shared/types'
import { openDb, type Db } from '@paila/core/db'
import { History, type HistoryDeps } from '@paila/core/history'
import { PlaylistOps } from '@paila/core/playlistops'
import { Playlists } from '@paila/core/playlists'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const { CleanModal } = await import('../apps/paila/ui/src/PlaylistTools')

let db: Db, playlists: Playlists, ops: PlaylistOps, fiesta: number, otra: number
beforeEach(() => {
  db = openDb(':memory:')
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const tema = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, kbps, duration, artist, title) VALUES (?, 1, ?, 1000, 1000, 'musica', ?, ?, 200, 'Charly', ?)")
  tema.run(1, 'a.mp3', 'mp3', 128, 'Fanky'); tema.run(2, 'a.flac', 'flac', 900, 'Fanky'); tema.run(3, 'b.mp3', 'mp3', 320, 'Cerca')
  playlists = new Playlists(db, () => null)
  ops = new PlaylistOps(db, playlists)
  fiesta = playlists.create('Fiesta', 'list', null); playlists.addTracks(fiesta, [1, 2, 3])
  otra = playlists.create('Otra', 'list', null); playlists.addTracks(otra, [3])
  const historial = new History(db, { improver: { batches: () => [] }, listas: { entries: () => ops.entries(), undo: (i: number) => ops.undo(i), detail: (i: number) => ops.detail(i) }, rootPath: () => null } as unknown as HistoryDeps)
  // lo mínimo que la ventana le pide a la página para el foco y el Escape
  vi.stubGlobal('document', { activeElement: null, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ } })
  vi.stubGlobal('window', { addEventListener() { /* nada */ }, removeEventListener() { /* nada */ }, paila: {
    previewCleanPlaylist: async (id: number) => ops.previewClean(id), cleanPlaylist: async (id: number, ids: number[]) => ops.clean(id, ids),
    history: async () => historial.list(), historyUndo: async (k: 'listas', id: number) => historial.undo(k, id),
  } })
})
afterEach(() => { cerrar(); vi.unstubAllGlobals(); db.close() })

const ventana = () => dibujar(<CleanModal node={{ id: fiesta, name: 'Fiesta' } as PlaylistNode} onClose={() => {}} onDone={() => {}} />)
const apretar = async (dice: RegExp) => { await boton(dice)!.apretar(); await respirar(); return ventana() }

it('después de limpiar se borró otra playlist: «Deshacer» devuelve el tema a la limpiada y no toca la otra', async () => {
  await ventana()
  expect(await apretar(/^Sacar 1/)).toContain('Fiesta')
  expect(playlists.trackIds(fiesta)).toEqual([2, 3])
  const borrada = ops.remove(otra)!
  const dice = await apretar(/^Deshacer$/)
  expect(playlists.trackIds(fiesta)).toEqual([1, 2, 3])
  expect(playlists.tree().map((p) => p.name)).not.toContain('Otra')
  expect(ops.batches().find((b) => b.id === borrada)!.undone).toBe(false)
  expect(dice).toContain('Se deshizo: volvió a la playlist 1 tema de los que sacó esta limpieza.')
})

it('si esa limpieza ya se deshizo desde el Historial, lo dice y no deshace otra', async () => {
  await ventana()
  await apretar(/^Sacar 1/)
  const limpieza = ops.batches()[0].id, borrada = ops.remove(otra)!
  ops.undo(limpieza)
  expect(await apretar(/^Deshacer$/)).toContain('Ya se deshizo')
  expect(ops.batches().find((b) => b.id === borrada)!.undone).toBe(false)
  expect(boton(/^Deshacer$/)).toBeUndefined() // ya no hay nada para deshacer: el botón se va
})

it('si después se sacó otro tema a mano, no dice que la playlist quedó como estaba: dice lo que volvió', async () => {
  await ventana()
  await apretar(/^Sacar 1/)
  ops.sacar(fiesta, [3])
  const dice = await apretar(/^Deshacer$/)
  expect(playlists.trackIds(fiesta)).toEqual([1, 2])
  expect(dice).not.toContain('como estaba')
  expect(dice).toContain('volvió a la playlist 1 tema')
})

it('si el tema ya había vuelto a mano, dice que no volvió ninguno', async () => {
  await ventana()
  await apretar(/^Sacar 1/)
  playlists.addTracks(fiesta, [1])
  expect(await apretar(/^Deshacer$/)).toContain('Se deshizo, pero no volvió ningún tema')
})

it('si deshacer falla por otra cosa, el botón queda para probar de nuevo', async () => {
  await ventana()
  await apretar(/^Sacar 1/)
  const deshacer = window.paila.historyUndo
  window.paila.historyUndo = async () => { throw new Error('La base está ocupada') }
  expect(await apretar(/^Deshacer$/)).toContain('La base está ocupada')
  window.paila.historyUndo = deshacer
  await apretar(/^Deshacer$/)
  expect(playlists.trackIds(fiesta)).toEqual([1, 2, 3])
})

it('si no sacó nada (lo sacaron mientras la mirabas), lo dice y no ofrece deshacer', async () => {
  await ventana()
  ops.sacar(fiesta, [1])
  const dice = await apretar(/^Sacar 1/)
  expect(dice).toContain('No se sacó ningún tema')
  expect(dice).not.toContain('Se puede deshacer')
  expect(boton(/^Deshacer$/)).toBeUndefined()
})
