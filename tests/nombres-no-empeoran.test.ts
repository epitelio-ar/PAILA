// Un nombre de carpeta o de archivo es una versión limitada del dato (Windows no deja / : * ? " < > | ni punto al final): nunca
// reemplaza a un tag que, guardado como nombre, daría eso mismo (core/nombre-en-disco.ts). El autor, 26/12: Ordenar proponía,
// tildados, «zzoilo / Aitana» → «zzoilo _ Aitana» y «Boney M.» → «Boney M»; el 08/12 ya había escrito «Robin S.» → «Robin S».
// Biblioteca inventada, armada como la deja Organizar: "Biblioteca/<artista con cleanName>/<título>".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { tidy } from '@paila/core/tidy'
import { ArtistSpelling } from '@paila/core/artists'
import { ArtistDict } from '@paila/core/artistdict'
import { fileNameToTags } from '@paila/core/tagactions'
import { alRevesSegunLosTags, completarDesdeNombre, conLaFormaDe, esElMismoDato, esLoQueQuedaEnDisco, noEntraEnUnNombre } from '@paila/core/nombre-en-disco'
import { Changes } from '@paila/core/changes'
import { Organizer, cleanName } from '@paila/core/organizer'
import { leerRevision } from '@paila/core/revision'
import { rulesOf } from '@paila/shared/tidy-profiles'

let dir: string, db: Db
// [dónde, artista, título, disco]
const temas: [string, string | null, string | null, string | null][] = [
  // los casos de su biblioteca: el tag está bien y la carpeta es lo que Windows dejó
  ['Biblioteca/zzoilo _ Aitana/Mon Amour (Remix).opus', 'zzoilo / Aitana', 'Mon Amour (Remix)', null],
  ['Biblioteca/Purple Disco Machine _ Benjamin Ingrosso/Honey Boy.opus', 'Purple Disco Machine / Benjamin Ingrosso', 'Honey Boy', null],
  ['Biblioteca/Boney M/Sunny.mp3', 'Boney M.', 'Sunny', null],
  ['Biblioteca/Robin S/Show Me Love.flac', 'Robin S.', 'Show Me Love', null],
  ['Biblioteca/Tri_xon/LETS GO.flac', 'Tri/xon, Trikk, Dixon', 'LETS GO', null],
  ['Biblioteca/Rossi/Algorithum.aiff', 'Rossi.', 'Algorithum', null],
  ['Biblioteca/DJ Mhark _ Loco Mia/Rumba Samba Mambo.mp3', 'DJ Mhark / Loco Mia', 'Rumba Samba Mambo', null],
  // lo que la carpeta sí sabe sigue andando: los acentos que le faltan al tag
  ['Biblioteca/Babasónicos/Yegua.mp3', 'Babasonicos', 'Yegua', null],
  // un título cortado en 30 letras (tag viejo) con un "?" que el archivo no puede llevar: se completa sin perder el signo
  ['Sueltos/Haddaway - What Is Love_ (Extended Mix Remastered).mp3', 'Haddaway', 'What Is Love? (Extended Mix Re', null],
  // un artista que PAILA completó en una tanda grande (se vuelve a calcular con el nombre del archivo): el archivo no puede llevar "/"
  ['Sueltos/Mau_Ricio - Hope Im Alone.mp3', 'Mau/Ricio', 'Hope Im Alone', null],
  // sin título: Ordenar pregunta «¿quién es?» y sugiere con el nombre del archivo
  ['Descargas/AC_DC - Thunderstruck.mp3', 'AC/DC', null, null],
]
const REHECHO = 10

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-nombres-no-empeoran-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (?, 1, ?, 1000, 1, 'musica', ?, ?, ?, ?, 200)")
  temas.forEach(([rel, a, t, al], i) => ins.run(i + 1, rel, rel.split('.').pop()!, a, t, al))
  // la tanda grande donde PAILA puso ese artista sobre un tag vacío (y otros 20 cambios, para que cuente como del asistente)
  const j = db.prepare("INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at) VALUES (1, ?, ?, ?, NULL, ?, '2026-12-01T00:00:00.000Z')")
  j.run(REHECHO, temas[REHECHO - 1][0], 'artist', 'Mau/Ricio')
  for (let i = 0; i < 20; i++) j.run(1, temas[0][0], 'year', '2021')
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la vara: qué es «lo que quedó del dato al guardarlo como nombre»', () => {
  it('lo es cuando el dato lleva signos que un nombre no puede llevar y lo nuevo es lo mismo sin ellos', () => {
    for (const dato of ['zzoilo / Aitana', 'Boney M.', 'Tri/xon', 'KAS:ST', '¿Qué?', 'AC/DC', 'Rossi.', '"Heroes"', '.38 Special']) {
      expect(noEntraEnUnNombre(dato)).toBe(true)
      expect(esLoQueQuedaEnDisco(cleanName(dato), dato), dato).toBe(true) // como lo escribe Organizar
    }
    // como lo escriben otros programas: un guion, un espacio o nada
    expect(esLoQueQuedaEnDisco('zzoilo - Aitana', 'zzoilo / Aitana')).toBe(true)
    expect(esLoQueQuedaEnDisco('zzoilo Aitana', 'zzoilo / Aitana')).toBe(true)
    expect(esLoQueQuedaEnDisco('ACDC', 'AC/DC')).toBe(true)
    expect(esLoQueQuedaEnDisco('boney m', 'Boney M.')).toBe(true)
  })
  it('no lo es un cambio que conserva los signos, cambia letras, o parte de un dato que entra entero en un nombre', () => {
    expect(esLoQueQuedaEnDisco('Boney M.', 'BONEY M.')).toBe(false)
    expect(esLoQueQuedaEnDisco('Zzoilo / Aitana', 'zzoilo / Aitana')).toBe(false)
    expect(esLoQueQuedaEnDisco('J Balvin', 'Balvin')).toBe(false)
    expect(esLoQueQuedaEnDisco('Babasónicos', 'Babasonicos')).toBe(false)
    expect(esLoQueQuedaEnDisco('Jay Z', 'Jay-Z')).toBe(false) // el guion entra en un nombre: no es cosa del disco
    expect(esLoQueQuedaEnDisco('AC/DC', 'AC_DC')).toBe(false) // al revés es una mejora
    expect(noEntraEnUnNombre('will.i.am')).toBe(false)
    expect(esLoQueQuedaEnDisco('Tema', null)).toBe(false)
  })
  it('completar un dato cortado no toca lo que el dato ya tenía', () => {
    expect(completarDesdeNombre('What Is Love? (Extended Mix Re', 'What Is Love_ (Extended Mix Remastered)')).toBe('What Is Love? (Extended Mix Remastered)')
    expect(completarDesdeNombre('Voy A Bailar A La Nave Del Olv', 'Voy A Bailar A La Nave Del Olvido')).toBe('Voy A Bailar A La Nave Del Olvido')
    expect(completarDesdeNombre('Otra cosa', 'Nada que ver')).toBeNull()
  })
})

