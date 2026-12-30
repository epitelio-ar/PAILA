// Las listas .m3u de la carpeta de música que van a dejar de encontrar temas (shared/listas-rotas.ts y core/listas-rotas.ts). Con archivos de
// verdad: lo que se avisa antes tiene que ser justo lo que después no abre.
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
import { aplicarTodo } from '@paila/core/aplicar'
import { leerRevision } from '@paila/core/revision'
import { elegirCarpetas } from '@paila/core/revision-armar'
import { proponerPapelera } from '@paila/core/propuestas'
import { conSusTemas, leerListas, listasGuardadas } from '@paila/core/listas-rotas'
import { listasQueSeRompen, type ListaDeMusica } from '@paila/shared/listas-rotas'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir = '', lib: Library | null = null
afterEach(() => { lib?.close(); lib = null; fs.rmSync(dir, { recursive: true, force: true }) })
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
/** Los renglones de una lista que hoy abren. En Mac, con las barras de Windows dadas vuelta, como los lee PAILA. */
const abren = (rel: string) => fs.readFileSync(M(rel), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).filter((l) => fs.existsSync(path.resolve(path.dirname(M(rel)), path.sep === '/' ? l.replace(/\\/g, '/') : l))).length

async function armar(temas: [string, string, string, string?][], listas: Record<string, string | Buffer>) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-listas-'))
  let f = 300
  for (const [rel, artist, title, album] of temas) {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${f += 70}:duration=1`, '-metadata', `artist=${artist}`, '-metadata', `title=${title}`, ...(album ? ['-metadata', `album=${album}`] : []), M(rel)])
  }
  for (const [rel, t] of Object.entries(listas)) { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), t) }
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  const l = lib, db = l.db
  await l.addRoot(M(''), [{ rel: '', kind: 'musica' }]); await l.scan()
  const rootPath = (id: number) => l.roots().find((r) => r.id === id)?.path ?? null
  const changes = new Changes(db, (i) => l.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const d = { db, changes, organizer: new Organizer(db, rootPath), trash: new Trash(db, rootPath, new Playlists(db, (i) => l.trackPath(i))) }
  const id = (rel: string) => (db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
  const listasHoy = async () => conSusTemas(db, await leerListas(l.roots()), l.roots())
  const filas = () => Object.values(leerRevision(db, changes, d.organizer).grupos).flat().filter((x) => x.on)
  return { l, db, d, id, listasHoy, filas }
}

describe('lo que se avisa es lo que después no abre', () => {
  it('mover, renombrar y papelera, con rutas relativas y enteras', async () => {
    const b = await armar([['Sueltos/uno.mp3', 'La Renga', 'Uno'], ['Sueltos/dos.mp3', 'Virus', 'Dos'], ['Sueltos/tres.mp3', 'Virus', 'Tres'], ['Biblioteca/Sumo/Cuatro.mp3', 'Sumo', 'Cuatro']], {
      'viaje.m3u8': '#EXTM3U\r\n#EXTINF:1,La Renga - Uno\r\nSueltos/uno.mp3\r\nSueltos\\dos.mp3\r\nBiblioteca/Sumo/Cuatro.mp3\r\nno-esta.mp3\r\n',
      'otras/fiesta.m3u8': '../Sueltos/tres.mp3\n',
      'quieta.m3u8': 'Biblioteca/Sumo/Cuatro.mp3\n',
    })
    fs.appendFileSync(M('otras/fiesta.m3u8'), `${M('Sueltos/uno.mp3')}\n`)
    elegirCarpetas(b.d, { rule: '%artista%/%titulo%', dest: 'Biblioteca' })
    proponerPapelera(b.db, [{ id: b.id('Sueltos/tres.mp3'), kept: b.id('Sueltos/dos.mp3') }], 'prueba')
    const antes = { viaje: abren('viaje.m3u8'), fiesta: abren('otras/fiesta.m3u8') }
    const filas = b.filas(), r = listasQueSeRompen(await b.listasHoy(), filas)
    expect(r).toEqual({ temas: 4, listas: [{ nombre: 'fiesta.m3u8', rel: 'otras/fiesta.m3u8', temas: 2, total: 2 }, { nombre: 'viaje.m3u8', rel: 'viaje.m3u8', temas: 2, total: 4 }] })
    const a = await aplicarTodo(b.d, { vistos: vistosDe(filas) })
    expect(a.failed).toEqual([])
    expect([antes.viaje - abren('viaje.m3u8'), antes.fiesta - abren('otras/fiesta.m3u8'), abren('quieta.m3u8')]).toEqual([2, 2, 1])
  }, 60_000)

  it('la lista que está adentro del disco viaja con él: no se rompe; si un tema se queda, sí', async () => {
    const disco = (n: number) => Array.from({ length: n }, (_, i): [string, string, string, string] => [`Bajadas/x/0${i + 1}.mp3`, 'Sumo', `Tema ${i + 1}`, 'Llegando los monos'])
    const b = await armar(disco(3), { 'Bajadas/x/disco.m3u': '01.mp3\n02.mp3\n03.mp3\n' })
    elegirCarpetas(b.d, { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca', soloCarpetas: true })
    const filas = b.filas().filter((f) => f.campo === 'mover')
    expect(filas).toHaveLength(3)
    expect(listasQueSeRompen(await b.listasHoy(), filas).temas).toBe(0)
    expect(listasQueSeRompen(await b.listasHoy(), filas.slice(1)).temas).toBe(2)
    await aplicarTodo(b.d, { vistos: vistosDe(filas) })
    expect(abren('Biblioteca/Sumo/Llegando los monos/disco.m3u')).toBe(3)
  }, 60_000)
})

describe('leer las listas', () => {
  it('escrita con el alfabeto viejo de Windows, con mayúsculas distintas, y una radio de internet', async () => {
    const b = await armar([['Rock/Canción ñata.mp3', 'Sumo', 'Canción']], { 'vieja.m3u': Buffer.from('http://radio.com/x\r\nROCK\\Canción Ñata.mp3\r\n', 'latin1') })
    expect(await b.listasHoy()).toEqual([expect.objectContaining({ nombre: 'vieja.m3u', total: 1, temas: [expect.objectContaining({ rel: 'Rock/Canción ñata.mp3', completa: false })] })])
  }, 60_000)
  it('guardadas: cambiar la base no recorre las carpetas de nuevo; aplicar algo, sí', async () => {
    const b = await armar([['uno.mp3', 'Sumo', 'Uno']], { 'a.m3u': 'uno.mp3\n' })
    const leer = listasGuardadas(b.db, () => b.l.roots())
    expect((await leer()).map((l) => l.nombre)).toEqual(['a.m3u'])
    fs.writeFileSync(M('b.m3u'), 'uno.mp3\n')
    b.db.prepare("UPDATE files SET title = 'x'").run()
    expect((await leer()).map((l) => l.nombre)).toEqual(['a.m3u'])
    b.db.prepare("INSERT INTO moves_log (batch_id, root_id, file_id, from_rel, to_rel, created_at) VALUES (1, 1, 1, 'a', 'b', '2026')").run()
    expect((await leer()).map((l) => l.nombre).sort()).toEqual(['a.m3u', 'b.m3u'])
  }, 60_000)
})

describe('la cuenta sola', () => {
  const lista = (temas: ListaDeMusica['temas'], o: Partial<ListaDeMusica> = {}): ListaDeMusica => ({ rootId: 1, rel: 'l.m3u', nombre: 'l.m3u', total: temas.length, vecinos: 0, temas, ...o })
  const t = (fileId: number, rel: string, completa = false) => ({ fileId, rootId: 1, rel, completa })
  it('cambiar un tag, o solo las mayúsculas del nombre, no rompe nada', () => {
    const l = [lista([t(1, 'a/uno.mp3')])]
    expect(listasQueSeRompen(l, [{ fileId: 1, rel: 'a/uno.mp3', campo: 'title', despues: 'Dos' }]).temas).toBe(0)
    expect(listasQueSeRompen(l, [{ fileId: 1, rel: 'a/uno.mp3', campo: 'filename', despues: 'Uno' }]).temas).toBe(0)
    expect(listasQueSeRompen(l, [{ fileId: 1, rel: 'a/uno.mp3', campo: 'filename', despues: 'Dos' }]).temas).toBe(1)
    expect(listasQueSeRompen(l, [{ fileId: 1, rel: 'a/uno.mp3', campo: 'extension', despues: 'm4a' }]).temas).toBe(1)
  })
  it('la lista que se muda con su disco pierde lo que nombraba de otra carpeta', () => {
    const l = [lista([t(1, 'd/uno.mp3'), t(2, 'otra/dos.mp3'), t(2, 'otra/dos.mp3', true)], { rel: 'd/l.m3u', vecinos: 1 })]
    expect(listasQueSeRompen(l, [{ fileId: 1, rel: 'd/uno.mp3', campo: 'mover', despues: 'Biblioteca/X/Y/uno.mp3' }]).temas).toBe(1)
  })
  it('rápida: 200 listas de 500 temas y 20.000 cambios', () => {
    const ls = Array.from({ length: 200 }, (_, i) => lista(Array.from({ length: 500 }, (_, k) => t(i * 100 + k, `d${k}/x${i * 100 + k}.mp3`))))
    const cambios = Array.from({ length: 20_000 }, (_, i) => ({ fileId: i, rel: `d${i % 500}/x${i}.mp3`, campo: 'mover', despues: `n/x${i}.mp3` }))
    const a = performance.now(); listasQueSeRompen(ls, cambios)
    expect(performance.now() - a).toBeLessThan(1500)
  })
})
