// Una copia se saca solo si la que se queda está ahí, en el disco, y se puede leer (core/la-que-queda.ts). Lo que pasó el 27/12: el mismo
// tema en dos carpetas de música, la que se queda en la segunda; se desconectó la segunda, se aplicó y fueron a la papelera las únicas que
// quedaban a mano. Dos carpetas de verdad en una carpeta temporal; «desconectar» es correrla de lugar. Archivos de mentira, sin ffmpeg.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import { ArchiveTrash } from '@paila/core/archive/papelera'
import { Archives } from '@paila/core/archives'
import { Changes } from '@paila/core/changes'
import { Estado } from '@paila/core/estado'
import { dejadosRepetidos } from '@paila/core/identidad/base'
import { Inbox } from '@paila/core/inbox'
import { InboxFlow, REJECT_DIR } from '@paila/core/inboxflow'
import { faltaLaQueQueda } from '@paila/core/la-que-queda'
import { Library } from '@paila/core/library'
import { Organizer } from '@paila/core/organizer'
import { Playlists } from '@paila/core/playlists'
import { findFfprobe } from '@paila/core/probe'
import { anotarLaQueQueda, proponerPapelera, propuestas, reestampar } from '@paila/core/propuestas'
import { cuentaRepetidos } from '@paila/core/repetidos-cuenta'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { aMano, sumadoAMano } from '@paila/core/revision-apagados'
import { armarRepetidos } from '@paila/core/revision-armar'
import { Trash } from '@paila/core/trash'
import { makeZip } from '@paila/core/zip'
import type { DupGroup, InboxPlan, InboxResult } from '@paila/shared/types'

let dir: string, lib: Library, trash: Trash, changes: Changes, organizer: Organizer
const A = (...r: string[]) => path.join(dir, 'A', ...r), B = (...r: string[]) => path.join(dir, 'B', ...r), LEJOS = () => path.join(dir, 'B-desconectado')
const desconectar = () => fs.renameSync(B(), LEJOS()), conectar = () => fs.renameSync(LEJOS(), B())
const rootPath = (id: number) => lib.roots().find((r) => r.id === id && r.available)?.path ?? null
const id = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const grupo = (queda: string, ...otras: string[]): DupGroup => ({ level: 'exact', keep: id(queda), why: 'x',
  items: [queda, ...otras].map((rel) => ({ id: id(rel), rel, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: null, title: null, playlists: [] })) }) as unknown as DupGroup
