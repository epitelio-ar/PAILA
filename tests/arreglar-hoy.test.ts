// Aplicar una sola parte de Arreglar (core/arreglar-hoy.ts), con archivos y base inventados en una carpeta temporal: lo que se muestra
// es exactamente lo que queda; lo tildado en las otras partes ni se aplica ni se pierde; después se aplica la otra; y todo se deshace.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { aplicarTodo } from '@paila/core/aplicar'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas, armarRepetidos, elegirCarpetas } from '@paila/core/revision-armar'
import { lugaresDeHoy, planDeHoy } from '@paila/core/arreglar-hoy'
import { apagar, sumadoAMano } from '@paila/core/revision-apagados'
import { temasNuevos } from '@paila/core/ordenar-nuevos'
import { guardarAjuste } from '@paila/core/datos/ajustes'
import { repartir, type FilaParte, type ParteConCambios } from '@paila/shared/arreglar-partes'
import type { DupGroup, DupItem } from '@paila/shared/types'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const REGLA = { rule: '%artista%/%titulo%', dest: 'Biblioteca' } // idioma-ok: la carpeta de fábrica
const TEMAS: [string, Record<string, string>, number][] = [
  ['Recibidos/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300], // tiene un título nuevo para aplicar
  ['Recibidos/dos.mp3', { artist: 'La Renga', title: 'Dos' }, 400],
  ['Recibidos/sin nombre.mp3', { title: 'Tres' }, 500], // sin artista: recién con el nombre aplicado tiene adónde ir
  ['Sueltos/cuatro.mp3', { artist: 'Virus', title: 'Cuatro' }, 600],
  ['Biblioteca/Virus/cinco.mp3', { artist: 'Virus', title: 'Cinco' }, 700], // solo cambia una mayúscula
]

let dir = '', b: Awaited<ReturnType<typeof armar>>
async function armar() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-una-parte-'))
  const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
  for (const [rel, meta, freq] of TEMAS) {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
  }
  fs.copyFileSync(M('Sueltos/cuatro.mp3'), M('Sueltos/cuatro copia.mp3'))
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe()), db = lib.db
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }]); await lib.scan()
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  const changes = new Changes(db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const d = { db, changes, organizer: new Organizer(db, rootPath), trash: new Trash(db, rootPath, new Playlists(db, (i) => lib.trackPath(i))) }
  const id = (rel: string) => (db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
  const partes = () => repartir(leerRevision(db, changes, d.organizer), lugaresDeHoy(db, planDeHoy(db, d.organizer)))
  /** Los archivos que hay en el disco, con su contenido. */
  const disco = () => Object.fromEntries((fs.readdirSync(M(''), { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith('.mp3') && !e.parentPath.includes('_PAILA'))
    .map((e) => path.join(e.parentPath, e.name)).map((f) => [path.relative(M(''), f).replaceAll('\\', '/'), createHash('sha1').update(fs.readFileSync(f)).digest('hex')]).sort())
  return { lib, db, d, id, partes, disco, M }
}
const item = (id: number, rel: string) => ({ id, rel, ext: 'mp3', size: 1, kbps: 128, duration: 1, grade: 'B', kind: 'musica' }) as DupItem

beforeEach(async () => {
  b = await armar()
  const { db, d, id } = b, cuatro = id('Sueltos/cuatro.mp3'), copia = id('Sueltos/cuatro copia.mp3')
  guardarAjuste(db, 'ordenar.hastaId', '0')
  guardarRepetidos(db, [{ level: 'exact', label: 'exact', why: 'prueba', items: [item(cuatro, 'Sueltos/cuatro.mp3'), item(copia, 'Sueltos/cuatro copia.mp3')], keep: cuatro, similarity: null, warning: null } as DupGroup])
  d.changes.stageMany([{ id: id('Recibidos/uno.mp3'), field: 'title', value: 'Uno (en vivo)' }, { id: id('Recibidos/sin nombre.mp3'), field: 'artist', value: 'Sumo' }])
  armarRepetidos(db); elegirCarpetas(d, REGLA)
}, 60_000)
afterEach(() => { b.lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const aplicar = (filas: FilaParte[], parte = true) => aplicarTodo(b.d, { vistos: vistosDe(filas), parte })
const rutas = (filas: FilaParte[]) => filas.map((f) => [f.rel, f.despues]).sort()
const claves = (p: ParteConCambios) => b.partes()[p].aplica.map((f) => f.clave).sort()

describe('una sola parte', () => {
  it('muestra el lugar de hoy, no el que cuenta un nombre que no se va a escribir', () => {
    const p = b.partes()
    expect(rutas(p.llego.aplica)).toEqual([['Recibidos/dos.mp3', 'Biblioteca/La Renga/Dos.mp3'], ['Recibidos/uno.mp3', 'Biblioteca/La Renga/Uno.mp3']])
    expect(p.llego.esperan).toBe(1) // «sin nombre» espera su artista
    expect(p.llego.n).toBe(3)
    const enLaRevision = leerRevision(b.db, b.d.changes, b.d.organizer).grupos.mov.find((f) => f.rel === 'Recibidos/uno.mp3')
    expect(enLaRevision?.despues).toBe('Biblioteca/La Renga/Uno (en vivo).mp3') // Ordenar, que aplica todo, sigue contando el nombre
    expect(p.carpetas.letras.map((f) => [f.rel, f.on])).toEqual([['Biblioteca/Virus/cinco.mp3', false]])
  })

  it('aplica exactamente lo que mostró, y lo de las otras partes ni se aplica ni se pierde', async () => {
    const antes = b.disco(), p = b.partes(), otras = { repetidos: claves('repetidos'), nombres: claves('nombres'), carpetas: claves('carpetas') }
    const r = await aplicar(p.llego.aplica)
    expect([r.applied, r.failed, r.cuenta?.aplicados, r.cuenta?.pedidos]).toEqual([2, [], 2, 2])
    const esperado = { ...antes }
    for (const f of p.llego.aplica) { esperado[f.despues!] = esperado[f.rel]; delete esperado[f.rel] }
    expect(b.disco()).toEqual(Object.fromEntries(Object.entries(esperado).sort())) // ni un archivo ni un byte de más
    expect({ repetidos: claves('repetidos'), nombres: claves('nombres'), carpetas: claves('carpetas') }).toEqual(otras)
    expect(temasNuevos(b.db)).toBeGreaterThan(0) // con una parte no «ordenaste» todo

    // después, los nombres: escriben los tags y no mueven nada; y ahí «sin nombre» ya tiene adónde ir
    const nombres = await aplicar(b.partes().nombres.aplica)
    expect([nombres.applied, nombres.failed, nombres.partes.mover]).toEqual([2, [], 0])
    armarCarpetas(b.d)
    expect(rutas(b.partes().llego.aplica)).toEqual([['Recibidos/sin nombre.mp3', 'Biblioteca/Sumo/Tres.mp3']])

    // y al revés: se deshace la tanda de mover, y cada uno vuelve a Recibidos
    const tanda = (JSON.parse((b.db.prepare('SELECT partes FROM tandas WHERE id = ?').get(r.tanda!) as { partes: string }).partes) as { mover: { tanda: number } }).mover.tanda
    const u = await b.d.organizer.undo(tanda)
    expect([u.moved, u.failed]).toEqual([2, []])
    expect(Object.keys(b.disco()).filter((x) => x.startsWith('Recibidos/'))).toEqual(['Recibidos/dos.mp3', 'Recibidos/sin nombre.mp3', 'Recibidos/uno.mp3'])
  }, 60_000)

  it('aplicada sola y deshecha, el disco queda igual que al principio', async () => {
    const antes = b.disco()
    const r = await aplicar(b.partes().llego.aplica)
    const tanda = (JSON.parse((b.db.prepare('SELECT partes FROM tandas WHERE id = ?').get(r.tanda!) as { partes: string }).partes) as { mover: { tanda: number } }).mover.tanda
    await b.d.organizer.undo(tanda)
    expect(b.disco()).toEqual(antes)
  }, 60_000)

  it('los repetidos solos: va la copia a la papelera y nada más', async () => {
    const antes = b.disco(), r = await aplicar(b.partes().repetidos.aplica)
    expect([r.applied, r.partes.papelera, r.failed]).toEqual([1, 1, []])
    const esperado = { ...antes }; delete esperado['Sueltos/cuatro copia.mp3']
    expect(b.disco()).toEqual(esperado)
  }, 60_000)

  it('lo destildado no va, y lo elegido en otra pantalla sigue elegido', async () => {
    const uno = b.id('Recibidos/uno.mp3'), dos = b.id('Recibidos/dos.mp3')
    sumadoAMano(b.db, { mover: [uno] }); apagar(b.db, [`p|${dos}|mover`])
    const p = b.partes().llego
    expect(p.aplica.map((f) => f.fileId)).toEqual([uno])
    const r = await aplicar(p.filas.filter((f) => !f.espera)) // aunque se lo pidan
    expect(r.applied).toBe(1); expect(fs.existsSync(b.M('Recibidos/dos.mp3'))).toBe(true)
  }, 60_000)
})

describe('si algo cambió en el medio, no se aplica a ciegas', () => {
  it('cambió el tag después de mirar: ese no se mueve y se dice; el otro sí', async () => {
    const p = b.partes().llego.aplica
    b.db.prepare("UPDATE files SET title = 'Otro' WHERE rel_path = 'Recibidos/uno.mp3'").run()
    const r = await aplicar(p)
    expect([r.applied, r.cambiaron]).toEqual([1, 1])
    expect(fs.existsSync(b.M('Recibidos/uno.mp3'))).toBe(true)
  }, 60_000)
  it('el archivo cambió por afuera: no se toca', async () => {
    const p = b.partes().llego.aplica
    fs.appendFileSync(b.M('Recibidos/uno.mp3'), Buffer.alloc(64))
    const r = await aplicar(p)
    expect(r.applied).toBe(1); expect(r.failed).toHaveLength(1); expect(fs.existsSync(b.M('Recibidos/uno.mp3'))).toBe(true)
  }, 60_000)
  it('dos veces lo mismo (doble clic): la segunda no hace nada', async () => {
    const p = b.partes().llego.aplica
    await aplicar(p); const antes = b.disco(), r = await aplicar(p)
    expect([r.applied, r.cambiaron]).toEqual([0, 2]); expect(b.disco()).toEqual(antes)
  }, 60_000)
  it('sin decir que es una parte, el lugar de hoy no vale: no coincide con la lista y no se mueve', async () => {
    const r = await aplicar(b.partes().llego.aplica.filter((f) => f.rel.endsWith('uno.mp3')), false)
    expect([r.applied, r.cambiaron]).toEqual([0, 1])
  }, 60_000)
  it('dos que irían al mismo lugar: ninguno pisa al otro ni entra con un «(2)» que nadie aceptó', async () => {
    b.db.prepare("UPDATE files SET title = 'Uno' WHERE rel_path = 'Recibidos/dos.mp3'").run()
    armarCarpetas(b.d)
    const p = b.partes().llego
    expect(p.aplica.map((f) => f.despues).filter((x) => /\(\d\)/.test(x!))).toEqual([])
    const r = await aplicar(p.aplica); expect(r.failed).toEqual([])
    expect(Object.keys(b.disco()).filter((x) => /\(\d\)/.test(x))).toEqual([])
  }, 60_000)
})
