// Los tropiezos del autor con la 1.1.0 (registro del 14/12, 1.1.1): tres pedidos dejaban la ventana sin respuesta (`carry:devices`
// 2,7 s, `covers:scan` 0,46 s, `req:faltan` 0,87 s) y dos textos de Tapas se tocaban sin que pasara nada. Un test por arreglo, sin reloj.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { build } from 'esbuild'
import { externos } from '../scripts/externos.mjs'
import { openDb, type Db } from '@paila/core/db'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import { Covers } from '@paila/core/covers'
import { guardarPorMarcaLuego } from '@paila/core/marca-base'
import { MtpEnHilo } from '@paila/core/mtp-hilo'
import { Hilo } from '@paila/core/hilo'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { Wanted } from '@paila/core/wanted'

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

function base() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tropiezos-'))
  const d = openDb(path.join(dir, 'paila.db'))
  db = d
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (1, ?, 1000, 1, 'musica', 'mp3', 'Soda Stereo', ?, 'Signos', 200)")
  for (const t of ['Signos', 'Final caja negra', 'Persiana americana']) ins.run(`Soda Stereo/Signos/${t}.mp3`, t)
  return d
}

describe('req:faltan no espera lo que llegó por la Bandeja', () => {
  it('el hilo encuentra lo mismo que parado, y recién entonces entra (y no se vuelve a buscar si la base no cambió)', async () => {
    const d = base()
    const wanted = new Wanted(d), req = new Requests(d, new Playlists(d, () => null), wanted, () => null)
    const r = req.create({ name: 'Lista', source: 'Texto', items: [{ position: 1, artist: 'Kim Carnes', title: 'Bette Davis Eyes', album: null, duration: 228, isrc: null, kind: 'none', why: '', decision: null, fileId: null }] })
    const falta = wanted.list().find((x) => x.title === 'Bette Davis Eyes')!
    const ruta = 'C:\\Bandeja\\Kim Carnes - Bette Davis Eyes.mp3'
    wanted.arrived({ wantedId: Number(falta.key.slice(1)) }, ruta)
    d.prepare("INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, 4321, 1, '{}', 'x')").run(ruta)
    const archivo = Number(d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, 'Nuevos/Kim Carnes - Bette Davis Eyes.mp3', 4321, 1, 'musica', 'mp3', 'Kim Carnes', 'Bette Davis Eyes', 228)").run().lastInsertRowid)
    const out = path.join(path.resolve('node_modules/.cache/paila-run'), `sync-worker-${process.pid}.mjs`)
    await build({ entryPoints: ['packages/core/syncworker.ts'], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', plugins: [externos] })
    let pedidos = 0
    const hilo = new Hilo<{ file: string; idioma: 'es' }, unknown>(out, false)
    req.bandeja.buscarFuera = () => { pedidos++; return hilo.correr({ file: path.join(dir, 'paila.db'), idioma: 'es' }) as Promise<{ id: number; hit: number }[]> }
    try {
      expect(await hilo.correr({ file: path.join(dir, 'paila.db'), idioma: 'es' })).toEqual(req.buscarLlegados())
      expect(req.buscarLlegados()).toEqual([{ id: expect.any(Number), hit: archivo }])
      const luego = req.syncLuego()
      expect(pedidos).toBe(1) // buscó afuera: no armó nada parado
      expect(await luego).toBe(1)
      expect(req.detail(r.id)!.items[0]).toMatchObject({ kind: 'llego', state: 'tenes' })
      expect(await req.syncLuego()).toBe(0)
      expect(pedidos).toBe(1)
    } finally { fs.rmSync(out, { force: true }) }
  })
})

describe('«lo que le falta a cada disco» se arma de a poco', () => {
  const sinRed = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as never
  it('el informe de a un disco da lo mismo que el de siempre y suelta el proceso entre disco y disco', async () => {
    const d = base()
    const albums = new AlbumCheck(d, new AlbumSources(d, { ua: 't', fetchFn: sinRed, gapMs: 0 }))
    let cedidos = 0
    expect(await albums.reportLuego(async () => { cedidos++ })).toEqual(albums.report())
    expect(cedidos).toBe(albums.groups().check.length)
  })

  it('guardarPorMarcaLuego: dos pedidos a la vez esperan el mismo cálculo; mientras la base no cambie no se repite, y si cambia en el medio no se da por al día', async () => {
    const d = base()
    let calculos = 0, escribirEnElMedio = false
    const g = guardarPorMarcaLuego(d, async () => { calculos++; await Promise.resolve(); if (escribirEnElMedio) d.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('x', 'y')").run(); return calculos })
    expect(await Promise.all([g(), g()])).toEqual([1, 1])
    expect(await g()).toBe(1)
    escribirEnElMedio = true
    d.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('x', 'a')").run()
    expect(await g()).toBe(2) // la base cambió: se calcula de nuevo (y la escribe mientras lo hace)
    expect(await g()).toBe(3) // lo calculado era de antes de ese cambio: no vale
    escribirEnElMedio = false
    expect(await g()).toBe(4)
    expect(await g()).toBe(4)
  })
})

describe('covers:scan no deja la ventana sin respuesta', () => {
  it('buscar tapas no arma nada antes de contestar: el pedido vuelve y recién después se lee la biblioteca', async () => {
    const d = base()
    let lecturas = 0
    const prepare = d.prepare.bind(d)
    d.prepare = ((sql: string) => { lecturas++; return prepare(sql) }) as typeof d.prepare
    const fetchFn = (async () => ({ ok: false, status: 404, json: async () => ({}) })) as never
    const covers = new Covers(d, null as never, () => null, new AlbumCheck(d, new AlbumSources(d, { ua: 't', fetchFn, gapMs: 0 })), { ua: 't', fetchFn, gapMs: 0 })
    const antes = lecturas
    const p = covers.scan(() => {}, () => false)
    expect(lecturas).toBe(antes) // lo que antes corría de una (~0,46 s con la Música entera) ahora espera su vuelta
    const r = await p
    expect(lecturas).toBeGreaterThan(antes)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ artist: 'Soda Stereo', album: 'Signos' })
  })

  it('las ediciones ya decididas salen igual de a un disco soltando el proceso entre uno y otro', async () => {
    const d = base()
    const albums = new AlbumCheck(d, new AlbumSources(d, { ua: 't', fetchFn: (async () => ({ ok: false, status: 404, json: async () => ({}) })) as never, gapMs: 0 }))
    let cedidos = 0
    const luego = await albums.mbReleasesLuego(async () => { cedidos++ })
    expect([...luego]).toEqual([...albums.mbReleases()])
    expect(cedidos).toBe(albums.groups().check.length) // una vuelta por disco
    expect(cedidos).toBeGreaterThan(0)
  })
})

describe('carry:devices: el PowerShell del celular vive en otro hilo', () => {
  it.runIf(process.platform === 'win32')('contesta como el puente de siempre y los errores llegan con su mensaje', async () => {
    const out = path.join(path.resolve('node_modules/.cache/paila-run'), `mtp-worker-${process.pid}.mjs`)
    await build({ entryPoints: ['packages/core/mtpworker.ts'], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', plugins: [externos] })
    const m = new MtpEnHilo(out)
    try {
      const p = m.devices()
      expect(p).toBeInstanceOf(Promise) // arrancar PowerShell ya no ocurre acá: devuelve la promesa y sigue
      expect(Array.isArray(await p)).toBe(true)
      await expect(m.stat('no-existe-este-celular', ['Almacenamiento'], 'x.mp3')).rejects.toThrow(/No se encuentra|celular|encuentra/i)
    } finally { m.close(); fs.rmSync(out, { force: true }) }
  }, 60_000)

  it('el hilo no arranca hasta el primer pedido y cerrar sin pedidos no hace nada', () => {
    const m = new MtpEnHilo(path.join(os.tmpdir(), 'no-existe-mtp-worker.js'))
    expect(() => m.close()).not.toThrow()
  })
})

describe('los textos de resumen se tocan', () => {
  const ui = (f: string) => fs.readFileSync(path.join('apps/paila/ui/src', f), 'utf8')
  it('el resumen de un trabajo terminado es un botón cuando la pantalla sabe adónde llevar, y Tapas lo usa', () => {
    expect(ui('jobs.tsx')).toMatch(/onResumen && job\.summary[\s\S]{0,80}<button className="link resumen-tocable"/)
    // Tapas: lleva a los discos con tapa nueva (apaga «mostrar también los que no cambian» y baja hasta ellos)
    expect(ui('AlbumsCovers.tsx')).toMatch(/verNuevas = \(\) => \{ setShowAll\(false\); grilla\.current\?\.scrollIntoView/)
    expect(ui('AlbumsCovers.tsx')).toMatch(/<JobPanel[^>]*onResumen=\{withNew\.length \? verNuevas : undefined\}/)
    // y las demás pantallas con un resumen del mismo estilo
    for (const f of ['AlbumsComplete.tsx', 'AlbumsGain.tsx', 'Duplicates.tsx']) expect(ui(f), f).toMatch(/<JobPanel[^>]*onResumen=/)
  })
})
