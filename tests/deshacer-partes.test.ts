// Deshacer un tipo de cambio o una sola cosa de una tanda (D242: core/deshacer-plan.ts, core/deshacer-hacer.ts, core/deshacer-partes.ts):
// qué va suelto, qué arrastra a otra cosa (y lo dice antes), qué no se puede, y que al volver todo los archivos queden idénticos.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { proponerPapelera } from '@paila/core/propuestas'
import { readTags, writeTags } from '@paila/core/tagio'
import type { ChangeField } from '@paila/core/changes'
import type { PedidoDeshacer, TipoDeCambio } from '@paila/shared/types'
import { armar, ffmpeg, foto, tono, type Bib, type Foto } from './deshacer-borrado-base'

let b: Bib, original: Foto
beforeEach(async () => { b = await armar({ copias: [] }); original = foto(b.M()) })
afterEach(() => b.cerrar())

const jpg = (color: string) => { const f = path.join(b.dir, `${color}.jpg`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=32x32`, '-frames:v', '1', f]); return fs.readFileSync(f) }
const poner = (nombre: string, cambios: Partial<Record<ChangeField, string>>) => { for (const [k, v] of Object.entries(cambios)) b.changes.stage([b.id(nombre)], k as ChangeField, v) }
const tapa = (nombre: string, color: string) => poner(nombre, { folderCover: JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(jpg(color)) }) })
const archivos = () => Object.keys(foto(b.M()).archivos).sort()
const leer = (rel: string) => readTags(b.M(rel), { exact: true }) as Record<string, string | null>
const de = (tanda: number, tipo?: TipoDeCambio, cosas?: string[]): PedidoDeshacer => ({ tanda: { kind: 'aplicar', id: tanda }, ...(tipo ? { tipo } : {}), ...(cosas ? { cosas } : {}) })
const plan = (p: PedidoDeshacer) => b.hist.partes.plan(p)
const motivos = (p: PedidoDeshacer) => plan(p).tambien.map((x) => `${x.motivo}:${x.tipo}:${x.cambios}`)
async function deshacer(p: PedidoDeshacer) {
  const r = await b.hist.partes.deshacer(p, plan(p).firma)
  expect(r.cambio).toBeUndefined()
  // la base dice lo mismo que el disco
  const base = (b.lib.db.prepare('SELECT rel_path AS rel FROM files WHERE trashed_at IS NULL AND missing_at IS NULL ORDER BY rel_path').all() as { rel: string }[]).map((x) => x.rel).sort()
  expect(base).toEqual(archivos().filter((f) => /\.(mp3|flac|wav)$/.test(f)))
  return r
}
const clave = (tanda: number, que: string) => b.hist.detail('aplicar', tanda).rows.filter((r) => r.what === que).map((r) => r.clave!)

describe('un tema con datos y nombre nuevos, movido y con tapa', () => {
  let t = 0
  beforeEach(async () => {
    for (const n of ['uno.mp3', 'dos.mp3']) poner(n, { genre: 'Cumbia' })
    poner('uno.mp3', { filename: '01 - Uno nuevo' }); b.mover(); tapa('uno.mp3', 'red')
    t = (await b.aplicar()).tanda
  })
  it('dice cuánto hay de cada tipo, y que a los movidos también les cambió el nombre', () => {
    expect(b.hist.partes.tipos({ kind: 'aplicar', id: t })).toEqual([
      { tipo: 'datos', hechos: 2, deshechos: 0, borrados: 0 }, { tipo: 'nombres', hechos: 1, deshechos: 0, borrados: 0 }, { tipo: 'tapas', hechos: 1, deshechos: 0, borrados: 0 },
      { tipo: 'movido', hechos: 3, deshechos: 0, borrados: 0, conNombre: 3 }, { tipo: 'carpetas', hechos: 2, deshechos: 0, borrados: 0 },
    ])
  })
  it('los datos van sueltos: no arrastran nada', async () => {
    expect(plan(de(t, 'datos'))).toMatchObject({ cambios: 2, tambien: [], noSePuede: [], borrados: 0, sinRespaldo: 0 })
    const antes = archivos()
    expect(await deshacer(de(t, 'datos'))).toMatchObject({ cambios: 2, failed: [] })
    expect(archivos()).toEqual(antes)
    expect(b.entrada(t)).toMatchObject({ undone: false, canUndo: true, cuenta: { hechos: 5, deshechos: 2 } })
  })
  it('lo movido arrastra la tapa puesta en la carpeta nueva, y el resto queda para después', async () => {
    expect(motivos(de(t, 'movido'))).toEqual(['tapaCarpeta:tapas:1'])
    await deshacer(de(t, 'movido'))
    expect(archivos()).toEqual(['Descargas/01 - Uno nuevo.mp3', 'Descargas/dos.mp3', 'Otros/tres.mp3'])
    await deshacer(de(t, 'nombres')); await deshacer(de(t, 'datos'))
    expect(foto(b.M())).toEqual(original)
    expect(b.entrada(t).undone).toBe(true)
  })
  it('un solo tema: el otro queda como estaba', async () => {
    const k = b.hist.detail('aplicar', t).rows.filter((r) => r.before === 'Otros').map((r) => r.clave!)
    await deshacer(de(t, 'movido', k))
    expect(archivos().filter((f) => f.startsWith('Otros/'))).toEqual(['Otros/tres.mp3'])
    await b.hist.undo('aplicar', t)
    expect(foto(b.M())).toEqual(original)
  })
  it('el nombre que cambió al mover es de lo movido: pedir los nombres arrastra ese mover', () => {
    expect(motivos(de(t, 'nombres'))).toEqual(expect.arrayContaining(['movido:movido:1']))
  })
  it('todo de una da lo mismo que el deshacer de siempre', async () => {
    expect(plan(de(t)).tambien).toEqual([])
    await deshacer(de(t))
    expect(foto(b.M())).toEqual(original); expect(b.entrada(t).undone).toBe(true)
  })
  it('si lo que arrastra cambió desde que se mostró, no toca nada y devuelve el plan nuevo', async () => {
    const visto = plan(de(t, 'datos')).firma
    poner('dos.mp3', { genre: 'Tango' }); await b.aplicar()
    const antes = foto(b.M()), r = await b.hist.partes.deshacer(de(t, 'datos'), visto)
    expect(r.cambio!.tambien.map((x) => x.motivo)).toEqual(['mismo'])
    expect(foto(b.M())).toEqual(antes)
  })
})

describe('el nombre solo, con el tema movido después sin cambiarle el nombre', () => {
  /** Mueve un tema a otra carpeta con el mismo nombre (como una regla de carpetas que no toca los nombres). */
  const mudar = async (nombre: string, a: string) => {
    const f = b.lib.db.prepare('SELECT id, root_id AS rootId, rel_path AS rel FROM files WHERE id = ?').get(b.id(nombre)) as { id: number; rootId: number; rel: string }
    const r = await b.organizer.apply({ moves: [{ fileId: f.id, rootId: f.rootId, from: f.rel, to: `${a}/${path.posix.basename(f.rel)}` }], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] } as never)
    expect(r.failed).toEqual([])
    return r.batchId!
  }
  it('vuelve el nombre donde está, y el mover se deshace después con el nombre de hoy', async () => {
    poner('uno.mp3', { filename: 'Nuevo' }); const { tanda } = await b.aplicar()
    const m = await mudar('Nuevo.mp3', 'Lejos')
    expect(plan(de(tanda, 'nombres')).tambien).toEqual([])
    await deshacer(de(tanda, 'nombres'))
    expect(archivos()).toContain('Lejos/uno.mp3')
    expect((await b.hist.undo('organizar', m)).failed).toEqual([])
    expect(foto(b.M())).toEqual(original)
  })
  it('al revés también: primero el lugar, después el nombre', async () => {
    poner('uno.mp3', { filename: 'Nuevo' }); const { tanda } = await b.aplicar()
    const m = await mudar('Nuevo.mp3', 'Lejos')
    await deshacer({ tanda: { kind: 'organizar', id: m }, tipo: 'movido' })
    expect(archivos()).toContain('Descargas/Nuevo.mp3')
    await deshacer(de(tanda, 'nombres'))
    expect(foto(b.M())).toEqual(original)
  })
  it('si su lugar de antes lo ocupa otro que puso PAILA, ese vuelve también; si lo puso la persona, no se puede', async () => {
    const m = await mudar('uno.mp3', 'Lejos')
    poner('dos.mp3', { filename: 'uno' }); await b.aplicar()
    const p: PedidoDeshacer = { tanda: { kind: 'organizar', id: m } }
    expect(motivos(p)).toEqual(['lugar:nombres:1'])
    await deshacer(p)
    expect(foto(b.M())).toEqual(original)
    const m2 = await mudar('uno.mp3', 'Lejos'), p2: PedidoDeshacer = { tanda: { kind: 'organizar', id: m2 } }
    fs.writeFileSync(b.M('Descargas/uno.mp3'), 'algo de la persona')
    expect(plan(p2)).toMatchObject({ cambios: 0, noSePuede: [{ motivo: 'ocupado', cambios: 1, ejemplos: ['uno.mp3'] }] })
    await deshacerNada(p2)
    expect(fs.readFileSync(b.M('Descargas/uno.mp3'), 'utf8')).toBe('algo de la persona')
  })
  const deshacerNada = async (p: PedidoDeshacer) => { const antes = foto(b.M()); expect(await b.hist.partes.deshacer(p, plan(p).firma)).toMatchObject({ done: 0, failed: [] }); expect(foto(b.M())).toEqual(antes) }
  it('lo que acompaña al disco vuelve con el último tema, no antes', async () => {
    fs.writeFileSync(b.M('Descargas/tapa.jpg'), 'x'); original = foto(b.M())
    const f = (n: string) => ({ fileId: b.id(n), rootId: b.rootId, from: `Descargas/${n}`, to: `Lejos/${n}` })
    const r = await b.organizer.apply({ moves: [f('uno.mp3'), f('dos.mp3')], extras: [{ rootId: b.rootId, from: 'Descargas/tapa.jpg', to: 'Lejos/tapa.jpg' }], alreadyOk: 0, skipped: [], conflicts: 0, clashes: [] } as never)
    const tanda = { kind: 'organizar' as const, id: r.batchId! }, filas = b.hist.detail('organizar', r.batchId!).rows
    const una = (n: string): PedidoDeshacer => ({ tanda, cosas: [filas.find((x) => x.name === n)!.clave!] })
    expect(plan(una('tapa.jpg')).tambien.map((x) => [x.motivo, x.cambios])).toEqual([['disco', 2]])
    expect(plan(una('dos.mp3')).tambien).toEqual([])
    await deshacer(una('dos.mp3')); expect(archivos()).toContain('Lejos/tapa.jpg')
    expect(plan(una('uno.mp3')).tambien.map((x) => [x.motivo, x.cambios])).toEqual([['acompana', 1]])
    await deshacer(una('uno.mp3'))
    expect(foto(b.M())).toEqual(original)
  })
})

describe('lo que vino después', () => {
  it('el mismo dato cambiado dos veces: el viejo arrastra al nuevo; otro dato, no', async () => {
    poner('uno.mp3', { genre: 'A', title: 'T' }); const a = (await b.aplicar()).tanda
    poner('uno.mp3', { genre: 'B' }); poner('dos.mp3', { genre: 'B' }); const c = (await b.aplicar()).tanda
    const p = plan(de(a, 'datos', clave(a, 'Género')))
    expect(p.tambien).toMatchObject([{ motivo: 'mismo', cambios: 1, tanda: { kind: 'aplicar', id: c } }])
    expect(plan(de(a, 'datos', clave(a, 'Título'))).tambien).toEqual([])
    await deshacer(de(a, 'datos', clave(a, 'Género')))
    expect(leer('Descargas/uno.mp3')).toMatchObject({ genre: 'Rock', title: 'T' }); expect(leer('Descargas/dos.mp3').genre).toBe('B')
    expect(b.entrada(c)).toMatchObject({ cuenta: { hechos: 1, deshechos: 1 } })
  })
  it('un tema que después fue a la papelera: vuelve antes', async () => {
    poner('uno.mp3', { genre: 'A' }); const { tanda } = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: b.id('uno.mp3'), kept: null }], 'Prueba'); await b.aplicar()
    expect(motivos(de(tanda, 'datos'))).toEqual(['papelera:papelera:1'])
    await deshacer(de(tanda, 'datos')); expect(foto(b.M())).toEqual(original)
  })
  it('lo borrado para siempre se dice aparte y no frena', async () => {
    poner('uno.mp3', { genre: 'A' }); poner('dos.mp3', { genre: 'A' }); const { tanda } = await b.aplicar()
    proponerPapelera(b.lib.db, [{ id: b.id('uno.mp3'), kept: null }], 'Prueba'); await b.aplicar(true)
    expect(plan(de(tanda, 'datos'))).toMatchObject({ cambios: 1, borrados: 1, noSePuede: [], tambien: [] })
    expect(await deshacer(de(tanda, 'datos'))).toMatchObject({ cambios: 1, borrados: 1, failed: [] })
  })
  it('una copia mejor puesta después: vuelve antes el archivo de antes, y lo que se le hizo encima', async () => {
    poner('uno.mp3', { genre: 'A' }); const { tanda } = await b.aplicar(), id = b.id('uno.mp3')
    const mejor = path.join(b.dir, 'mejor', 'uno.flac'); tono(mejor, { artist: 'La Renga', title: 'Uno' }, 300)
    await b.replacer.replace(id, mejor, { tags: false, cover: false } as never)
    poner('uno.flac', { title: 'Sobre la copia' }); await b.aplicar()
    expect(motivos(de(tanda, 'datos')).sort()).toEqual(['copia:copias:1', 'sobreCopia:datos:1'])
    await deshacer(de(tanda, 'datos')); expect(foto(b.M()).archivos).toMatchObject(original.archivos)
  })
})

describe('lo que cambió la persona', () => {
  it('ese dato no se puede, se dice antes, y lo demás vuelve', async () => {
    poner('uno.mp3', { genre: 'A', title: 'T' }); poner('dos.mp3', { genre: 'A' }); const { tanda } = await b.aplicar()
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' })
    const p = plan(de(tanda, 'datos'))
    expect(p).toMatchObject({ cambios: 2, noSePuede: [{ motivo: 'suyo', cambios: 1, ejemplos: ['uno.mp3'] }] })
    expect((await deshacer(de(tanda, 'datos'))).failed).toEqual([])
    expect(leer('Descargas/uno.mp3')).toMatchObject({ genre: 'Suyo', title: 'Uno' })
    expect(b.entrada(tanda)).toMatchObject({ cuenta: { hechos: 1, deshechos: 2 } })
  })
  it('un tema que movió queda donde está, y lo anterior de ese dato cuelga de lo suyo', async () => {
    poner('uno.mp3', { genre: 'A' }); const a = (await b.aplicar()).tanda; poner('uno.mp3', { genre: 'B' }); await b.aplicar()
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' }); await b.lib.scan()
    expect(plan(de(a, 'datos')).noSePuede).toMatchObject([{ motivo: 'frenado' }])
    b.mover(); const { tanda } = await b.aplicar(), rel = b.dato(b.id('Uno.mp3'), 'rel_path')!
    fs.mkdirSync(b.M('Mío')); fs.renameSync(b.M(rel), b.M('Mío/uno.mp3')); await b.lib.scan()
    expect(plan(de(tanda, 'movido')).noSePuede).toMatchObject([{ motivo: 'movido', cambios: 1 }])
  })
  it('si faltan los respaldos, avisa antes que no va a quedar byte a byte', async () => {
    poner('uno.mp3', { genre: 'A' }); const { tanda } = await b.aplicar()
    expect(plan(de(tanda)).sinRespaldo).toBe(0)
    for (const x of b.lib.db.prepare('SELECT dir FROM backups').all() as { dir: string }[]) fs.rmSync(x.dir, { recursive: true })
    expect(plan(de(tanda)).sinRespaldo).toBe(1)
    expect((await deshacer(de(tanda))).parecidos).toBe(1)
  })
})
