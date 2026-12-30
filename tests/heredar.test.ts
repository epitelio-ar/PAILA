// La copia que queda ocupa el lugar de la que se va (prueba con personas, 29/12: al quedarse con los FLAC sueltos y tirar los MP3 del disco, el
// disco desaparecía: el FLAC tenía solo artista y título). Con archivos de verdad: lo que se propone, lo que se aplica y Deshacer.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { heredar } from '@paila/core/heredar'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas, decidir, elegirCarpetas } from '@paila/core/revision-armar'
import { apagar, claveProp } from '@paila/core/revision-apagados'
import { aplicarTodo, descartar, paraAplicar } from '@paila/core/aplicar'
import { planDeHoy } from '@paila/core/arreglar-hoy'
import { proponerMover } from '@paila/core/propuestas'
import { decir } from '@paila/core/repetidos-dicho'
import { guardarRepetidos, sumarRepetidos } from '@paila/core/repetidos-guardados'
import { coverFromBytes, readCover } from '@paila/core/tagio'
import { loQueAplica } from '@paila/shared/arreglar-partes'
import { armar, type Bib } from './arreglar-base'
import { grupoDe } from './repetidos-base'

const REGLA = { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca' }
type T = [string, Record<string, string>]
const MP3 = (n: number, o: Record<string, string> = {}): T => [`Discos/Salón/0${n} - Tema ${n}.mp3`, { artist: 'Soda', title: `Tema ${n}`, album: 'Salón', track: `${n}`, date: '1984', genre: 'Rock', album_artist: 'Soda Stereo', ...o }]
const FLAC = (n: number, o: Record<string, string> = {}): T => [`Sueltos/FLAC/Tema ${n}.flac`, { artist: 'Soda', title: `Tema ${n}`, ...o }]
const leer = (b: Bib) => leerRevision(b.db, b.d.changes, b.d.organizer)
const tags = (b: Bib, id: number) => ({ ...(b.db.prepare('SELECT album, track, year, genre, album_artist AS aa FROM files WHERE id = ?').get(id) as object) })
/** Contesta cada par: se queda el FLAC (o el que diga `cual`). */
const quedarse = (b: Bib, pares: [queda: string, sale: string][]) => {
  const ids = pares.map((p) => p.map(b.id))
  guardarRepetidos(b.db, ids.map((x) => grupoDe(b.db, x)))
  for (const c of leer(b).decidir) if (c.tipo === 'par') decidir(b.d, c.clave, { quedaId: c.items.find((i) => ids.some((x) => x[0] === i.id))!.id })
}
const par = (n: number): [string, string] => [FLAC(n)[0], MP3(n)[0]]
const todoJunto = (b: Bib) => b.aplicar(Object.values(leer(b).grupos).flat().filter((f) => f.on), { parte: false })
const DEL_DISCO = { album: 'Salón', track: '1', year: '1984', genre: 'Rock', aa: 'Soda Stereo' }

describe('la que queda hereda lo que le falta y va al lugar del disco', () => {
  it('sin regla de carpetas: se ve antes, el disco queda entero en su carpeta y Deshacer deja todo como estaba', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), MP3(4), FLAC(1), FLAC(2), FLAC(3)]), antes = b.disco(), f1 = b.id(FLAC(1)[0])
    quedarse(b, [par(1), par(2), par(3)])
    const r = leer(b), suyo = Object.values(r.grupos).flat().filter((f) => f.fileId === f1)
    expect(Object.fromEntries(suyo.map((f) => [f.campo, f.despues]))).toEqual({ album: 'Salón', track: '1', year: '1984', genre: 'Rock', albumArtist: 'Soda Stereo', mover: 'Discos/Salón/01 - Tema 1.flac' })
    expect(suyo.every((f) => f.on && f.hereda)).toBe(true)
    expect(suyo.find((f) => f.campo === 'album')!.nota).toContain('01 - Tema 1.mp3')
    const p = b.partes().repetidos
    expect([p.aplica.length, p.hereda.length, p.n]).toEqual([3, 18, 3]) // el botón sigue diciendo cuántos se van; lo heredado, aparte
    const x = await b.aplicar(loQueAplica(p))
    expect(x.failed).toEqual([])
    expect(b.nombres()).toEqual(['Discos/Salón/01 - Tema 1.flac', 'Discos/Salón/02 - Tema 2.flac', 'Discos/Salón/03 - Tema 3.flac', 'Discos/Salón/04 - Tema 4.mp3'])
    expect(tags(b, f1)).toEqual(DEL_DISCO)
    await b.hist.undo('aplicar', x.tanda!)
    expect(b.disco()).toEqual(antes)
  }, 90_000)
  it('con regla, en «Arreglar todo junto»: va con su disco a la carpeta del disco', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1), FLAC(2)])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1), par(2)])
    expect((await todoJunto(b)).failed).toEqual([])
    expect(b.nombres()).toEqual(['Biblioteca/Soda Stereo/Salón/Tema 1.flac', 'Biblioteca/Soda Stereo/Salón/Tema 2.flac', 'Biblioteca/Soda Stereo/Salón/Tema 3.mp3'])
  }, 90_000)
  it('con regla y solo «Temas repetidos»: al lugar de la que se va, no a la carpeta nueva', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1)])
    const p = b.partes().repetidos
    expect((await b.aplicar(loQueAplica(p))).failed).toEqual([])
    expect(b.nombres()).toEqual(['Discos/Salón/01 - Tema 1.flac', 'Discos/Salón/02 - Tema 2.mp3', 'Discos/Salón/03 - Tema 3.mp3'])
  }, 90_000)
  it('si el disco espera otra respuesta, espera con él: no lo parte', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1), FLAC(2)])
    elegirCarpetas(b.d, REGLA)
    const ids = [par(1), par(2)].map((p) => p.map(b.id))
    guardarRepetidos(b.db, ids.map((x) => grupoDe(b.db, x)))
    const c = leer(b).decidir.find((k) => k.tipo === 'par' && k.items.some((i) => i.id === ids[0][0]))!
    decidir(b.d, c.clave, { quedaId: ids[0][0] })
    expect((await todoJunto(b)).failed).toEqual([])
    expect(b.nombres().filter((x) => /Tema [123]\./.test(x))).toEqual(['Discos/Salón/01 - Tema 1.flac', 'Discos/Salón/02 - Tema 2.mp3', 'Discos/Salón/03 - Tema 3.mp3', 'Sueltos/FLAC/Tema 2.flac'])
  }, 90_000)
})