describe('la carpeta no le gana al tag del que salió (donde nacía: ArtistSpelling)', () => {
  it('una carpeta que es lo que quedó del tag no es «la forma buena» de ese artista', () => {
    const s = new ArtistSpelling()
    // la última es de otro programa: puso " - " donde iban los dos puntos (8 temas de un disco quedaron así el 08/12)
    const casos = [['zzoilo / Aitana', 'zzoilo _ Aitana'], ['Boney M.', 'Boney M'], ['Robin S.', 'Robin S'], ['David Firman: Royal Philharmonic Orchestra', 'David Firman - Royal Philharmonic Orchestra']]
    for (const [tag, carpeta] of casos) { s.addTag(tag); s.addFolder(carpeta) }
    expect(s.fix('David Firman: Royal Philharmonic Orchestra, Philharmonic Academy Of Rome Chorus', true)).toBe('David Firman: Royal Philharmonic Orchestra, Philharmonic Academy Of Rome Chorus')
    for (const [tag] of casos) {
      expect(s.fix(tag, true), tag).toBe(tag) // regla «acentos», la de fábrica
      expect(s.fix(tag), tag).toBe(tag) // regla «mayúsculas» (Estricto)
      expect(s.best(tag) ?? tag, tag).toBe(tag) // la carpeta no le enseña nada nuevo
    }
  })
  it('ni otros tags que ya quedaron escritos así: dos «Robin S» no le sacan el punto a «Robin S.»', () => {
    const s = new ArtistSpelling()
    for (const a of ['Robin S', 'Robin S', 'Robin S.']) s.addTag(a)
    expect(s.fix('Robin S.')).toBe('Robin S.')
  })
  it('la carpeta sigue diciendo lo que sí sabe: acentos y mayúsculas', () => {
    const s = new ArtistSpelling()
    s.addFolder('Babasónicos'); s.addTag('Babasonicos'); s.addFolder('No Te Va Gustar')
    expect(s.fix('Babasonicos', true)).toBe('Babasónicos')
    expect(s.fix('no te va gustar')).toBe('No Te Va Gustar')
  })
})

