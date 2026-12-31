// La revisión única, "Ordenar" (core/revision.ts, core/revision-armar.ts, core/revision-apagados.ts; MASTERPLAN-5, etapa 3), con
// archivos de verdad: PAILA suma sola los repetidos comprobados, los nombres y las carpetas; lo "probable por nombre" nunca entra
// tildado (riesgo 1, test de trampa); dos que irían al mismo lugar no se mueven hasta decidir (riesgo 3); lo destildado queda a la
// vista, no se aplica y no cuenta para la carpeta; y las cartas de "Para decidir vos" resuelven ahí mismo.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas, armarRepetidos, armarRevision, decidir, delNombre, elegirCarpetas, modoCarpetas } from '@paila/core/revision-armar'
import { apagar, claveCambio, claveProp, sumadoAMano } from '@paila/core/revision-apagados'
import { proponerMover, proponerPapelera } from '@paila/core/propuestas'
import { vaEnOrdenar, type DupGroup, type DupItem } from '@paila/shared/types'
import { aparteDeOrdenar, elegidosEnOrdenar, idsDeOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'
import { refreshDjTags } from '@paila/core/djtag'
import { writeTags } from '@paila/core/tagio'
import { tidy, toProposals } from '@paila/core/tidy'
import { DEFAULT_PROFILE, rulesOf } from '@paila/shared/tidy-profiles'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const REGLA = { rule: '%artista%/%año% - %album%/%n% - %titulo%', dest: 'Biblioteca' } // idioma-ok: la regla y la carpeta de fábrica

async function armar(temas: [string, Record<string, string>, number][], copias: [string, string][] = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-revision-'))
  const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
  for (const [rel, meta, freq] of temas) {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
  }
  for (const [de, a] of copias) fs.copyFileSync(M(de), M(a))
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  const changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  const organizer = new Organizer(lib.db, rootPath)
  const id = (nombre: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ?').get(`%${nombre}`) as { id: number }).id
  const rel = (fileId: number) => (lib.db.prepare('SELECT rel_path AS r FROM files WHERE id = ?').get(fileId) as { r: string }).r
  const d = { db: lib.db, changes, organizer, trash }
  const leer = () => leerRevision(lib.db, changes, organizer)
  return { dir, lib, changes, organizer, id, rel, d, leer, cerrar: () => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const item = (id: number, rel: string): DupItem => ({ id, rel, ext: 'mp3', size: 1, kbps: 128, duration: 1, grade: 'B', kind: 'musica' } as DupItem)
const grupo = (level: DupGroup['level'], items: DupItem[], keep: number | null, decidirlo = false): DupGroup =>
  ({ level, label: level, why: 'prueba', items, keep, similarity: null, warning: null, ...(decidirlo ? { decidir: true } : {}) })

let b: Awaited<ReturnType<typeof armar>> | null = null
afterEach(() => { b?.cerrar(); b = null })

describe('Ordenar se arma solo', () => {
  it('los repetidos comprobados entran tildados; los "probables por nombre" nunca, van a Para decidir vos (trampa)', async () => {
    b = await armar([
      ['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300],
      ['A/Comentario.mp3', { artist: 'La Renga', title: 'Comentario' }, 700],
      ['B/05 - Comentario.mp3', { artist: 'Otro', title: 'Comentario' }, 900],
    ], [['A/uno.mp3', 'B/uno.mp3']])
    const uno = b.id('A/uno.mp3'), copia = b.id('B/uno.mp3'), c1 = b.id('A/Comentario.mp3'), c2 = b.id('05 - Comentario.mp3')
    guardarRepetidos(b.lib.db, [grupo('exact', [item(uno, 'A/uno.mp3'), item(copia, 'B/uno.mp3')], uno),
      grupo('probable', [item(c1, 'A/Comentario.mp3'), item(c2, 'B/05 - Comentario.mp3')], c1, true)])
    armarRepetidos(b.lib.db)
    const r = b.leer()
    expect(r.grupos.rep.map((f) => [f.fileId, f.on])).toEqual([[copia, true]])
    expect([r.grupos.rep[0].antes, r.grupos.rep[0].quedaId]).toEqual(['A/uno.mp3', uno]) // la copia que se queda, y su número: «Quedan así» muestra su tapa
    // el falso repetido no está en la papelera, ni tildado ni destildado: es una carta
    expect(r.grupos.rep.some((f) => f.fileId === c1 || f.fileId === c2)).toBe(false)
    expect(r.decidir.filter((c) => c.tipo === 'par').map((c) => c.clave)).toEqual([`par|${c1},${c2}`])
    // "son distintos": no vuelve
    decidir(b.d, `par|${c1},${c2}`, 'distintos')
    expect(b.leer().decidir.filter((c) => c.tipo === 'par')).toEqual([])
  }, 60_000)

  it('las carpetas se preguntan una vez: sin contestar no se mueve nada; "No tocar mis carpetas" deja el grupo vacío', async () => {
    b = await armar([['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1' }, 300]])
    expect(modoCarpetas(b.lib.db)).toBeNull()
    armarCarpetas(b.d)
    expect(b.leer().grupos.mov).toEqual([])
    elegirCarpetas(b.d, REGLA)
    // un disco con un solo tema va directo a la carpeta del artista (organizer.ts)
    expect(b.leer().grupos.mov.map((f) => f.despues)).toEqual(['Biblioteca/La Renga/Uno.mp3'])
    elegirCarpetas(b.d, null)
    expect(modoCarpetas(b.lib.db)).toBe('no-tocar')
    expect(b.leer().grupos.mov).toEqual([])
  }, 60_000)
})

describe('lo destildado', () => {
  it('queda a la vista, no se aplica, y la carpeta se calcula sin ese cambio', async () => {
    b = await armar([['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1' }, 300]])
    const uno = b.id('uno.mp3')
    b.changes.stage([uno], 'title', 'Uno (Remaster)')
    elegirCarpetas(b.d, REGLA)
    expect(b.leer().grupos.mov[0].despues).toBe('Biblioteca/La Renga/Uno (Remaster).mp3')
    apagar(b.lib.db, [claveCambio(uno, 'title')])
    armarCarpetas(b.d)
    const r = b.leer()
    expect(r.grupos.nom.map((f) => [f.campo, f.on])).toEqual([['title', false]])
    expect(r.grupos.mov[0].despues).toBe('Biblioteca/La Renga/Uno.mp3')
    expect(paraAplicar(b.lib.db, b.changes).map((c) => c.field)).toEqual(['mover'])
    const res = await aplicarTodo(b.d)
    expect(res.partes).toMatchObject({ tags: 0, mover: 1 })
    expect(b.rel(uno)).toBe('Biblioteca/La Renga/Uno.mp3')
    // sigue en la lista, destildado, para cuando lo quieras
    expect(b.leer().grupos.nom.map((f) => [f.campo, f.on])).toEqual([['title', false]])
  }, 60_000)

  it('lo que vino de internet va en su propio grupo', async () => {
    b = await armar([['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300]])
    const uno = b.id('uno.mp3')
    b.changes.stageMany([{ id: uno, field: 'album', value: 'Despedazado por mil partes' }], 'internet')
    b.changes.stageMany([{ id: uno, field: 'title', value: 'Uno!' }], 'reglas')
    const r = b.leer()
    expect(r.grupos.net.map((f) => f.campo)).toEqual(['album'])
    expect(r.grupos.nom.map((f) => f.campo)).toEqual(['title'])
  }, 60_000)
})

describe('lo destildado en Ordenar y sumado a mano desde otra pantalla', () => {
  // Auditoría del 09/12: destildabas un repetido en Ordenar, ibas a Duplicados, elegías cuál se queda y apretabas «Sumar»: decía
  // "quedó para aplicar" y no entraba en la barra ni se aplicaba, porque seguía destildado. Lo mismo con Organizar y la ficha.
  it('vuelve a quedar tildado: entra en la barra y se aplica', async () => {
    b = await armar([['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300], ['B/dos.mp3', { artist: 'La Renga', title: 'Dos' }, 500]], [['A/uno.mp3', 'B/uno copia.mp3']])
    const uno = b.id('A/uno.mp3'), copia = b.id('uno copia.mp3'), dos = b.id('dos.mp3')
    // lo que arma Ordenar, y la persona lo destilda
    proponerPapelera(b.lib.db, [{ id: copia, kept: uno }], 'Duplicados', [uno, copia])
    proponerMover(b.lib.db, [{ fileId: dos, rootId: 1, from: 'B/dos.mp3', to: 'Biblioteca/La Renga/Dos.mp3' } as never])
    b.changes.stage([dos], 'title', 'Dos (vivo)')
    // cada fila de Ordenar lleva su número de la lista única: con eso su Aplicar manda solo lo suyo (ui/src/ordenarAplicar.ts)
    const filas = Object.values(b.leer().grupos).flat()
    expect(filas.map((f) => f.id).sort()).toEqual(paraAplicar(b.lib.db, b.changes).map((c) => c.id).sort())
    apagar(b.lib.db, [claveProp(copia, 'papelera'), claveProp(dos, 'mover'), claveCambio(dos, 'title')])
    expect(paraAplicar(b.lib.db, b.changes)).toEqual([])
    // sumar de nuevo sin pasar por la pantalla de origen no alcanza (es lo que hace Ordenar al rearmarse: lo destildado sigue así)
    proponerPapelera(b.lib.db, [{ id: copia, kept: uno }], 'Duplicados', [uno, copia])
    expect(paraAplicar(b.lib.db, b.changes)).toEqual([])
    // «Sumar» en Duplicados, en Organizar y escribir el título en la ficha
    sumadoAMano(b.lib.db, { papelera: [copia], mover: [dos], cambios: [{ id: dos, field: 'title' }] })
    expect(paraAplicar(b.lib.db, b.changes).map((c) => `${c.field}:${c.fileId}`).sort()).toEqual([`mover:${dos}`, `papelera:${copia}`, `title:${dos}`].sort())
  }, 60_000)

  // Con «No tocar mis carpetas» elegido en Ordenar, sumar 300 temas desde Organizar carpetas y pasar por Ordenar los borraba de
  // la lista sin avisar: Ordenar rearma «A su carpeta» y, como el modo decía no tocar, sacaba todo.
  it('sumar desde Organizar carpetas hace que Ordenar use esa regla: al entrar no borra lo sumado', async () => {
    b = await armar([['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1' }, 300]])
    const uno = b.id('uno.mp3')
    elegirCarpetas(b.d, null)
    expect(modoCarpetas(b.lib.db)).toBe('no-tocar')
    // lo que hace «Sumar N temas» de Organizar (ipc/aplicar.ts, propuestas:mover)
    elegirCarpetas(b.d, REGLA, false)
    proponerMover(b.lib.db, b.organizer.plan(REGLA, true).moves)
    expect(paraAplicar(b.lib.db, b.changes).map((c) => c.fileId)).toEqual([uno])
    // entrar a Ordenar rearma las carpetas
    armarCarpetas(b.d)
    expect(modoCarpetas(b.lib.db)).toBe('regla')
    expect(paraAplicar(b.lib.db, b.changes).map((c) => [c.fileId, c.after])).toEqual([[uno, 'Biblioteca/La Renga/Uno.mp3']])
    expect(fs.readFileSync('apps/paila/electron/ipc/aplicar.ts', 'utf8')).toMatch(/elegirCarpetas\(\{ db, organizer: c\.organizer \}, o, false\)/)
  }, 60_000)

  it('las pantallas que suman a mano lo avisan (Duplicados, Organizar, la ficha, acciones, Arreglar nombres, internet y géneros)', () => {
    const ipc = (f: string) => fs.readFileSync(`apps/paila/electron/ipc/${f}`, 'utf8')
    // Duplicados y Organizar, lo que devolvió proponer (lo que entró a la lista): tests/elegido-lo-que-entro.test.ts
    expect(ipc('aplicar.ts')).toMatch(/\bsumarRepetidos\(db, items, grupo\)/) // Duplicados: vive en core
    expect(fs.readFileSync('packages/core/repetidos-guardados.ts', 'utf8')).toMatch(/const entraron = proponerPapelera\(db, items[^\n]*\n\s*sumadoAMano\(db, \{ papelera: entraron \}\)/)
    expect(ipc('aplicar.ts')).toMatch(/\bsumarCarpetas\(db, plan, conChoques\)/) // Organizar: también
    expect(ipc('tags.ts').match(/sumadoAMano\(lib\.db, \{ cambios:/g)?.length).toBe(6)
    expect(ipc('genres.ts')).toMatch(/sumadoAMano\(c\.lib\.db, \{ cambios: c\.changes\.armados \}\)/)
    // y anotan lo que de verdad quedó armado, no todo lo pedido: lo retenido o salteado no se elige (tests/elegido-a-mano.test.ts)
    expect(ipc('tags.ts').match(/sumadoAMano\(lib\.db, \{ cambios: changes\.armados \}\)/g)?.length).toBe(6)
  })
})

describe('Para decidir vos', () => {
  it('dos que irían al mismo lugar no se mueven hasta elegir; "los dos" les pone "(2)"', async () => {
    b = await armar([
      ['A/x.mp3', { artist: 'Led Zeppelin', title: 'Hats Off', album: 'III', track: '10' }, 300],
      ['B/y.mp3', { artist: 'Led Zeppelin', title: 'Hats Off', album: 'III', track: '10' }, 600],
    ])
    elegirCarpetas(b.d, REGLA)
    let r = b.leer()
    const choques = r.decidir.filter((c) => c.tipo === 'choque')
    expect(choques.length).toBe(1)
    const ch = choques[0] as Extract<typeof choques[number], { tipo: 'choque' }>
    expect(r.grupos.mov.some((f) => f.fileId === ch.fileId)).toBe(false)
    expect(ch.conId).not.toBeNull()
    decidir(b.d, ch.clave, 'version')
    r = b.leer()
    expect(r.decidir.filter((c) => c.tipo === 'choque')).toEqual([])
    expect(r.grupos.mov.length).toBe(2)
    expect(r.grupos.mov.some((f) => / \(\d\)\.mp3$/.test(f.despues ?? ''))).toBe(true)
  }, 60_000)

  it('elegir cuál se queda manda el otro a la papelera y el que queda se mueve', async () => {
    b = await armar([
      ['A/x.mp3', { artist: 'Led Zeppelin', title: 'Hats Off', album: 'III', track: '10' }, 300],
      ['B/y.mp3', { artist: 'Led Zeppelin', title: 'Hats Off', album: 'III', track: '10' }, 600],
    ])
    elegirCarpetas(b.d, REGLA)
    const ch = b.leer().decidir.find((c) => c.tipo === 'choque') as Extract<ReturnType<typeof b.leer>['decidir'][number], { tipo: 'choque' }>
    decidir(b.d, ch.clave, { quedaId: ch.fileId })
    const r = b.leer()
    expect(r.grupos.rep.map((f) => f.fileId)).toEqual([ch.conId])
    expect(r.grupos.mov.map((f) => f.fileId)).toEqual([ch.fileId])
    expect(r.decidir.filter((c) => c.tipo === 'choque')).toEqual([])
  }, 60_000)

  it('un tema sin artista: lo sugiere el nombre del archivo y, al contestar, ya va a su carpeta', async () => {
    b = await armar([['Descargas/01 - Charly Garcia - Demoliendo hoteles.mp3', {}, 300]])
    elegirCarpetas(b.d, REGLA)
    const q = b.leer().decidir.find((c) => c.tipo === 'quien') as Extract<ReturnType<typeof b.leer>['decidir'][number], { tipo: 'quien' }>
    expect(q.sugerido).toEqual({ artista: 'Charly Garcia', titulo: 'Demoliendo hoteles' })
    decidir(b.d, q.clave, q.sugerido!)
    const r = b.leer()
    expect(r.decidir.filter((c) => c.tipo === 'quien')).toEqual([])
    expect(r.grupos.mov.map((f) => f.despues)).toEqual(['Biblioteca/Charly Garcia/Demoliendo hoteles.mp3'])
  }, 60_000)
})

describe('los dos números de «Ordenar todo»: el de la pantalla y el de la barra de arriba', () => {
  // Arriba decía «Para aplicar: 25» y abajo «Aplicar 512 cambios», con dos botones verdes (auditoría de diseño, 11/12). Ahora la
  // pantalla cuenta lo de Ordenar y la barra, ahí, solo lo que no es de Ordenar: las dos partes suman la lista entera, sin repetir.
  it('salen de la misma cuenta y no se pisan', async () => {
    b = await armar([
      ['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300],
      ['B/dos.mp3', { artist: 'La Renga', title: 'Dos' }, 500],
      ['B/tres.mp3', { artist: 'La Renga', title: 'Tres' }, 700],
    ], [['A/uno.mp3', 'B/uno.mp3']])
    const [uno, dos, tres, copia] = [b.id('A/uno.mp3'), b.id('B/dos.mp3'), b.id('B/tres.mp3'), b.id('B/uno.mp3')]
    proponerPapelera(b.lib.db, [{ id: copia, kept: uno }], 'Duplicados', [uno, copia])
    proponerMover(b.lib.db, [{ fileId: dos, rootId: 1, from: 'B/dos.mp3', to: 'Biblioteca/La Renga/Dos.mp3' } as never])
    b.changes.stage([dos], 'title', 'Dos (vivo)')
    b.changes.stage([tres], 'title', 'Tres!')
    apagar(b.lib.db, [claveCambio(tres, 'title')]) // destildado: no lo cuenta ninguno de los dos
    // lo que no es de Ordenar y la persona eligió en otra pantalla (Arreglar nombres, las herramientas de DJ): el BPM y el tono del tag
    const otro = b.lib.db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)')
    otro.run(uno, 'bpm', '120', '128', new Date().toISOString())
    otro.run(dos, 'key', null, '8A', new Date().toISOString())
    sumadoAMano(b.lib.db, { cambios: [{ id: uno, field: 'bpm' }, { id: dos, field: 'key' }] })

    const barra = paraAplicar(b.lib.db, b.changes).filter((c) => !c.error)
    const pantalla = b.leer()
    const aparte = aparteDeOrdenar(barra)
    expect(pantalla.listos).toBe(3)
    expect(aparte.map((c) => c.field).sort()).toEqual(['bpm', 'key'])
    expect(barra).toHaveLength(pantalla.listos + aparte.length)
    // el botón de la pantalla aplica justo lo que la barra deja de mostrar ahí
    expect(barra.filter((c) => vaEnOrdenar(c)).map((c) => c.id).sort()).toEqual(idsDeOrdenar(pantalla).sort())
  }, 60_000)
})

describe('pasar por Ordenar no cambia «Para aplicar» (E206, recorrido del 24/12)', () => {
  // La barra decía 16 (todo elegido a mano) y, con solo entrar y salir de Ordenar, pasó a 25: los 9 de más eran BPM «0» que el paso
  // de tags de DJ de los nombres propone borrar. Ordenar no los mostraba en ningún grupo y la barra los contaba como elegidos.
  it('el BPM imposible que Ordenar propone borrar va con lo de Ordenar, a la vista y tildable; la barra sigue con lo elegido', async () => {
    b = await armar([
      ['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300],
      ['A/dos.mp3', { artist: 'La Renga', title: 'Dos' }, 500],
      ['A/tres.mp3', { artist: 'La Renga', title: 'Tres' }, 700],
    ])
    const { lib, changes, organizer } = b, db = lib.db
    const [uno, dos, tres] = [b.id('A/uno.mp3'), b.id('A/dos.mp3'), b.id('A/tres.mp3')]
    const pathOf = (i: number) => lib.trackPath(i)
    writeTags(pathOf(uno)!, { bpm: '0' }); writeTags(pathOf(dos)!, { key: '?' })
    await lib.scan()
    await refreshDjTags(db, pathOf)
    // lo que la persona eligió: un género, en la ficha
    changes.stage([tres], 'genre', 'Rock', 'mano')
    sumadoAMano(db, { cambios: changes.armados })
    const lista = () => paraAplicar(db, changes)
    const barra = () => loQueAplicaLaBarra(lista()).map((p) => `${p.field} ${p.rel}`).sort()
    expect(barra()).toEqual(['genre A/tres.mp3'])

    // entra a Ordenar: PAILA arma sola lo que puede (ipc/ordenar.ts), con el paso que borra el BPM y el tono imposibles
    const entrar = () => armarRevision({ db, changes, organizer, pathOf, reglas: rulesOf(DEFAULT_PROFILE) })
    entrar()
    const dj = lista().filter((p) => p.field === 'bpm' || p.field === 'key')
    expect(dj.map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field} ${p.before}→${p.after ?? '∅'}`).sort()).toEqual(['sola bpm 0→∅', 'sola key ?→∅'])
    expect(barra()).toEqual(['genre A/tres.mp3']) // la barra no cambia sola
    // y Ordenar los muestra, tildados, y los cuenta en lo que propone: el mismo número que «Ordenar propone N» de las barras
    const r = b.leer(), filas = Object.values(r.grupos).flat()
    expect(r.grupos.nom.filter((f) => f.campo === 'bpm' || f.campo === 'key').map((f) => [f.campo, f.on, f.aMano ?? false]).sort()).toEqual([['bpm', true, false], ['key', true, false]])
    expect(r.listos - elegidosEnOrdenar(r)).toBe(lista().filter((p) => p.sola && !p.error).length)
    // todo renglón de la lista está en un solo lado: lo que aplica el botón de Ordenar o lo que lleva la barra ahí; nada se aplica sin verse
    const aparte = aparteDeOrdenar(lista())
    expect([...idsDeOrdenar(r), ...aparte.map((p) => p.id)].sort()).toEqual(lista().map((p) => p.id).sort())
    expect(lista().filter((p) => p.sola).every((p) => filas.some((f) => f.id === p.id))).toBe(true)
    // destildarlo en Ordenar lo saca de lo que se aplica, como cualquier otro
    apagar(db, [claveCambio(uno, 'bpm')])
    expect(b.leer().grupos.nom.find((f) => f.campo === 'bpm')?.on).toBe(false)
    apagar(db, [claveCambio(uno, 'bpm')], false)

    // si la persona lo pide en Arreglar nombres (ipc/tags.ts, tidy:stage), ya es suyo: pasa a la barra y se queda aunque vuelva a Ordenar
    changes.stageMany(toProposals(tidy(db, ['djtags'], pathOf).changes))
    sumadoAMano(db, { cambios: changes.armados })
    expect(barra()).toEqual(['bpm A/uno.mp3', 'genre A/tres.mp3', 'key A/dos.mp3'])
    entrar()
    expect(barra()).toEqual(['bpm A/uno.mp3', 'genre A/tres.mp3', 'key A/dos.mp3'])
  }, 90_000)
})

describe('lo que Ordenar arma sola no es «Para aplicar» (recorrido del 11/12)', () => {
  // Con solo entrar a Ordenar, todas las pantallas pasaban a decir «Para aplicar: 487 en 487 temas» sin que nadie eligiera nada.
  it('va marcado `sola` hasta que la persona lo elige a mano en otra pantalla, sea el dato que sea', async () => {
    b = await armar([
      ['A/uno.mp3', { artist: 'La Renga', title: 'Uno' }, 300],
      ['B/dos.mp3', { artist: 'La Renga', title: 'Dos' }, 500],
    ], [['A/uno.mp3', 'B/uno.mp3']])
    const [uno, dos, copia] = [b.id('A/uno.mp3'), b.id('B/dos.mp3'), b.id('B/uno.mp3')]
    // lo que hace Ordenar al entrar: repetidos comprobados, nombres y cada tema a su carpeta (acá, puesto a mano con las mismas funciones)
    proponerPapelera(b.lib.db, [{ id: copia, kept: uno }], 'Ordenar', [uno, copia])
    proponerMover(b.lib.db, [{ fileId: dos, rootId: 1, from: 'B/dos.mp3', to: 'Biblioteca/La Renga/Dos.mp3' } as never])
    b.changes.stageMany([{ id: dos, field: 'title', value: 'Dos (vivo)' }])
    b.lib.db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, ?, ?, ?)').run(uno, 'bpm', '120', '128', new Date().toISOString())
    const lista = () => Object.fromEntries(paraAplicar(b!.lib.db, b!.changes).map((c) => [c.field, c.sola === true]))
    // el BPM no es un dato «de Ordenar», pero nadie lo eligió: también es de lo que propone PAILA, y Ordenar lo muestra (E206)
    expect(lista()).toEqual({ papelera: true, mover: true, title: true, bpm: true })
    expect(b.leer().listos).toBe(4)
    // la persona lo elige en Duplicados y en Arreglar nombres: ya es suyo
    sumadoAMano(b.lib.db, { papelera: [copia], cambios: [{ id: dos, field: 'title' }] })
    expect(lista()).toEqual({ papelera: false, mover: true, title: false, bpm: true })
    // la pantalla de Ordenar sigue contando todo lo suyo, lo haya elegido alguien o no
    expect(b.leer().listos).toBe(4)
    // y el BPM, cuando lo elige en su pantalla, pasa a la barra de arriba y sale de la de Ordenar
    sumadoAMano(b.lib.db, { cambios: [{ id: uno, field: 'bpm' }] })
    expect(lista()).toEqual({ papelera: false, mover: true, title: false, bpm: false })
    expect(b.leer().listos).toBe(3)
  }, 60_000)
})

describe('el nombre del archivo', () => {
  it.each([
    ['A/01 - Charly Garcia - Rezo por vos.mp3', { artista: 'Charly Garcia', titulo: 'Rezo por vos' }],
    ['A/Soda Stereo - Persiana americana [320].mp3', { artista: 'Soda Stereo', titulo: 'Persiana americana' }],
    ['A/Track 01.mp3', null],
  ])('%s', (rel, esperado) => { expect(delNombre(rel)).toEqual(esperado) })
})