describe('el disco no se parte aunque «Las carpetas» se aplique antes que «Temas repetidos»', () => {
  const hoy = (b: Bib) => planDeHoy(b.db, b.d.organizer).esperan?.discos ?? []
  const NUEVO = ['Biblioteca/Soda Stereo/Salón/Tema 1.flac', 'Biblioteca/Soda Stereo/Salón/Tema 2.flac', 'Biblioteca/Soda Stereo/Salón/Tema 3.flac', 'Biblioteca/Soda Stereo/Salón/Tema 4.mp3']
  it('espera entero y dice que falta aplicar los repetidos; después se muda entero', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), MP3(4), FLAC(1), FLAC(2), FLAC(3)]), antes = b.nombres()
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1), par(2), par(3)])
    expect(hoy(b)).toMatchObject([{ disco: 'Salón', carpeta: 'Discos/Salón', faltan: 3, porRepetidos: 'lugar' }])
    expect(b.partes().carpetas.aplica).toEqual([])
    expect(b.partes().carpetas.filas.map((f) => [f.rel, f.espera])).toEqual([[MP3(4)[0], true]])
    await b.una('carpetas')
    expect(b.nombres()).toEqual(antes)
    expect((await b.una('repetidos')).failed).toEqual([])
    expect(hoy(b)).toEqual([])
    expect((await b.una('carpetas')).failed).toEqual([])
    expect(b.nombres()).toEqual(NUEVO)
  }, 90_000)
  it('en «Arreglar todo junto» no espera', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), MP3(4), FLAC(1), FLAC(2), FLAC(3)])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1), par(2), par(3)])
    expect(leer(b).esperan).toBeUndefined()
    expect((await todoJunto(b)).failed).toEqual([])
    expect(b.nombres()).toEqual(NUEVO)
  }, 90_000)
  it('si además falta una respuesta, primero se dice esa; y sin tildar la papelera, el disco va', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), MP3(4, { title: '', artist: '' }), FLAC(1)])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1)])
    expect(hoy(b).map((d) => [d.faltan, d.porRepetidos])).toEqual([[1, undefined]])
    const c = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)])
    elegirCarpetas(c.d, REGLA)
    quedarse(c, [par(1)])
    expect(hoy(c)).toHaveLength(1)
    apagar(c.db, [claveProp(c.id(MP3(1)[0]), 'papelera')]); heredar(c.d); armarCarpetas(c.d)
    expect(hoy(c)).toEqual([])
    expect(c.partes().carpetas.aplica.filter((f) => f.rel.startsWith('Discos/'))).toHaveLength(3)
  }, 90_000)
  it('la que se va tiene los mismos datos que la que queda: el motivo es el mismo, no una respuesta que falta', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), ['Celular/x.mp3', { artist: 'Soda', title: 'Tema 1', album: 'Salón', album_artist: 'Soda Stereo' }]])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [[MP3(1)[0], 'Celular/x.mp3']])
    expect(hoy(b)).toMatchObject([{ disco: 'Salón', carpeta: 'Discos/Salón', faltan: 1, porRepetidos: 'choque' }])
    await b.una('repetidos')
    expect(b.partes().carpetas.aplica).toHaveLength(3)
  }, 90_000)
  it('la barra de arriba mueve lo que elegiste en Carpetas: un repetido que armó PAILA y no elegiste no lo frena', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)])
    elegirCarpetas(b.d, REGLA)
    quedarse(b, [par(1)])
    const plan = b.d.organizer.plan(REGLA, 'elegido'), van = [1, 2, 3].map((n) => b.id(MP3(n)[0]))
    expect(plan.esperan).toBeUndefined()
    proponerMover(b.db, plan.moves.filter((m) => van.includes(m.fileId)))
    const x = await aplicarTodo(b.d, { ids: paraAplicar(b.db, b.d.changes).filter((p) => p.field === 'mover' && van.includes(p.fileId)).map((p) => p.id) })
    expect(x.failed).toEqual([])
    expect(b.nombres()).toEqual([...[1, 2, 3].map((n) => `Biblioteca/Soda Stereo/Salón/Tema ${n}.mp3`), FLAC(1)[0]])
  }, 90_000)
})