describe('Arreglar nombres (lo que Ordenar suma sola y tildada) con una biblioteca como la deja Organizar', () => {
  const de = (r: ReturnType<typeof tidy>, rel: string, campo: string) => r.changes.find((c) => c.rel === rel && c.field === campo)
  for (const perfil of ['de fábrica', 'estricto'] as const) {
    it(`ningún tag pasa a ser lo que quedó de él en la carpeta o en el archivo (${perfil})`, () => {
      const r = tidy(db, undefined, undefined, perfil === 'estricto' ? rulesOf('rajatabla') : undefined)
      const peores = r.changes.filter((c) => esLoQueQuedaEnDisco(c.to, c.from))
      expect(peores.map((c) => `${c.field}: ${c.from} → ${c.to}`)).toEqual([])
      // los de su biblioteca, uno por uno
      for (const [rel] of temas.slice(0, 7)) expect(de(r, rel, 'artist'), rel).toBeUndefined()
    })
  }
  it('lo que la carpeta sí sabe se sigue proponiendo', () => {
    expect(de(tidy(db), 'Biblioteca/Babasónicos/Yegua.mp3', 'artist')?.to).toBe('Babasónicos')
  })
  it('el título cortado en 30 letras se completa con el archivo sin perder el «?» que el archivo no puede llevar', () => {
    expect(de(tidy(db), 'Sueltos/Haddaway - What Is Love_ (Extended Mix Remastered).mp3', 'title')?.to).toBe('What Is Love? (Extended Mix Remastered)')
  })
})

describe('los otros lugares que copian un nombre a un tag', () => {
  it('lo que PAILA había completado no se rehace con el nombre del archivo cuando eso es solo lo que quedó del tag', () => {
    expect(tidy(db).changes.filter((c) => c.id === REHECHO && c.field === 'artist')).toEqual([])
  })
  it('la carta «¿quién es?» sugiere el nombre del archivo solo para el dato que falta: el que sirve va como está en el tag', () => {
    const changes = new Changes(db, () => null, 'ffmpeg', path.join(dir, 'resguardo'))
    const q = leerRevision(db, changes, new Organizer(db, () => null), null).decidir.filter((c) => c.tipo === 'quien')
    expect(q.map((c) => c.sugerido)).toEqual([{ artista: 'AC/DC', titulo: 'Thunderstruck' }])
  })
  it('«Nombre → Tags» a mano no le saca al tag lo que el archivo no puede llevar, y lo demás lo completa', () => {
    const t = { id: 1, rel: 'M/AC_DC - Who Made Who_.mp3', title: 'Who Made Who?', artist: 'AC/DC', albumArtist: null, album: null, track: null, year: null, genre: null }
    expect(fileNameToTags([t], '%artista% - %titulo%')).toEqual([])
    expect(fileNameToTags([{ ...t, artist: null, title: 'Otro' }], '%artista% - %titulo%')).toEqual([{ id: 1, field: 'artist', value: 'AC_DC' }, { id: 1, field: 'title', value: 'Who Made Who_' }])
  })
  it('el diccionario no aprende de una propuesta aceptada que era solo la forma de la carpeta; de lo escrito a mano, sí', () => {
    const d = new ArtistDict(db)
    expect(d.learn('Boney M.', 'Boney M', 'aceptado')).toBe(0)
    expect(d.learn('Tri/xon, Trikk', 'Tri_xon, Trikk', 'aceptado')).toBe(0)
    expect(d.learn('Balvin', 'J Balvin', 'aceptado')).toBe(1)
    expect(d.learn('Rossi.', 'Rossi', 'edicion')).toBe(1)
    d.remove('Balvin'); d.remove('Rossi.')
  })
})

