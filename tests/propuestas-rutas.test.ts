// Espacio y ZIP/RAR en el Aplicar único (M18; core/propuestas-rutas.ts, core/aplicar.ts): lo que no es música y el comprimido ya
// abierto afuera se suman a la misma lista que los repetidos y los cambios de tags, y se aplican con el mismo Aplicar, en el paso de
// la papelera: una sola tanda en el Historial que se deshace de una. Lo que cambió desde que se miró no se toca y vuelve con el motivo;
// «Borrar definitivo» también los alcanza. Solo archivos sintéticos.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { Space } from '@paila/core/space'
import { Archives } from '@paila/core/archives'
import { ArchiveTrash } from '@paila/core/archive/papelera'
import { History, type HistoryDeps } from '@paila/core/history'
import { purgeCarpetas } from '@paila/core/purge'
import { makeZip } from '@paila/core/zip'
import { proponerPapelera, T as TP } from '@paila/core/propuestas'
import { esIdRuta, proponerComprimido, proponerLimpieza, propuestasRuta, RUTAS } from '@paila/core/propuestas-rutas'
import { aplicarTodo, descartar, paraAplicar } from '@paila/core/aplicar'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')

async function armar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-rutas-'))
  const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
  const tono = (rel: string, freq: number, meta: Record<string, string> = {}) => {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
  }
  tono('Descargas/uno.mp3', 300, { artist: 'La Renga', title: 'Uno' })
  fs.copyFileSync(M('Descargas/uno.mp3'), M('Descargas/uno (1).mp3'))
  tono('Discos/Abierto/Tema abierto.mp3', 700)
  fs.writeFileSync(M('Discos/Abierto.zip'), makeZip([{ name: 'Tema abierto.mp3', data: fs.readFileSync(M('Discos/Abierto/Tema abierto.mp3')) }]))
  fs.writeFileSync(M('Descargas/basura.tmp'), 'temporal')
  fs.writeFileSync(M('Descargas/clip.mp4'), 'un video')
  fs.mkdirSync(M('Producción'), { recursive: true })
  fs.writeFileSync(M('Producción/leeme.txt'), 'del pack')
  fs.mkdirSync(M('Sets'), { recursive: true })
  fs.writeFileSync(M('Sets/notas.txt'), 'del set')
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }, { rel: 'Producción', kind: 'produccion' }, { rel: 'Sets', kind: 'sets' }])
  await lib.scan()
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
  const rootId = lib.roots()[0].id
  const playlists = new Playlists(lib.db, (i) => lib.trackPath(i))
  const changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const trash = new Trash(lib.db, rootPath, playlists)
  const organizer = new Organizer(lib.db, rootPath)
  const space = new Space(lib.db, () => lib.roots())
  const archives = new Archives(lib.db, rootPath)
  const archiveTrash = new ArchiveTrash(archives, rootPath)
  const hist = new History(lib.db, { changes, trash, organizer, archiveTrash, rootPath, improver: { batches: () => [] } } as unknown as HistoryDeps)
  const deps = { db: lib.db, changes, trash, organizer, space, archiveTrash, rootPath }
  const id = (nombre: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ?').get(`%${nombre}`) as { id: number }).id
  const zip = () => archives.list().find((a) => a.name === 'Abierto.zip')
  const controlar = (it: { rootId: number; rel: string }) => space.controlar(it)
  return { dir, M, lib, rootId, rootPath, changes, space, archives, archiveTrash, hist, deps, id, zip, controlar, cerrar: () => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
type Bib = Awaited<ReturnType<typeof armar>>

describe('Espacio y ZIP/RAR suman a la lista única', () => {
  let b: Bib
  beforeAll(async () => { b = await armar() }, 60_000)
  afterAll(() => b.cerrar())

  it('Espacio: entra lo tildado, con número propio y sin ficha; nunca un tema, un sample pack, un set ni algo de PAILA', () => {
    const r = proponerLimpieza(b.lib.db, [
      { rootId: b.rootId, rel: 'Descargas/basura.tmp' }, { rootId: b.rootId, rel: 'Descargas/clip.mp4' },
      { rootId: b.rootId, rel: 'Descargas/uno.mp3' }, { rootId: b.rootId, rel: 'Producción/leeme.txt' }, { rootId: b.rootId, rel: 'Sets/notas.txt' }, { rootId: b.rootId, rel: '_PAILA/x.txt' },
      { rootId: b.rootId, rel: 'Descargas/no-existe.tmp' },
    ], b.rootPath, b.controlar)
    expect(r.sumados).toBe(2)
    expect(r.failed.map((f) => f.rel)).toEqual(['Descargas/uno.mp3', 'Producción/leeme.txt', 'Sets/notas.txt', '_PAILA/x.txt', 'Descargas/no-existe.tmp'])
    const lista = paraAplicar(b.lib.db, b.changes).filter((p) => p.field === 'limpieza')
    expect(lista.map((p) => p.rel)).toEqual(['Descargas/basura.tmp', 'Descargas/clip.mp4'])
    expect(lista.every((p) => esIdRuta(p.id) && p.id <= -RUTAS && p.fileId === 0 && p.rootId === b.rootId && p.after === 'A la papelera (no es música)')).toBe(true)
    // sumar de nuevo deja exactamente lo tildado: lo destildado sale
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/basura.tmp' }], b.rootPath, b.controlar)
    expect(propuestasRuta(b.lib.db, 'limpieza').map((p) => p.rel)).toEqual(['Descargas/basura.tmp'])
  })

  it('Espacio no pisa un comprimido ya sumado desde ZIP/RAR (Espacio también lo ve, como comprimido sin abrir)', () => {
    proponerComprimido(b.lib.db, b.archiveTrash.plan(b.zip()!.id))
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Discos/Abierto.zip' }, { rootId: b.rootId, rel: 'Descargas/basura.tmp' }], b.rootPath, b.controlar)
    expect(propuestasRuta(b.lib.db).map((p) => [p.tipo, p.rel, !!p.dato.plan])).toEqual([['comprimido', 'Discos/Abierto.zip', true], ['limpieza', 'Descargas/basura.tmp', false]])
    descartar(b.lib.db, b.changes)
  })

  it('descartar por número saca solo esos (no se confunden con las otras propuestas); descartar todo, también estas', () => {
    proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/basura.tmp' }, { rootId: b.rootId, rel: 'Descargas/clip.mp4' }], b.rootPath, b.controlar)
    const clip = paraAplicar(b.lib.db, b.changes).find((p) => p.rel === 'Descargas/clip.mp4')!
    descartar(b.lib.db, b.changes, [clip.id])
    expect(paraAplicar(b.lib.db, b.changes).map((p) => p.field).sort()).toEqual(['limpieza', 'papelera'])
    descartar(b.lib.db, b.changes)
    expect(paraAplicar(b.lib.db, b.changes)).toEqual([])
  })

  it('un Aplicar: repetido, lo que no es música y el comprimido ya abierto van juntos a la papelera, en una tanda que se deshace de una', async () => {
    const a = b.zip()!
    expect(a).toMatchObject({ audio: 1, outside: 1 })
    const uno = b.id('Descargas/uno.mp3'), copia = b.id('uno (1).mp3')
    proponerPapelera(b.lib.db, [{ id: copia, kept: uno }], 'Duplicados')
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/basura.tmp' }, { rootId: b.rootId, rel: 'Descargas/clip.mp4' }], b.rootPath, b.controlar)
    proponerComprimido(b.lib.db, b.archiveTrash.plan(a.id))
    b.changes.stage([uno], 'genre', 'Rock')
    expect(paraAplicar(b.lib.db, b.changes).find((p) => p.field === 'comprimido')).toMatchObject({ rel: 'Discos/Abierto.zip', after: 'A la papelera (ya está abierto afuera)' })

    const r = await aplicarTodo(b.deps)
    expect(r.failed).toEqual([])
    expect(r.partes).toMatchObject({ papelera: 1, limpieza: 2, comprimidos: 1, tags: 1 })
    expect(r.papeleraCarpetas).toHaveLength(3) // temas, Espacio y ZIP/RAR: cada uno su carpeta
    for (const rel of ['Descargas/basura.tmp', 'Descargas/clip.mp4', 'Discos/Abierto.zip', 'Descargas/uno (1).mp3']) expect(fs.existsSync(b.M(rel))).toBe(false)
    expect(paraAplicar(b.lib.db, b.changes)).toEqual([]) // lo aplicado sale de la lista
    expect(b.zip()).toBeUndefined() // el comprimido ya no está en ZIP/RAR

    // una sola entrada en el Historial, que dice todo lo que hizo
    const e = b.hist.list()[0]
    expect(e).toMatchObject({ kind: 'aplicar', canUndo: true })
    expect(e.summary).toContain('2 archivos que no son música a la papelera')
    expect(e.summary).toContain('1 comprimido ya abierto a la papelera')
    expect(b.hist.list().some((x) => x.kind === 'limpieza' || x.kind === 'comprimido-papelera')).toBe(false) // van adentro del Aplicar

    // deshacer el Aplicar devuelve todo a su lugar
    const u = await b.hist.undo('aplicar', e.id)
    expect(u.failed).toEqual([])
    expect(fs.readFileSync(b.M('Descargas/basura.tmp'), 'utf8')).toBe('temporal')
    for (const rel of ['Descargas/clip.mp4', 'Discos/Abierto.zip', 'Descargas/uno (1).mp3']) expect(fs.existsSync(b.M(rel))).toBe(true)
    expect(b.hist.list()[0]).toMatchObject({ kind: 'aplicar', undone: true })
    await b.lib.scan()
    expect(b.zip()).toMatchObject({ audio: 1, outside: 1 })
  })

  it('lo que cambió desde que se miró no se toca: vuelve con el motivo y lo demás se aplica', async () => {
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/basura.tmp' }, { rootId: b.rootId, rel: 'Descargas/clip.mp4' }], b.rootPath, b.controlar)
    proponerComprimido(b.lib.db, b.archiveTrash.plan(b.zip()!.id))
    // el video y el comprimido cambian por afuera después de sumarlos
    fs.appendFileSync(b.M('Descargas/clip.mp4'), ' editado')
    fs.appendFileSync(b.M('Discos/Abierto.zip'), Buffer.alloc(16))
    const r = await aplicarTodo(b.deps)
    expect(r.partes).toMatchObject({ limpieza: 1, comprimidos: 0 })
    expect(r.failed.map((f) => f.rel).sort()).toEqual(['Descargas/clip.mp4', 'Discos/Abierto.zip'])
    expect(r.failed.find((f) => f.rel === 'Descargas/clip.mp4')!.error).toBe(TP.cambio)
    expect(r.failed.find((f) => f.rel === 'Discos/Abierto.zip')!.error).toMatch(/cambió/)
    expect(fs.existsSync(b.M('Descargas/basura.tmp'))).toBe(false)
    expect(fs.existsSync(b.M('Descargas/clip.mp4'))).toBe(true)
    expect(fs.existsSync(b.M('Discos/Abierto.zip'))).toBe(true)
    // siguen en la lista, aparte y con el motivo: «Aplicar» ya no los incluye
    const quedan = paraAplicar(b.lib.db, b.changes)
    expect(quedan.map((p) => [p.rel, !!p.error])).toEqual([['Discos/Abierto.zip', true], ['Descargas/clip.mp4', true]])
    expect((await aplicarTodo(b.deps)).applied).toBe(0)
    descartar(b.lib.db, b.changes)
  })

  it('«Borrar definitivo» alcanza lo de Espacio y ZIP/RAR de ese Aplicar, y lo demás de ese Aplicar se deshace igual (D229)', async () => {
    await b.lib.scan()
    const antes = fs.readFileSync(b.M('Descargas/uno.mp3'))
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/clip.mp4' }], b.rootPath, b.controlar)
    proponerComprimido(b.lib.db, b.archiveTrash.plan(b.zip()!.id))
    b.changes.stage([b.id('Descargas/uno.mp3')], 'genre', 'Cumbia')
    const r = await aplicarTodo(b.deps)
    expect(r.partes).toMatchObject({ limpieza: 1, comprimidos: 1, tags: 1 })
    const p = purgeCarpetas(b.lib.db, () => b.lib.roots(), r.papeleraCarpetas ?? [])
    expect(p.failed).toEqual([])
    expect(p.deleted).toBe(2)
    const papelera = b.M('_PAILA/papelera')
    const quedan = fs.existsSync(papelera) ? fs.readdirSync(papelera).filter((n) => r.papeleraCarpetas!.some((c) => c.carpeta === n)) : []
    expect(quedan).toEqual([])
    // el video y el ZIP no vuelven (2 archivos); el género, sí, y el tema queda byte a byte como antes
    expect(b.hist.list().find((x) => x.kind === 'aplicar' && x.id === r.tanda)).toMatchObject({ canUndo: true, undone: false, borrados: 2, note: '2 archivos se borraron para siempre: esos no vuelven' })
    expect(fs.readFileSync(b.M('Descargas/uno.mp3')).equals(antes)).toBe(false)
    expect(await b.hist.undo('aplicar', r.tanda!)).toMatchObject({ done: 1, failed: [], borrados: 2 })
    expect(fs.readFileSync(b.M('Descargas/uno.mp3')).equals(antes)).toBe(true)
    for (const rel of ['Descargas/clip.mp4', 'Discos/Abierto.zip']) expect(fs.existsSync(b.M(rel))).toBe(false)
    expect(b.hist.list().find((x) => x.kind === 'aplicar' && x.id === r.tanda)).toMatchObject({ undone: true, borrados: 2, note: '2 archivos no volvieron: se borraron para siempre' })
  })

  it('sin las herramientas de Espacio o ZIP/RAR, eso no se aplica y vuelve con el motivo (no se toca nada)', async () => {
    fs.writeFileSync(b.M('Descargas/otra.tmp'), 'x')
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/otra.tmp' }], b.rootPath, b.controlar)
    const r = await aplicarTodo({ db: b.deps.db, changes: b.deps.changes, trash: b.deps.trash, organizer: b.deps.organizer })
    expect(r.failed).toHaveLength(1)
    expect(fs.existsSync(b.M('Descargas/otra.tmp'))).toBe(true)
    descartar(b.lib.db, b.changes)
  })
})

// Revisión de código del 13/12, m4: lo que falló en Espacio se buscaba solo por ruta; con dos carpetas de música y la misma ruta
// adentro, el que sí se movió quedaba en la lista con el error del otro
describe('la misma ruta en dos carpetas de música', () => {
  let b: Bib
  beforeAll(async () => { b = await armar() }, 60_000)
  afterAll(() => b.cerrar())
  it('el error de una no se le pega a la otra', async () => {
    const otra = path.join(b.dir, 'M2')
    fs.mkdirSync(path.join(otra, 'Descargas'), { recursive: true })
    fs.writeFileSync(path.join(otra, 'Descargas', 'doble.tmp'), 'b')
    fs.writeFileSync(b.M('Descargas/doble.tmp'), 'a')
    await b.lib.addRoot(otra, [{ rel: '', kind: 'musica' }])
    const r2 = b.lib.roots().find((r) => r.id !== b.rootId)!.id
    proponerLimpieza(b.lib.db, [{ rootId: b.rootId, rel: 'Descargas/doble.tmp' }, { rootId: r2, rel: 'Descargas/doble.tmp' }], b.rootPath, b.controlar)
    // un Espacio que mueve la de la primera y no puede con la de la segunda
    const space = {
      controlar: (it: { rootId: number; rel: string }) => b.space.controlar(it),
      trashFiles: async (items: { rootId: number; rel: string }[]) => {
        const r = await b.space.trashFiles(items.filter((i) => i.rootId === b.rootId))
        return { ...r, failed: [...r.failed, ...items.filter((i) => i.rootId === r2).map((i) => ({ ...i, error: 'no se pudo' }))] }
      },
    }
    const r = await aplicarTodo({ ...b.deps, space })
    expect(r.failed).toEqual([expect.objectContaining({ rel: 'Descargas/doble.tmp', error: 'no se pudo' })])
    expect(fs.existsSync(b.M('Descargas/doble.tmp'))).toBe(false)
    const quedan = b.lib.db.prepare("SELECT root_id AS rootId, error FROM propuestas_rutas WHERE rel = 'Descargas/doble.tmp'").all()
    expect(quedan).toEqual([{ rootId: r2, error: 'no se pudo' }])
  })
})