describe('Rekordbox', () => {
  it('sin tocar las carpetas, la que toma el lugar también cambia de lugar: «Arreglar todo junto» lo cuenta', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)]), f1 = b.id(FLAC(1)[0])
    b.db.prepare("INSERT INTO rb_ids (file_id, source, track_id) VALUES (?, 'rekordbox', '1')").run(f1)
    elegirCarpetas(b.d, null)
    expect(leer(b).enRekordbox).toBe(0)
    quedarse(b, [par(1)])
    expect(leer(b).enRekordbox).toBe(1)
    apagar(b.db, [claveProp(f1, 'mover')])
    expect(leer(b).enRekordbox).toBe(0)
  }, 60_000)
})

describe('solo lo vacío, y sin inventar', () => {
  it('no pisa lo que ya tiene; con otro disco puesto no hereda nada', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1, { genre: 'Pop', date: '2020' }), FLAC(2, { album: 'Grandes éxitos' })])
    quedarse(b, [par(1), par(2)])
    const h = Object.values(leer(b).grupos).flat().filter((f) => f.hereda)
    expect(h.filter((f) => f.fileId === b.id(FLAC(1)[0])).map((f) => f.campo).sort()).toEqual(['album', 'albumArtist', 'mover', 'track'])
    expect(h.filter((f) => f.fileId === b.id(FLAC(2)[0]))).toEqual([])
  }, 60_000)
  it('dos que se van son de discos distintos: no hereda, y lo dice', async () => {
    const b = await armar([MP3(1), MP3(2), ['Discos/Vivo/07 - Tema 1.mp3', { artist: 'Soda', title: 'Tema 1', album: 'El último concierto', track: '7' }], FLAC(1)])
    quedarse(b, [[FLAC(1)[0], MP3(1)[0]]])
    const ids = [FLAC(1)[0], MP3(1)[0], 'Discos/Vivo/07 - Tema 1.mp3'].map(b.id)
    guardarRepetidos(b.db, [grupoDe(b.db, ids)])
    const c = leer(b).decidir.find((k) => k.tipo === 'par')
    if (c) decidir(b.d, c.clave, { quedaId: ids[0] })
    const r = leer(b)
    expect(r.grupos.rep).toHaveLength(2)
    expect(Object.values(r.grupos).flat().filter((f) => f.hereda)).toEqual([])
    expect(r.noHeredan).toEqual([{ fileId: ids[0], rel: FLAC(1)[0], discos: ['El último concierto', 'Salón'] }])
  }, 60_000)
  it('la tapa también, y si la copia no se va (la destildaste, o elegiste la otra) no queda nada heredado', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)]), id = b.id(FLAC(1)[0]), de = b.id(MP3(1)[0])
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    b.d.changes.stage([de], 'cover', coverFromBytes(png)); await b.d.changes.apply()
    quedarse(b, [par(1)])
    const de1 = () => Object.values(leer(b).grupos).flat().filter((f) => f.fileId === id).map((f) => f.campo).sort()
    expect(de1()).toEqual(['album', 'albumArtist', 'cover', 'genre', 'mover', 'track', 'year'])
    apagar(b.db, [claveProp(de, 'papelera')]); heredar(b.d); armarCarpetas(b.d)
    expect(de1()).toEqual([])
    apagar(b.db, [claveProp(de, 'papelera')], false); heredar(b.d); armarCarpetas(b.d)
    const p = b.partes().repetidos
    expect((await b.aplicar(loQueAplica(p))).failed).toEqual([])
    expect(readCover(b.M('Discos/Salón/01 - Tema 1.flac'))).toBeTruthy()
  }, 90_000)
  it('la que queda ya está en su disco, o la que se va estaba en un cajón: se queda donde está', async () => {
    const b = await armar([MP3(1), MP3(2), ['Celular/x.mp3', { artist: 'Soda', title: 'Tema 1', album: 'Salón', genre: 'Rock' }], FLAC(5), ['Descargas/a.mp3', { artist: 'Soda', title: 'Tema 5', album: 'Salón', track: '5' }], ['Descargas/b.mp3', { artist: 'Soda', title: 'Tema 6', album: 'Salón', track: '6' }]])
    quedarse(b, [[MP3(1)[0], 'Celular/x.mp3'], [FLAC(5)[0], 'Descargas/a.mp3']])
    const r = leer(b)
    expect(r.grupos.mov).toEqual([])
    expect(r.grupos.nom.filter((f) => f.hereda).map((f) => [f.campo, f.despues]).sort()).toEqual([['album', 'Salón'], ['track', '5']])
  }, 60_000)
  it('elegida en Temas repetidos de siempre: la barra de arriba aplica las dos cosas juntas, y sacarla de la lista saca lo heredado', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)]), [flac, mp3] = par(1).map(b.id)
    guardarRepetidos(b.db, [grupoDe(b.db, [flac, mp3])])
    decir(b.db, [[flac, 'queda'], [mp3, 'va']]); sumarRepetidos(b.db, [[mp3, flac]], [flac, mp3]); heredar(b.d)
    const lista = paraAplicar(b.db, b.d.changes)
    expect(lista.map((p) => p.field).sort()).toEqual(['album', 'albumArtist', 'genre', 'mover', 'papelera', 'track', 'year'])
    expect(lista.filter((p) => p.sola)).toEqual([])
    descartar(b.db, b.d.changes, lista.filter((p) => p.field === 'papelera').map((p) => p.id))
    expect(paraAplicar(b.db, b.d.changes)).toEqual([])
  }, 60_000)
  it('se cortó después de la papelera: lo que la que se fue le dejaba sigue en la lista, para terminar', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1)])
    quedarse(b, [par(1)])
    await b.aplicar(b.partes().repetidos.aplica) // solo la papelera
    heredar(b.d); armarCarpetas(b.d)
    expect(b.partes().nombres.aplica.map((f) => f.campo).sort()).toEqual(['album', 'albumArtist', 'genre', 'track', 'year'])
    expect(b.partes().repetidos.hereda).toEqual([])
  }, 60_000)
  it('su letra (.lrc) va con ella y no pisa la que ya estaba', async () => {
    const b = await armar([MP3(1), MP3(2), MP3(3), FLAC(1), FLAC(2)], ['Sueltos/FLAC/Tema 1.lrc', 'Sueltos/FLAC/Tema 2.lrc', 'Discos/Salón/02 - Tema 2.lrc'])
    quedarse(b, [par(1), par(2)])
    const p = b.partes().repetidos
    expect((await b.aplicar(loQueAplica(p))).failed).toEqual([])
    expect(b.nombres().filter((x) => x.endsWith('.lrc'))).toEqual(['Discos/Salón/01 - Tema 1.lrc', 'Discos/Salón/02 - Tema 2.lrc', 'Sueltos/FLAC/Tema 2.lrc'])
    expect(fs.readFileSync(path.join(b.M('Discos'), 'Salón', '02 - Tema 2.lrc'), 'utf8')).toBe('Discos/Salón/02 - Tema 2.lrc')
  }, 90_000)
})
