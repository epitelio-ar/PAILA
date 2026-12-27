// E206 y E211 con los pedidos de verdad (electron/ipc/inbox.ts, sonido.ts, albums.ts), sin Electron ni NAPIA: qué se manda, en qué orden y
// qué queda marcado. Antes esto se miraba leyendo el código: se podía abrir NAPIA sin haber guardado la lista, o volver a mostrar lo que ya
// no falta, y ninguna prueba lo notaba.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Wanted } from '@paila/core/wanted'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { AlbumSources } from '@paila/core/albumsources'
import { leFaltanTemas, type AlbumsSummary, type ResumenSonido, type WantedItem } from '@paila/shared/types'
import type { GrupoQueFalta } from '@paila/shared/faltan'
import type { Ctx } from '../apps/paila/electron/context'

const h = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>(), datos: '', zips: 0, abiertas: [] as { args: string[]; lista: string | null }[], leer: (_: string): string | null => null }))
vi.mock('electron', () => ({ app: { getPath: () => h.datos, getVersion: () => '0', once: () => {}, on: () => {}, isPackaged: false }, BrowserWindow: { getAllWindows: () => [] }, Notification: { isSupported: () => false }, dialog: {}, shell: {}, ipcMain: { handle: () => {} } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { h.pedidos.set(n, f) } }))
// NAPIA no se abre: queda anotado con qué, y qué decía la lista en ese momento
vi.mock('../apps/paila/electron/abrirnapia', () => ({ abrirNapia: async (args: string[] = []) => { h.abiertas.push({ args, lista: args[0] ? h.leer(args[0]) : null }) } }))
vi.mock('../apps/paila/electron/enlacenapia', () => ({ SIGUE_NAPIA: 'x', carpetasDe: () => [], vigilarNapia: () => () => {}, quedoDe: () => () => ({ carpeta: null }) }))
vi.mock('../apps/paila/electron/ipc/rastro', () => ({ registerRastro: () => {} }))
// ninguna Bandeja ni la carpeta de la NAPIA de esta PC: el test no mira afuera de su carpeta temporal
vi.mock('@paila/core/sockseek/paila', async (orig) => ({ ...(await orig<Record<string, unknown>>()), napiaFolder: () => null, napiaJsonCandidates: () => [], crearBandeja: () => false }))
const { registerInbox } = await import('../apps/paila/electron/ipc/inbox')
const { registerRequests } = await import('../apps/paila/electron/ipc/requests')
const { registerAlbums } = await import('../apps/paila/electron/ipc/albums')
h.leer = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)

const TEMAS: [string, number][] = [['Uno', 200], ['Dos', 210], ['Tres', 220], ['Cuatro', 230], ['Cinco', 240]]