// Segunda ronda (26/12): la regla entera. Un nombre de carpeta o de archivo enseña acentos, mayúsculas y el artículo; nunca saca,
// pone ni cambia un signo del tag. Y la mitad de "A - B.mp3" que ya es un tag del tema no es el dato que falta.
describe('la regla: de un nombre, solo acentos, mayúsculas y artículo', () => {
  it('conLaFormaDe deja cada signo del dato donde estaba', () => {
    expect(conLaFormaDe('Babasonicos.', 'Babasónicos')).toBe('Babasónicos.')
    expect(conLaFormaDe('Dr. Dre', 'Dr Dre')).toBe('Dr. Dre')
    expect(conLaFormaDe('KONGA', "La K'onga")).toBe("La K'onga") // el signo que el nombre tiene y el dato no, se suma
    expect(conLaFormaDe('Fire', 'Fire!')).toBe('Fire!')
    expect(conLaFormaDe('Fire', 'Fire!', true)).toBe('Fire') // para un pedazo de una lista: sin sumar signos
    expect(conLaFormaDe("L'Impératrice", 'L’impératrice')).toBe("L'impératrice") // el signo del dato no se cambia por otro
    expect(conLaFormaDe('boney m.', 'The Boney M')).toBe('The Boney M.')
    expect(conLaFormaDe('AC/DC', 'The AC_DC')).toBe('The AC/DC')
    expect(conLaFormaDe('zzoilo / aitana', 'Zzoilo _ Aitana')).toBe('Zzoilo / Aitana')
    expect(conLaFormaDe('zzoilo aitana', 'Zzoilo _ Aitana')).toBe('Zzoilo Aitana') // el "_" es del disco: no se le suma a nadie
    expect(conLaFormaDe('Los Gardelitos', 'Gardelitos')).toBeNull() // el artículo se agrega, no se saca
    expect(conLaFormaDe('Balvin', 'J Balvin')).toBeNull()
  })
  it('«Dr. Dre» en la carpeta «Dr Dre» no pierde el punto del medio, en ningún perfil', () => {
    const s = new ArtistSpelling()
    s.addTag('Dr. Dre'); s.addFolder('Dr Dre')
    expect(s.fix('Dr. Dre', true)).toBe('Dr. Dre')
    expect(s.fix('Dr. Dre')).toBe('Dr. Dre')
    expect(s.fix('dr. dre')).toBe('Dr. Dre') // las mayúsculas de la carpeta sí, con el punto del tag
  })
  it('«Babasonicos.» con la carpeta «Babasónicos» gana el acento y conserva su punto', () => {
    const s = new ArtistSpelling()
    s.addTag('Babasonicos.'); s.addFolder('Babasónicos')
    expect(s.fix('Babasonicos.', true)).toBe('Babasónicos.')
  })
  it('la carpeta «Fire!» no le pone el signo a «Earth, Wind & Fire», y un artista que tiene su carpeta entera no se parte', () => {
    const s = new ArtistSpelling()
    s.addTag('Earth, Wind & Fire'); s.addFolder('Fire!')
    expect(s.fix('Earth, Wind & Fire', true)).toBe('Earth, Wind & Fire')
    expect(s.fix('Earth, Wind & Fire')).toBe('Earth, Wind & Fire')
    // con tags «Fire!» que ganarían por mayoría: el entero tiene su carpeta y es un solo nombre
    const t = new ArtistSpelling()
    for (const a of ['Fire!', 'Fire!', 'Fire!', 'Earth, Wind & Fire']) t.addTag(a)
    t.addFolder('Earth, Wind & Fire')
    expect(t.fix('Earth, Wind & Fire')).toBe('Earth, Wind & Fire')
    expect(t.fix('Otro, Fire')).toBe('Otro, Fire!') // una lista de verdad sigue arreglándose por partes, con lo que dicen los tags
    // y un nombre solo sí toma el signo de su carpeta
    const u = new ArtistSpelling()
    u.addTag('KONGA'); u.addFolder("La K'onga")
    expect(u.fix('KONGA')).toBe("La K'onga")
  })
  it('el artículo de la carpeta se agrega, pero el signo del tag queda (perfil Estricto)', () => {
    const s = new ArtistSpelling()
    s.addTag('Boney M.'); s.addFolder('The Boney M'); s.addTag('AC/DC'); s.addFolder('The AC_DC')
    expect(s.fix('Boney M.')).toBe('The Boney M.')
    expect(s.fix('AC/DC')).toBe('The AC/DC')
    expect(s.fix('Boney M.', true)).toBe('Boney M.')
  })
  it('con el artículo adelante sigue siendo «lo que quedó del tag»: el diccionario no lo aprende y «Nombre → Tags» no lo pisa', () => {
    expect(esLoQueQuedaEnDisco('The Boney M', 'Boney M.')).toBe(true)
    expect(esLoQueQuedaEnDisco('The AC_DC', 'AC/DC')).toBe(true)
    expect(esLoQueQuedaEnDisco('The Boney M.', 'Boney M.')).toBe(false) // con el punto es otra cosa: agrega el artículo
    expect(new ArtistDict(db).learn('Boney M.', 'The Boney M', 'aceptado')).toBe(0)
    const t = { id: 1, rel: 'M/The AC_DC - Thunderstruck.mp3', title: 'Thunderstruck', artist: 'AC/DC', albumArtist: null, album: null, track: null, year: null, genre: null }
    expect(fileNameToTags([t], '%artista% - %titulo%')).toEqual([])
  })
})

