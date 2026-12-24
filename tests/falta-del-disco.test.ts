// E206, segunda vuelta: qué le falta de verdad a un disco (core/falta-del-disco.ts). Un tema que había llegado sacaba el mismo título de
// todos los discos: con la base del autor desaparecían de «Te faltan» 13 temas de discos en vivo (tenía los de estudio), 3 cuyo archivo
// estaba en la papelera, y no quedaba dónde pedirlos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Wanted } from '@paila/core/wanted'
import { discosQueFaltan, type DiscoSegunInternet } from '@paila/core/faltan-grupos'
import { anotarLoQueFalta, loQueFalta, porAnotar } from '@paila/core/lo-que-falta'
import { limpio, sinLoQueTenes } from '@paila/core/falta-del-disco'

describe('qué le falta de verdad a un disco', () => {
  let dir: string, db: Db, wanted: Wanted
  const A = 'La Banda'
  const m = (title: string, length: number | null, artist = '') => ({ disc: 1, pos: 1, title, artist, length })
  const disco = (album: string, missing: ReturnType<typeof m>[], artist = A): DiscoSegunInternet => ({ artist, album, status: 'faltan', missing })
  const archivo = (title: string, duration: number, album: string | null = 'De Estudio', artist = A) => Number(db.prepare(
    "INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (1, ?, 1, 1, 'musica', 'flac', ?, ?, ?, ?)").run(`${album}/${artist}/${title}.flac`, artist, title, album, duration).lastInsertRowid)
  /** Anotado para ese disco; `llego`: con su archivo, ya pasado a la Música (o todavía en la Bandeja). */
  const anotar = (album: string, title: string, llego?: 'pasado' | 'bandeja', artist = A) => {
    const id = Number(wanted.addMissing(artist, title, null, album).slice(1))
    if (llego) {
      wanted.arrived({ wantedId: id }, `C:/NAPIA/${album}/${title}.flac`)
      if (llego === 'pasado') db.prepare("INSERT INTO inbox_added (batch, root_id, rel, src, at) VALUES (1, 1, ?, ?, 'x')").run(`${title}.flac`, `C:/NAPIA/${album}/${title}.flac`)
    }
    return id
  }
  const faltan = (...d: DiscoSegunInternet[]) => discosQueFaltan(db, d).flatMap((g) => g.temas.map((t) => `${g.nombre}: ${t.title}`)).sort()
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-falta-disco-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    wanted = new Wanted(db)
  })
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('el de estudio que llegó no tapa al que falta del disco en vivo', () => {
    anotar('En Vivo', 'Otro del vivo')
    archivo('El Tema', 202); anotar('De Estudio', 'El Tema', 'pasado')
    expect(faltan(disco('En Vivo', [m('El Tema', 568), m('Otro del vivo', 300)]))).toEqual(['En Vivo: El Tema', 'En Vivo: Otro del vivo'])
  })

  it('que uno del vivo dure parecido al de estudio no alcanza si otro del mismo disco dura distinto', () => {
    anotar('En Vivo', 'Uno')
    archivo('Uno', 237.2); archivo('Dos', 240)
    expect(faltan(disco('En Vivo', [m('Uno', 236.6), m('Dos', 331)]))).toEqual(['En Vivo: Dos', 'En Vivo: Uno'])
    // y si el que dura distinto es uno del vivo que ya tenés, tampoco
    archivo('Tres', 200); archivo('Tres', 290, 'En Vivo')
    expect(faltan(disco('En Vivo', [m('Uno', 236.6)]))).toEqual(['En Vivo: Uno'])
  })

  it('el mismo tema en otra carpeta, con la misma duración, no falta; sin saber cuánto dura, sigue en la lista', () => {
    anotar('El Disco', 'Nuevo'); anotar('El Disco', 'Lo tengo'); anotar('El Disco', 'No se sabe')
    archivo('Lo tengo', 271.9, 'Grandes Éxitos'); archivo('No se sabe', 200, 'Grandes Éxitos'); archivo('Del disco', 200, 'El Disco')
    expect(faltan(disco('El Disco', [m('Nuevo', 180), m('Lo tengo', 273.6), m('No se sabe', null), m('Del disco', null)]))).toEqual(['El Disco: No se sabe', 'El Disco: Nuevo'])
  })

  it('en la papelera o desaparecido no es tenerlo: vuelve a faltar, y se puede pedir de nuevo', () => {
    const id = anotar('El Disco', 'Llegó', 'pasado'), f = archivo('Llegó', 200, 'El Disco'), d = disco('El Disco', [m('Llegó', 200)])
    expect(faltan(d)).toEqual([])
    db.prepare("UPDATE files SET missing_at = 'x' WHERE id = ?").run(f)
    expect(faltan(d)).toEqual(['El Disco: Llegó'])
    db.prepare("UPDATE files SET missing_at = NULL, trashed_at = 'x' WHERE id = ?").run(f)
    expect(faltan(d)).toEqual(['El Disco: Llegó'])
    // Discos completos lo ofrece anotar (decía «Ya están anotados» y no había dónde), y anotarlo reabre su fila
    expect(porAnotar(db, [{ ...d, key: 'a' }])).toEqual({ a: 1 })
    expect([...anotarLoQueFalta(wanted, discosQueFaltan(db, [d]))]).toEqual([`w${id}`])
    expect(wanted.list().map((i) => [i.title, i.status])).toEqual([['Llegó', 'pendiente']])
    expect(porAnotar(db, [{ ...d, key: 'a' }])).toEqual({ a: 0 })
  })

  it('«Llegó» cierra solo el tema de ese disco, mientras espera en la Bandeja', () => {
    anotar('Uno', 'El Tema', 'bandeja'); anotar('Dos', 'Otro')
    const discos = [disco('Uno', [m('El Tema', 200)]), disco('Dos', [m('El Tema', 200), m('Otro', 100)])]
    expect(faltan(...discos)).toEqual(['Dos: El Tema', 'Dos: Otro'])
    // el de Dos se cuenta, y al mandarlo queda con su propia fila; la del que llegó no se toca
    expect(loQueFalta(wanted.list(), discosQueFaltan(db, discos)).n).toBe(2)
    anotarLoQueFalta(wanted, discosQueFaltan(db, discos))
    expect(wanted.list().filter((i) => i.title === 'El Tema').map((i) => [i.album, i.status]).sort()).toEqual([['Dos', 'pendiente'], ['Uno', 'llego']])
  })

  it('dos discos con el mismo nombre: el de otro artista no es ese disco', () => {
    anotar('Greatest Hits', 'Bicicleta', undefined, 'Reina')
    // en la Música solo está el de Pistolas: lo de Reina se sigue contando, y nadie pide los de Pistolas
    const pistolas = disco('Greatest Hits', [m('Jungla', 270), m('Paraíso', 400)], 'Pistolas')
    expect(discosQueFaltan(db, [pistolas]).map((g) => [g.artista, g.temas.map((t) => t.title)])).toEqual([['Reina', ['Bicicleta']]])
    // con los dos anotados, son dos grupos con su clave
    anotar('Greatest Hits', 'Jungla', undefined, 'Pistolas')
    const g = discosQueFaltan(db, [pistolas])
    expect(g.map((x) => [x.artista, x.temas.length])).toEqual([['Pistolas', 2], ['Reina', 1]])
    expect(new Set(g.map((x) => x.clave)).size).toBe(2)
    expect(loQueFalta(wanted.list(), g).n).toBe(3)
  })

  it('un invitado de la lista del disco es de ese disco, y «The» no hace otro artista', () => {
    anotar('Con Amigos', 'Dúo', undefined, 'Invitada'); anotar('Con Amigos', 'Solo', undefined, `The ${A}`)
    const g = discosQueFaltan(db, [disco('Con Amigos', [m('Dúo', 200, 'Invitada')])])
    expect(g.map((x) => [x.artista, x.temas.map((t) => t.title)])).toEqual([[A, ['Dúo']]])
  })

  it('el número de Discos completos es el de Sonido, disco por disco; el que no pide nada queda completo y dice cuántos tenés en otro lado', () => {
    for (const t of ['Uno', 'Dos', 'Tres']) anotar('El Disco', t)
    anotar('Entero', 'Cuatro'); archivo('Uno', 200); archivo('Cuatro', 200)
    const d = [disco('El Disco', [m('Uno', 200), m('Dos', 200), m('Tres', 200)]), disco('Entero', [m('Cuatro', 200)])]
    const completos = sinLoQueTenes(db, d)
    expect(completos.map((x) => [x.album, x.status, x.missing.length, x.enOtroLado])).toEqual([['El Disco', 'faltan', 2, 1], ['Entero', 'completo', 0, 1]])
    expect(discosQueFaltan(db, d).map((g) => [g.nombre, g.temas.length])).toEqual([['El Disco', 2]])
  })

  // ---- segunda mirada ----
  const conEdicion = (d: DiscoSegunInternet, id: string, title: string): DiscoSegunInternet => ({ ...d, edition: { ref: `musicbrainz:${id}`, title } as never })
  const con = (titles: string[], length = 200) => titles.map((t, i) => ({ ...m(t, length), pos: i + 1 }))

  it('dos discos con la misma edición de internet son el mismo: cada tema se cuenta y se pide una vez, en el que tiene bien el nombre', () => {
    for (const t of ['Uno', 'Dos']) { anotar('El Dizco', t); anotar('El Disco', t) }
    const mal = conEdicion(disco('El Dizco', con(['Uno', 'Dos'])), 'x', 'El Disco'), bien = conEdicion(disco('El Disco', con(['Uno', 'Dos', 'Tres'])), 'x', 'El Disco')
    for (const orden of [[mal, bien], [bien, mal]]) {
      expect(faltan(...orden)).toEqual(['El Disco: Dos', 'El Disco: Tres', 'El Disco: Uno'])
      expect(sinLoQueTenes(db, orden).find((d) => d.album === 'El Dizco')).toMatchObject({ status: 'faltan', missing: [], enOtroDisco: { disco: 'El Disco', n: 2 } })
    }
    const claves = anotarLoQueFalta(wanted, discosQueFaltan(db, [mal, bien]))
    expect(claves.size).toBe(3)
    expect(wanted.export('napia-csv', undefined, { que: 'faltan', claves }).count).toBe(3)
    // con otra edición son dos discos, por parecido que sea el nombre
    expect(faltan(conEdicion(mal, 'y', 'El Disco'), bien)).toHaveLength(5)
  })

  it('misma edición: el tema queda en el disco que ya lo tenía anotado, y si lo ignoraste o llegó para uno, no se pide para el otro', () => {
    const mal = conEdicion(disco('El Dizco', con(['Uno', 'Dos', 'Tres'])), 'x', 'El Disco'), bien = conEdicion(disco('El Disco', con(['Uno', 'Dos', 'Tres'])), 'x', 'El Disco')
    anotar('El Dizco', 'Uno')
    expect(faltan(mal, bien)).toEqual(['El Disco: Dos', 'El Disco: Tres', 'El Dizco: Uno']) // y al otro, que no tenía nada anotado, también lo pediste
    anotar('El Dizco', 'Dos', 'bandeja')
    db.prepare("UPDATE wanted SET status = 'ignorar' WHERE title = 'Uno'").run()
    expect(faltan(mal, bien)).toEqual(['El Disco: Tres'])
  })

  it('un artista que solo se parece no es de ese disco, salvo que el tema esté en su lista', () => {
    anotar('Greatest Hits', 'Kiss', undefined, 'Prince')
    const royce = { ...disco('Greatest Hits', con(['Incondicional', 'Darte un Beso']), 'Prince Royce'), lista: ['Incondicional', 'Darte un Beso', 'Corazón sin Cara'] }
    expect(discosQueFaltan(db, [royce]).map((g) => [g.artista, g.segunAnotado, g.temas.map((t) => t.title)])).toEqual([['Prince', true, ['Kiss']]])
    // «Miranda! con Julieta»: el tema está en la lista del disco, lo tengas o no
    const banda = { ...disco('Con Amigos', con(['Dúo'])), lista: ['Dúo', 'Otro Dúo'] }
    anotar('Con Amigos', 'Otro Dúo', undefined, `${A} con Invitada`)
    expect(faltan(royce, banda)).toEqual(['Con Amigos: Dúo', 'Greatest Hits: Kiss'])
  })

  it('en otros alfabetos los títulos no son todos iguales', () => {
    const K = 'Кино', D = 'Группа крови'
    archivo('Спокойная ночь', 236, D, K)
    const d = disco(D, [m('Легенда', 236), m('Мама (Live)', 236), m('Спокойная ночь', 236)], K)
    const ids = ['Легенда', 'Мама (Live)'].map((t) => anotar(D, t, undefined, K))
    expect(new Set(ids).size).toBe(2)
    expect(faltan(d)).toEqual([`${D}: Легенда`, `${D}: Мама (Live)`])
    expect(loQueFalta(wanted.list(), discosQueFaltan(db, [d])).n).toBe(2)
    // el disco de otro grupo ruso no es este, y dos temas sueltos quedan anotados los dos
    expect(discosQueFaltan(db, [disco('Ночь', [m('Дождь', 200)], 'Сплин')]).map((g) => [g.artista, g.nombre])).toEqual([[K, D]])
    expect(wanted.addMissing('宇多田ヒカル', '光')).not.toBe(wanted.addMissing('宇多田ヒカル', '桜'))
    // con letras latinas, la comparación es la de siempre
    expect([limpio('Canción (Original Mix)'), limpio('Mama (Live)'), limpio('МАМА (Live)')]).toEqual(['cancion', 'mama live', 'мама live'])
  })
})
