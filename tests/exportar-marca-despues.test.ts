// E211: exportar marcaba los temas como «pedido» y recién después escribía el archivo. Si no se podía guardar (disco lleno, el archivo
// abierto en otro programa, un disco desconectado), quedaban pedidos sin que hubiera lista. Ahora se marca solo con la lista ya escrita.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Wanted } from '@paila/core/wanted'
import { guardarLista } from '@paila/core/guardar-lista'
import { ponerIdioma } from '@paila/shared/idioma'
import type { Ctx } from '../apps/paila/electron/context'

// el pedido de verdad (electron/ipc/mejorar.ts), sin Electron: el diálogo contesta la ruta que le digamos
const h = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>(), ruta: '' }))
vi.mock('electron', () => ({ dialog: { showSaveDialog: async () => ({ canceled: false, filePath: h.ruta }) }, app: { getPath: () => '' }, ipcMain: { handle: () => {} }, shell: {}, clipboard: {} }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { h.pedidos.set(n, f) } }))
const { registerMejorar } = await import('../apps/paila/electron/ipc/mejorar')

describe('un tema queda «pedido» solo si la lista se guardó', () => {
  let dir: string, db: Db, wanted: Wanted
  const C = { desde: 'D' as const, fakes: true, rekordbox: false, mp3like: false }
  const estados = () => wanted.list(C).map((i) => i.status)
  const exportar = (ruta: string) => { h.ruta = ruta; return h.pedidos.get('want:export')!(null, 'csv', false, null, 'todo') as Promise<{ count: number; marked: number }> }
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-exportar-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    const id = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, 'M/a.mp3', 1000, 1, 'musica', 'mp3', 'Artista', 'Suena mal', 200)").run().lastInsertRowid
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', 'D')").run(id)
    wanted = new Wanted(db)
    wanted.addMissing('Otra', 'Me falta')
    registerMejorar({ lib: { db }, wanted, win: () => null, send: () => {} } as unknown as Ctx, { criteria: () => C, rules: () => undefined })
  })
  afterEach(() => { ponerIdioma('es'); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('Exportar: si no se puede guardar, lo dice en palabras y no marca ninguno; al reintentar, sale entera', async () => {
    await expect(exportar(path.join(dir, 'no-existe', 'lista.csv'))).rejects.toThrow(/No se guardó la lista, y ningún tema quedó como pedido.*Esa carpeta no está/)
    expect(estados()).toEqual(['pendiente', 'pendiente'])
    const file = path.join(dir, 'lista.csv')
    expect(await exportar(file)).toMatchObject({ count: 2, marked: 2 })
    expect(estados()).toEqual(['pedido', 'pedido'])
    expect(fs.readFileSync(file, 'utf8')).toMatch(/Suena mal[\s\S]*Me falta|Me falta[\s\S]*Suena mal/)
  })

  it('la lista para NAPIA pasa por el mismo lugar: si falla el guardado, no se marca', () => {
    const falla = () => { throw new Error('disco lleno') }
    expect(() => wanted.export('napia-csv', C, { guardar: falla })).toThrow('disco lleno')
    expect(estados()).toEqual(['pendiente', 'pendiente'])
    let cuantos = 0
    expect(wanted.export('napia-csv', C, { guardar: (_t, n) => { cuantos = n } })).toMatchObject({ count: 2, marked: 2 })
    expect(cuantos).toBe(2)
  })

  it('si el archivo no se deja escribir, el error lo dice en los dos idiomas', () => {
    const file = path.join(dir, 'ocupada.csv')
    fs.mkdirSync(file) // una carpeta con ese nombre: no se puede pisar
    expect(() => guardarLista(file, 'x')).toThrow(/No se guardó la lista/)
    ponerIdioma('en')
    expect(() => guardarLista(file, 'x')).toThrow(/The list wasn't saved/)
  })

  // mirando el código: ningún pedido de la app exporta sin guardar adentro (los que marcan son estos tres)
  it('Exportar, «Traer una lista» y «Bajar con NAPIA» guardan antes de marcar', () => {
    for (const f of ['mejorar.ts', 'requests.ts', 'inbox.ts']) {
      const llamadas = fs.readFileSync(path.join(__dirname, '../apps/paila/electron/ipc', f), 'utf8').split('\n').filter((l) => /wanted\.export\(/.test(l))
      expect(llamadas.length, f).toBe(1)
      expect(llamadas[0], f).toContain('guardar: (texto')
    }
  })
})