describe('Mejorar calidad, Sonido y Discos completos: los pedidos de verdad', () => {
  let dir: string, db: Db, wanted: Wanted
  const pedir = <T,>(n: string, ...a: unknown[]) => Promise.resolve(h.pedidos.get(n)!(null, ...a)) as Promise<T>
  const archivo = (rel: string, title: string, duration: number, album: string, nota = 'A') => {
    const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (1, ?, 1, 1, 'musica', 'flac', 'La Banda', ?, ?, ?)").run(rel, title, album, duration).lastInsertRowid)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', ?)").run(id, nota)
    return id
  }
  const estados = () => Object.fromEntries(wanted.list().map((i) => [i.title, i.status]))
  beforeEach(() => {
    dir = h.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pedidos-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    wanted = new Wanted(db)
    h.pedidos.clear(); h.abiertas.length = 0
    // el disco tiene 3 de 5 temas; el cuarto está en otra carpeta y dura lo mismo: le falta uno solo
    for (const [t, d] of TEMAS.slice(0, 3)) archivo(`La Banda/El Disco/${t}.flac`, t, d, 'El Disco')
    archivo('La Banda/Éxitos/Cuatro.flac', 'Cuatro', 230, 'Éxitos')
    archivo('Sueltos/Mal.mp3', 'Suena mal', 200, 'Otro', 'D')
    vi.spyOn(AlbumSources.prototype, 'cachedEditions').mockImplementation((_a, album) => (album === 'El Disco' || album === 'El Dizco' ? [{ source: 'musicbrainz', id: 'd', title: 'El Disco', artist: 'La Banda', trackCount: 5, score: 100, status: 'Official', secondary: [], date: '2000', country: 'AR', format: 'CD', note: null } as never] : []))
    vi.spyOn(AlbumSources.prototype, 'cachedTracklist').mockReturnValue({ source: 'musicbrainz', id: 'd', title: 'El Disco', artist: 'La Banda', status: 'Official', secondary: [], date: '2000', country: 'AR', format: 'CD', note: null,
      tracks: TEMAS.map(([title, length], i) => ({ disc: 1, pos: i + 1, title, artist: 'La Banda', length })) } as never)
    const ajustes = new Map<string, string>()
    const c = { lib: { db, roots: () => [], ops: { busy: false } }, wanted, userData: dir, send: () => {}, win: () => null, setting: (k: string) => ajustes.get(k) ?? null, setSetting: (k: string, v: string) => { ajustes.set(k, v) },
      inbox: { ignored: () => false, expand: () => [], probarZipsDeNuevo: () => { h.zips++ } }, replacer: {}, inboxAdd: {}, jobs: {}, rekordbox: {}, changes: {}, requests: new Requests(db, new Playlists(db, () => null), wanted, () => null), isrc: {}, withPaused: (f: () => unknown) => f() } as unknown as Ctx
    registerAlbums(c); registerInbox(c); registerRequests(c)
    vi.spyOn(wanted.limpios, 'limpiar').mockResolvedValue(undefined as never)
  })
  afterEach(() => { vi.restoreAllMocks(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('«Revisar ahora» y «Probar de nuevo» de la Bandeja: también los ZIP que PAILA había dejado de probar', async () => {
    h.zips = 0
    await pedir('inbox:rescan')
    expect(h.zips).toBe(1)
  })

  it('un solo número: Discos completos, «Te faltan» de Sonido y la lista de Mejorar calidad', async () => {
    for (const t of ['Cuatro', 'Cinco']) wanted.addMissing('La Banda', t, null, 'El Disco')
    const d = (await pedir<AlbumsSummary>('albums:report')).reports.find((r) => r.album === 'El Disco')!
    expect([d.status, d.missing.map((m) => m.title), d.enOtroLado]).toEqual(['faltan', ['Cinco'], 1])
    const s = await pedir<ResumenSonido>('sonido:resumen')
    expect([s.faltan.n, s.suenanMal.n]).toEqual([1, 1])
    // «Cuatro» lo tenés: no vuelve a aparecer anotado para conseguir
    expect((await pedir<WantedItem[]>('want:list')).filter((i) => i.fileId == null).map((i) => i.title)).toEqual(['Cinco'])
  })

  it('lo que les falta a los discos es el mismo número en Discos completos y en Sonido, también si un disco no tiene lista de internet', async () => {
    for (const t of ['Uno', 'Dos', 'Tres']) archivo(`La Banda/Raro/${t} raro.flac`, `${t} raro`, 180, 'Raro') // en tu Música, y no aparece en internet
    for (const [t, d] of [['Cinco', 'El Disco'], ['Cuatro raro', 'Raro'], ['Cinco raro', 'Raro'], ['Solo anotado', 'No Lo Tengo']]) wanted.addMissing('La Banda', t, null, d)
    const enDiscos = (await pedir<AlbumsSummary>('albums:report')).reports.filter(leFaltanTemas), enSonido = (await pedir<GrupoQueFalta[]>('req:faltan')).filter((g) => g.tipo === 'disco')
    const cuenta = (xs: [string, string[]][]) => xs.map(([d, t]) => `${d}: ${[...t].sort().join(', ')}`).sort()
    expect(cuenta(enDiscos.map((r) => [r.album, r.missing.map((m) => m.title)]))).toEqual(cuenta(enSonido.map((g) => [g.nombre, g.temas.map((t) => t.title)])))
    expect(enDiscos.map((r) => [r.album, r.status, !!r.segunAnotado, r.missing.length, r.tracks]).sort()).toEqual([['El Disco', 'faltan', false, 1, 3], ['No Lo Tengo', 'faltan', true, 1, 0], ['Raro', 'no_encontrado', true, 2, 3]])
    expect((await pedir<ResumenSonido>('sonido:resumen')).faltan.n).toBe(enDiscos.reduce((s, r) => s + r.missing.length, 0))
  })

  it('el mismo disco con el nombre mal escrito (la misma edición de internet): todas las cuentas dan lo mismo, y a NAPIA va una vez', async () => {
    for (const [t, d] of TEMAS.slice(0, 3)) archivo(`La Banda/El Dizco/${t}.flac`, t, d, 'El Dizco')
    wanted.addMissing('La Banda', 'Cinco', null, 'El Dizco'); wanted.addMissing('La Banda', 'Cinco', null, 'El Disco')
    const r = await pedir<AlbumsSummary>('albums:report')
    expect(r.reports.filter(leFaltanTemas).map((d) => [d.album, d.missing.map((m) => m.title)])).toEqual([['El Disco', ['Cinco']]])
    expect(r.reports.find((d) => d.album === 'El Dizco')).toMatchObject({ status: 'faltan', enOtroDisco: { disco: 'El Disco', n: 1 } })
    expect((await pedir<GrupoQueFalta[]>('req:faltan')).map((g) => [g.nombre, g.temas.length])).toEqual([['El Disco', 1]])
    expect((await pedir<ResumenSonido>('sonido:resumen')).faltan.n).toBe(1)
    expect(await pedir('sonido:mandar', 'faltan')).toMatchObject({ count: 1 })
  })

  it('misma edición: «Anotar» desde el que no lleva la cuenta no lo anota otra vez', async () => {
    for (const [t, d] of TEMAS.slice(0, 3)) archivo(`La Banda/El Dizco/${t}.flac`, t, d, 'El Dizco')
    const r = await pedir<AlbumsSummary>('albums:report'), key = r.reports.find((d) => d.album === 'El Dizco')!.key
    expect(Object.values(r.porAnotar!).reduce((a, b) => a + b, 0)).toBe(1)
    expect(await pedir('albums:toWanted', [key])).toBe(0)
  })

  it('«Anotar los que faltan» anota esos, y nada más; al volver a pedir el informe ya no hay ninguno por anotar', async () => {
    const r = await pedir<AlbumsSummary>('albums:report'), key = r.reports.find((x) => x.album === 'El Disco')!.key
    expect(r.porAnotar).toEqual({ [key]: 1 })
    expect(await pedir('albums:toWanted', [key])).toBe(1)
    expect(estados()).toMatchObject({ Cinco: 'pendiente' }); expect(estados()).not.toHaveProperty('Cuatro')
    expect((await pedir<AlbumsSummary>('albums:report')).porAnotar).toEqual({ [key]: 0 })
  })

  it('Sonido → «Bajar con NAPIA»: primero la lista guardada, después NAPIA con ella, y los temas quedan pedidos', async () => {
    wanted.addMissing('La Banda', 'Cinco', null, 'El Disco')
    expect(await pedir('sonido:mandar', 'calidad')).toMatchObject({ count: 1 })
    expect(h.abiertas).toHaveLength(1)
    expect(h.abiertas[0].args[1]).toBe('--bajar')
    expect(h.abiertas[0].lista).toContain('Suena mal') // cuando NAPIA se abre, la lista ya está escrita entera
    expect(estados()).toMatchObject({ 'Suena mal': 'pedido', Cinco: 'pendiente' })
  })

  it('si la lista no se puede guardar, no se abre NAPIA y no se marca nada: ni desde Sonido, ni desde Mejorar calidad, ni un disco solo', async () => {
    wanted.addMissing('La Banda', 'Cinco', null, 'El Disco')
    vi.spyOn(fs, 'writeFileSync').mockImplementation(() => { throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }) })
    await expect(pedir('sonido:mandar', 'calidad')).rejects.toThrow(/No se guardó la lista/)
    await expect(pedir('want:napia', false, null, 'todo')).rejects.toThrow(/No se guardó la lista/)
    await expect(pedir('faltan:discoANapia', 'disco:el disco')).rejects.toThrow(/No se guardó la lista/)
    expect(h.abiertas).toEqual([])
    expect(new Set(Object.values(estados()))).toEqual(new Set(['pendiente']))
  })

  it('la carpeta de las listas no se puede crear: lo dice en palabras, no con el error de Windows', async () => {
    fs.writeFileSync(path.join(dir, 'napia'), 'un archivo donde iría la carpeta')
    const e = await pedir('sonido:mandar', 'calidad').then(() => null, (x: Error) => x.message)
    expect(e).toMatch(/^No se guardó la lista, y ningún tema quedó como pedido\./)
    expect(h.abiertas).toEqual([])
  })
})