const aplicar = (o: Parameters<typeof aplicarTodo>[1] = {}) => aplicarTodo({ db: lib.db, changes, trash, organizer }, o)
const vistos = () => paraAplicar(lib.db, changes).map((p) => ({ id: p.id, huella: p.huella!, fileId: p.fileId, rel: p.rel }))
const copias = () => cuentaRepetidos(repetidosAlDia(lib.db)!.grupos, dejadosRepetidos(lib.db))

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-queda-'))
  for (const d of [A(), B()]) fs.mkdirSync(d)
  for (const n of ['uno', 'dos']) { fs.writeFileSync(A(`${n}.mp3`), `el tema ${n}`); fs.writeFileSync(B(`${n} (b).mp3`), `el tema ${n}`) }
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(A(), [{ rel: '', kind: 'musica' }]); await lib.addRoot(B(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  changes = new Changes(lib.db, (i) => lib.trackPath(i), 'sin-ffmpeg', path.join(dir, 'resguardo'))
  organizer = new Organizer(lib.db, rootPath)
  guardarRepetidos(lib.db, [grupo('uno (b).mp3', 'uno.mp3'), grupo('dos (b).mp3', 'dos.mp3')])
})
afterEach(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('con el disco de la que se queda desconectado', () => {
  it('lo ya sumado no se aplica: no se mueve nada, se dice qué disco falta y vuelve solo al conectarlo', async () => {
    armarRepetidos(lib.db)
    const vio = vistos()
    expect(vio).toHaveLength(2)
    desconectar()
    const r = await aplicar({ vistos: vio })
    expect(r.partes.papelera).toBe(0)
    expect(r.failed).toHaveLength(2)
    for (const f of r.failed) expect(f.error).toMatch(/^(Falta conectar el disco|No se encuentra la carpeta) «.+»: ahí está la copia que se queda/)
    expect(r.cuenta).toMatchObject({ pedidos: 2, fallaron: 2, aplicados: 0, cambiaron: 0, sinExplicar: 0 })
    expect(fs.existsSync(A('uno.mp3')) && fs.existsSync(A('dos.mp3'))).toBe(true)
    conectar()
    expect(paraAplicar(lib.db, changes).map((p) => p.error)).toEqual([undefined, undefined]) // sin una falla vieja pegada
    expect((await aplicar({ vistos: vistos() })).partes.papelera).toBe(2)
    expect(fs.existsSync(B('uno (b).mp3')) && fs.existsSync(B('dos (b).mp3'))).toBe(true)
  })

  it('antes de aplicar no se propone ni se cuenta en ningún lado, y no se borra de la base', () => {
    armarRepetidos(lib.db)
    desconectar()
    expect(paraAplicar(lib.db, changes)).toEqual([])
    expect(propuestas(lib.db, 'papelera')).toEqual([])
    expect(copias().copias).toEqual([])
    expect(repetidosAlDia(lib.db)).toMatchObject({ grupos: [], esperan: { grupos: 2, falta: [expect.stringMatching(/«.+»/)] } })
    armarRepetidos(lib.db) // Ordenar todo tampoco lo suma
    expect(paraAplicar(lib.db, changes)).toEqual([])
    conectar()
    expect(paraAplicar(lib.db, changes)).toHaveLength(2)
    expect(copias().copias).toHaveLength(2)
    expect(repetidosAlDia(lib.db)).not.toHaveProperty('esperan')
  })

  it('con dos copias a mano, el grupo sigue pero lo decide la persona; si la que falta es la que sobra, no frena a las demás', async () => {
    fs.writeFileSync(A('uno (2).mp3'), 'el tema uno'); await lib.scan()
    guardarRepetidos(lib.db, [grupo('uno (b).mp3', 'uno.mp3', 'uno (2).mp3'), grupo('dos.mp3', 'dos (b).mp3')])
    desconectar()
    expect(repetidosAlDia(lib.db)!.grupos).toMatchObject([{ keep: null, decidir: true, items: [{ rel: 'uno.mp3' }, { rel: 'uno (2).mp3' }] }])
    const r = await trash.trash([id('uno (2).mp3'), id('dos (b).mp3')], 'Duplicados', new Map([[id('uno (2).mp3'), id('uno.mp3')], [id('dos (b).mp3'), id('dos.mp3')]]))
    expect(r).toMatchObject({ moved: 1, failed: [{ rel: 'dos (b).mp3', error: expect.stringMatching(/«.+»\. No se tocó/) }] })
  })

  it('el Inicio cuenta de nuevo al desconectar y al conectar, sin que cambie la base', async () => {
    // la música, escuchada (si no, los repetidos esperan)
    lib.db.exec("INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, grade, analyzed_at, prints_at) SELECT id, 999, size, mtime, 'A', 'x', 'x' FROM files; UPDATE files SET error = NULL, duration = 200")
    const estado = new Estado(lib.db, { pathOf: (i) => lib.trackPath(i), organizer, buscarRepetidos: async () => [grupo('uno (b).mp3', 'uno.mp3'), grupo('dos (b).mp3', 'dos.mp3')] })
    expect((await estado.listo()).grupos.repetidos.n).toBe(2)
    desconectar()
    expect(estado.leer().grupos.repetidos.n).toBe(0)
    conectar()
    expect(estado.leer().grupos.repetidos.n).toBe(2)
  })
})

describe('se mira en el momento de mover cada archivo', () => {
  const mandar = () => trash.trash([id('uno.mp3')], 'Duplicados', new Map([[id('uno.mp3'), id('uno (b).mp3')]]))
  it.each([
    ['ya no está', () => fs.rmSync(B('uno (b).mp3')), /ya no está/],
    ['es otra cosa que la que PAILA miró', () => fs.writeFileSync(B('uno (b).mp3'), 'otro tema, más largo que el de antes'), /cambió desde que PAILA la miró/],
    ['quedó vacía', () => fs.writeFileSync(B('uno (b).mp3'), ''), /no se puede leer/],
    ['es una carpeta', () => { fs.rmSync(B('uno (b).mp3')); fs.mkdirSync(B('uno (b).mp3')) }, /no se puede leer/],
  ])('la que se queda %s: no se manda', async (_que, romper, motivo) => {
    romper()
    expect((await mandar()).failed[0].error).toMatch(motivo)
    expect(fs.existsSync(A('uno.mp3'))).toBe(true)
  })

  it('el disco se va a mitad de la tanda: lo que falta no se toca', async () => {
    const r = await trash.trash([id('uno.mp3'), id('dos.mp3')], 'Duplicados', new Map([[id('uno.mp3'), id('uno (b).mp3')], [id('dos.mp3'), id('dos (b).mp3')]]), undefined, { onStep: (n) => { if (n === 1) desconectar() } })
    expect(r).toMatchObject({ moved: 1, failed: [{ rel: 'dos.mp3' }] })
    expect(fs.existsSync(A('dos.mp3'))).toBe(true)
  })

  it('la misma carpeta vista por un enlace: es un solo archivo, no se saca', () => {
    fs.symlinkSync(B(), path.join(dir, 'enlace'), 'junction')
    expect(faltaLaQueQueda(lib.db, id('uno (b).mp3'), rootPath, path.join(dir, 'enlace', 'uno (b).mp3'))).toMatch(/el mismo archivo/)
    expect(faltaLaQueQueda(lib.db, id('uno (b).mp3'), rootPath, A('uno.mp3'))).toBeNull()
  })

  it('«Borrar todas», elegido a propósito, no espera a ninguna', async () => {
    proponerPapelera(lib.db, [{ id: id('uno.mp3'), kept: null }], 'Duplicados')
    expect((await aplicar()).partes.papelera).toBe(1)
  })
})

describe('la que se queda es la que se eligió, no la que hay en su lugar', () => {
  const sumar = () => { proponerPapelera(lib.db, [{ id: id('uno.mp3'), kept: id('uno (b).mp3') }], 'Duplicados'); sumadoAMano(lib.db, { papelera: [id('uno.mp3')] }) }
  const noSeToco = async () => {
    const r = await aplicar({ vistos: vistos() })
    expect(r.partes.papelera).toBe(0)
    expect(r.failed.map((f) => f.error)).toEqual([expect.stringMatching(/no es la misma que cuando sumaste/)])
    expect(fs.existsSync(A('uno.mp3'))).toBe(true)
  }
  /** Lo que hace core/changes-file.ts al guardar un tag. `conocida`: el archivo era el que la base tenía leído. */
  const escribePaila = (texto: string, conocida = true) => {
    const f = B('uno (b).mp3'), quien = id('uno (b).mp3'), era = lib.db.prepare('SELECT size, mtime FROM files WHERE id = ?').get(quien) as { size: number; mtime: number }
    fs.writeFileSync(f, texto); const st = fs.statSync(f)
    lib.db.prepare('UPDATE files SET size = ?, mtime = ? WHERE id = ?').run(st.size, st.mtimeMs, quien); reestampar(lib.db, quien, conocida ? era : null)
  }
  it.each([
    ['se cortó', () => fs.writeFileSync(B('uno (b).mp3'), 'el te')],
    ['cambió por dentro, con el mismo largo', () => { fs.writeFileSync(B('uno (b).mp3'), 'EL TEMA UNO'); fs.utimesSync(B('uno (b).mp3'), new Date(), new Date(Date.now() + 60_000)) }],
    ['se fue, y en su lugar hay otro tema', () => { fs.rmSync(B('uno (b).mp3')); fs.writeFileSync(B('uno (b).mp3'), 'otro tema, que se llama igual') }],
  ])('%s después de sumarla y PAILA volvió a escanear: la otra no se toca, y se dice', async (_que, cambiar) => {
    sumar(); cambiar(); await lib.scan()
    await noSeToco()
  })

  it('lo sumado con una PAILA de antes, que no anotaba cómo era: vale si no se volvió a leer, y si se leyó de nuevo no', async () => {
    const sinVersion = () => lib.db.exec("UPDATE propuestas SET dato = json_remove(dato, '$.queda')")
    sumar(); sinVersion(); anotarLaQueQueda(lib.db)
    expect(propuestas(lib.db, 'papelera')[0].queda).toMatchObject({ size: 'el tema uno'.length })
    sinVersion(); await new Promise((r) => setTimeout(r, 20))
    fs.writeFileSync(B('uno (b).mp3'), 'el te'); await lib.scan()
    anotarLaQueQueda(lib.db)
    await noSeToco()
  })

  it('lo que le escribe PAILA no la hace otra: se aplica, sigue elegida a mano y con la misma huella', async () => {
    sumar()
    const antes = vistos()
    escribePaila('el tema uno, con tags')
    expect(vistos()).toEqual(antes)
    expect(aMano(lib.db).size).toBe(1)
    expect((await aplicar({ vistos: antes })).partes.papelera).toBe(1)
  })

  it.each([
    ['y PAILA volvió a escanear', async () => { await lib.scan() }, true],
    ['y PAILA todavía no lo sabía', async () => {}, false],
  ])('se cortó, %s, y después PAILA le escribió un tag: eso no la da por buena', async (_que, antes, conocida) => {
    sumar(); fs.writeFileSync(B('uno (b).mp3'), 'el te'); await antes()
    escribePaila('el te, con tags', conocida)
    await noSeToco()
  })
})

describe('los otros caminos que sacan una copia porque hay otra', () => {
  it('Bandeja: el que «no sirve» porque la tuya es mejor no se aparta si la tuya no está', async () => {
    const caja = path.join(dir, 'caja'), llego = path.join(caja, 'uno.mp3')
    fs.mkdirSync(caja); fs.writeFileSync(llego, 'el tema uno, peor')
    const st = fs.statSync(llego), f = lib.db.prepare('SELECT size, mtime FROM files WHERE id = ?').get(id('uno (b).mp3')) as { size: number; mtime: number }
    const res = { path: llego, name: 'uno.mp3', ext: 'mp3', size: st.size, decision: 'no-sirve', why: 'peor', checkedAt: 'x', libStamp: `${f.size}|${f.mtime}`, check: { ok: false, problems: ['peor'], warnings: [] },
      match: { fileId: id('uno (b).mp3'), rel: 'uno (b).mp3', kind: 'mismo', by: 'sonido', wantedId: null } } as unknown as InboxResult
    lib.db.prepare('INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, ?, ?, ?, ?)').run(llego, st.size, st.mtimeMs, JSON.stringify(res), 'x')
    const flow = new InboxFlow(lib.db, new Inbox(lib.db, 'x', path.join(dir, 'zips'), null, null, rootPath), null as never, null as never, { inRekordbox: () => [] } as never)
    const plan: InboxPlan = flow.plan(caja)
    expect(plan.reject).toHaveLength(1)
    desconectar()
    expect(flow.plan(caja).reject).toEqual([])
    expect(await flow.apply(caja, plan)).toMatchObject({ rejected: 0, failed: [{ name: 'uno.mp3', error: expect.stringMatching(/«.+»/) }] })
    expect(fs.existsSync(llego)).toBe(true)
    conectar()
    expect(await flow.apply(caja, plan)).toMatchObject({ rejected: 1, failed: [] })
    expect(fs.existsSync(path.join(caja, REJECT_DIR, 'uno.mp3'))).toBe(true)
  })

  it('ZIP ya abierto: no va a la papelera si lo de adentro está en un disco que no está', async () => {
    fs.writeFileSync(A('tres.zip'), makeZip([{ name: 'tres.mp3', data: 'el tema tres, que está afuera' }])); fs.writeFileSync(B('tres.mp3'), 'el tema tres, que está afuera')
    await lib.scan()
    const arch = new Archives(lib.db, rootPath), papelera = new ArchiveTrash(arch, rootPath), zip = arch.list()[0]
    const plan = papelera.plan(zip.id)
    desconectar()
    expect(arch.list()[0].outside).toBe(0)
    await expect(papelera.apply(plan)).rejects.toThrow()
    expect(fs.existsSync(A('tres.zip'))).toBe(true)
    conectar()
    expect(await papelera.apply(plan)).toMatchObject({ done: 1, failed: [] })
  })
})