describe('cuál mitad de «A - B.mp3» es el artista: la que ya es un tag del tema no es el dato que falta', () => {
  it('se compara como lo recorta el disco', () => {
    expect(esElMismoDato('AC_DC', 'AC/DC')).toBe(true)
    expect(esElMismoDato('Boney M', 'Boney M.')).toBe(true)
    expect(esElMismoDato('pulp', 'Pulp')).toBe(true)
    expect(esElMismoDato('Pulpo', 'Pulp')).toBe(false)
    expect(alRevesSegunLosTags('Highway', 'Pulp', null, 'Highway')).toBe(true)
    expect(alRevesSegunLosTags('Thunderstruck', 'AC_DC', 'AC/DC', null)).toBe(true)
    expect(alRevesSegunLosTags('Pulp', 'Highway', null, 'Highway')).toBe(false)
    expect(alRevesSegunLosTags('Uno', 'Uno', null, 'Uno')).toBe(false) // las dos mitades iguales no dicen nada
  })
  describe('con una biblioteca inventada', () => {
    let d2: string, b: Db
    const rels = ['Sueltos/Highway - Pulp.mp3', 'Otros/Thunderstruck - AC_DC.mp3', 'Mas/Sunny - Boney M.mp3', 'Descargas/Highway - AC_DC.flac']
    beforeAll(() => {
      d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-nombres-mitades-'))
      b = openDb(path.join(d2, 'paila.db'))
      b.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
      b.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
      const ins = b.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (?, 1, ?, 1000, 1, 'musica', ?, ?, ?, 200)")
      ins.run(1, rels[0], 'mp3', null, 'Highway')
      ins.run(2, rels[1], 'mp3', 'AC/DC', null)
      ins.run(3, rels[2], 'mp3', 'Boney M.', null)
      ins.run(4, rels[3], 'flac', null, 'Highway')
    })
    afterAll(() => { b.close(); fs.rmSync(d2, { recursive: true, force: true }) })
    const propone = (id: number) => { const r = tidy(b); return [...new Set([...r.changes.filter((c) => c.id === id), ...r.review.filter((c) => c.id === id)].map((c) => `${c.field}: ${c.to}`))] }

    it('«Highway - Pulp.mp3» con título «Highway» y sin artista: el artista es Pulp, no Highway', () => {
      expect(propone(1)).toEqual(['artist: Pulp'])
    })
    it('«Thunderstruck - AC_DC.mp3» con artista «AC/DC» y sin título: el título es Thunderstruck, y el artista no se toca', () => {
      expect(propone(2)).toEqual(['title: Thunderstruck'])
      expect(propone(3)).toEqual(['title: Sunny'])
    })
    it('la carta «¿quién es?»: «Highway - AC_DC.flac» con título «Highway» no sugiere Highway / Highway', () => {
      const changes = new Changes(b, () => null, 'ffmpeg', path.join(d2, 'resguardo'))
      const q = leerRevision(b, changes, new Organizer(b, () => null), null).decidir.filter((c) => c.tipo === 'quien')
      expect(Object.fromEntries(q.map((c) => [c.rel, c.sugerido]))).toEqual({
        [rels[0]]: { artista: 'Pulp', titulo: 'Highway' }, [rels[1]]: { artista: 'AC/DC', titulo: 'Thunderstruck' },
        [rels[2]]: { artista: 'Boney M.', titulo: 'Sunny' }, [rels[3]]: { artista: 'AC DC', titulo: 'Highway' },
      })
    })
  })
})
