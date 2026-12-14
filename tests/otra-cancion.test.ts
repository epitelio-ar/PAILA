// Corregir lo que PAILA escribió desde otra canción (core/otra-cancion.ts, scripts/corregir-otra-cancion.ts; bitácora
// docs/pruebas/2026-12-13-correccion-30.md): quiénes están afectados según el diario, qué es cada archivo de verdad (el tema de sus
// tags o la otra canción mal nombrada), el disco original del tema, qué se propone para cada dato (lo de antes, lo que coincide con
// algún lanzamiento del tema, el disco original o vaciar) y que se arme en Cambios pendientes con su nota, sin tocar archivos.
// Cada caso de las dos revisiones a mano tiene su prueba.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { paraAplicar } from '@paila/core/aplicar'
import { pendingRows } from '@paila/core/changes-meta'
import { notaTexto } from '@paila/core/changes-nota'
import { afectados, armar, corregir, corregirTapa, discoOriginal, edicionesDe, escritoDistinto, primerArtista, queEs, tapaDeOtra, type Afectado, type MbGrabacion } from '@paila/core/otra-cancion'
import { ponerIdioma } from '@paila/shared/idioma'

let dir: string
let db: Db

/** Un tema con sus tags de hoy, lo que contestó MusicBrainz por el sonido y lo que el diario dice que escribió PAILA. */
function tema(t: { artist: string; title: string; album?: string | null; year?: string | null; genre?: string | null }, sonido: { title: string; artist: string },
  diario: { field: string; before: string | null; after: string | null; source?: string | null; undone?: boolean }[]): number {
  const id = Number(db.prepare(`INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title, album, year, genre)
    VALUES (1, ?, 100, 1, 'musica', 'mp3', 'mp3', ?, ?, ?, ?, ?)`).run(`${t.artist}/${t.title}.mp3`, t.artist, t.title, t.album ?? null, t.year ?? null, t.genre ?? null).lastInsertRowid)
  db.prepare("INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, 'ok', ?, '2026-12-01')").run(id, JSON.stringify({ ...sonido, sonido: true, album: 'X', year: '1990' }))
  for (const d of diario) {
    const j = Number(db.prepare(`INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at, undone_at) VALUES (1, ?, 'x', ?, ?, ?, '2026-12-08', ?)`)
      .run(id, d.field, d.before, d.after, d.undone ? '2026-12-09' : null).lastInsertRowid)
    if (d.source !== null) db.prepare('INSERT INTO journal_source (journal_id, source) VALUES (?, ?)').run(j, d.source ?? 'internet')
  }
  return id
}

const afectado = (campos: Afectado['campos'], extra: Partial<Afectado> = {}): Afectado => ({ fileId: 1, rel: 'a.mp3', artist: 'Michael Jackson', title: 'Billie Jean', duration: 290, otra: { titulo: 'Vietnam', artista: 'Jimmy Cliff' }, campos, ...extra })
const escrito = (field: 'album' | 'year' | 'genre' | 'track', ahora: string | null, antes: string | null = null) => ({ field, ahora, antes, at: '2026-12-08' })

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-otra-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'S', '', 'X:'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01')")
  ponerIdioma('es')
})
afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('quiénes están afectados', () => {
  it('lo que puso internet desde otra canción y sigue igual; no lo de Géneros, lo deshecho, lo cambiado después ni lo que es el mismo tema', () => {
    const billie = tema({ artist: 'Michael Jackson', title: 'Billie Jean', album: 'Jimmy Cliff', year: '1985', genre: 'Pop' }, { title: 'Vietnam', artist: 'Jimmy Cliff' }, [
      { field: 'genre', before: null, after: 'Pop', source: 'generos' }, // Géneros no sale de la otra canción
      { field: 'year', before: null, after: '1985' }, { field: 'album', before: null, after: 'Jimmy Cliff' }])
    tema({ artist: 'X', title: 'Deshecho', album: 'Otro' }, { title: 'Nada que ver', artist: 'Y' }, [{ field: 'album', before: null, after: 'Otro', undone: true }])
    tema({ artist: 'X', title: 'Cambiado', album: 'Lo puse yo' }, { title: 'Nada que ver', artist: 'Y' }, [{ field: 'album', before: null, after: 'De la otra' }])
    tema({ artist: 'X', title: 'Igual', album: 'Bien' }, { title: 'Igual', artist: 'X' }, [{ field: 'album', before: null, after: 'Bien' }]) // la misma canción
    // "Finjeme" / "Fingeme" (Marejada): el mismo tema escrito distinto, no otra canción
    tema({ artist: 'Marejada', title: 'Finjeme', album: 'Lo que me gusta' }, { title: 'Fingeme', artist: 'Marejada' }, [{ field: 'album', before: null, after: 'Lo que me gusta' }])
    const a = afectados(db)
    expect(a.map((x) => x.fileId)).toEqual([billie])
    expect(a[0].otra).toEqual({ titulo: 'Vietnam', artista: 'Jimmy Cliff' })
    expect(a[0].campos.map((c) => [c.field, c.ahora, c.antes])).toEqual([['album', 'Jimmy Cliff', null], ['year', '1985', null]])
  })

  it('lo de antes es lo que tenía antes de la primera vez que PAILA lo cambió', () => {
    tema({ artist: 'A', title: 'Uno', album: 'C' }, { title: 'Dos', artist: 'B' }, [{ field: 'album', before: 'Original', after: 'B' }, { field: 'album', before: 'B', after: 'C' }])
    expect(afectados(db)[0].campos[0]).toMatchObject({ field: 'album', ahora: 'C', antes: 'Original' })
  })

  it('el mismo tema escrito distinto: una letra, mismo artista y título largo', () => {
    expect(escritoDistinto({ artist: 'Marejada', title: 'Finjeme' }, { artist: 'Marejada', title: 'Fingeme' })).toBe(true)
    expect(escritoDistinto({ artist: 'Michael Jackson', title: 'Billie Jean' }, { artist: 'Jimmy Cliff', title: 'Vietnam' })).toBe(false)
    expect(escritoDistinto({ artist: 'Babasónicos', title: 'Los Hippies' }, { artist: 'Babasónicos', title: 'Los calientes' })).toBe(false)
    expect(escritoDistinto({ artist: 'X', title: 'Roar' }, { artist: 'X', title: 'Road' })).toBe(false) // corto: no alcanza
  })

  it('el artista de la otra canción, sin los otros pegados', () => {
    expect(primerArtista('Sugar RaySuper Cat')).toBe('Sugar Ray')
    expect(primerArtista('Ariana GrandeCashmere Cat')).toBe('Ariana Grande')
    expect(primerArtista('Paul McCartney')).toBe('Paul McCartney')
    expect(primerArtista('DeBarge')).toBe('DeBarge')
    expect(primerArtista('Jimmy Cliff')).toBe('Jimmy Cliff')
  })
})

// ---------- datos de internet, armados como los contesta MusicBrainz ----------
type Ed = { disco: string; fecha: string; tipo?: string; sec?: string[]; status?: string; artista?: string; grupo?: string }
/** Una grabación con sus ediciones (una por disco). */
const grab = (title: string, artista: string, eds: Ed[], extra: Partial<MbGrabacion> = {}): MbGrabacion => ({
  id: `${title}-${eds.map((e) => e.disco).join()}`, title, 'artist-credit': [{ name: artista }], ...extra,
  releases: eds.map((e, i) => ({ id: `r${i}-${e.disco}`, title: e.disco, date: e.fecha, status: e.status ?? 'Official', 'artist-credit': [{ name: e.artista ?? artista }],
    'release-group': { id: e.grupo ?? `g-${e.disco}`, title: e.disco, 'primary-type': e.tipo ?? 'Album', 'secondary-types': e.sec ?? [], 'first-release-date': e.fecha } })),
})
/** Una grabación de la huella de AcoustID: título, artista, duración y cuántas veces se mandó. */
const hr = (title: string, artista: string, duration: number | null, sources: number) => ({ id: `${title}-${duration}`, title, duration, sources, artists: [{ name: artista }] })
const billieJean = [
  grab('Billie Jean', 'Michael Jackson', [{ disco: 'Thriller', fecha: '1982-11-30' }, { disco: 'Billie Jean', fecha: '1983-01-02', tipo: 'Single' }], { deHuella: true }),
  grab('Billie Jean', 'Michael Jackson', [{ disco: 'Thriller 25', fecha: '2008-02-08' }, { disco: 'Number Ones', fecha: '2003-11-17', sec: ['Compilation'] },
    { disco: 'Live in Bucharest', fecha: '1992', sec: ['Live'], status: 'Bootleg' }, { disco: 'Now 10', fecha: '1985', sec: ['Compilation'], artista: 'Various Artists' }]),
]

describe('qué es el archivo de verdad', () => {
  const billie = { artist: 'Michael Jackson', title: 'Billie Jean', duration: 294, otra: { titulo: 'Vietnam', artista: 'Jimmy Cliff' } }
  it('el tema de sus tags, si la huella lo conoce más veces que la otra canción (alguien le asoció "Vietnam" una vez)', () => {
    expect(queEs(billie, { huella: [{ score: 0.977, recordings: [hr('Vietnam', 'Jimmy Cliff', 291, 1), hr('Billie Jean', 'Michael Jackson', 294, 872)] }], grabaciones: [] })).toEqual({ es: 'este' })
  })
  it('la otra canción, si la huella solo conoce esa ("Sueño con amarte" → "No me dejes sin tu amor", Grupo Red)', () => {
    const t = { artist: 'Grupo Red', title: 'Sueño Con Amarte', duration: 168.5, otra: { titulo: 'No me dejes sin tu amor', artista: 'Grupo Red' } }
    expect(queEs(t, { huella: [{ score: 0.939, recordings: [hr('No me dejes sin tu amor', 'Grupo Red', 168, 2)] }], grabaciones: [] })).toEqual({ es: 'otra', porque: 'soloOtra' })
  })
  it('salvo que la otra se haya mandado una sola vez y MusicBrainz conozca el tema por su nombre ("Esa malvada", Volcan)', () => {
    const t = { artist: 'Volcan', title: 'Esa Malvada', duration: 177.5, otra: { titulo: 'Rock Man', artista: 'Backing Track' } }
    const huella = [{ score: 0.983, recordings: [hr('Rock Man', 'Backing Track', 176.5, 1)] }]
    expect(queEs(t, { huella, grabaciones: [grab('Esa malvada', 'Volcan', [{ disco: 'Verano tropical', fecha: '1998', sec: ['Compilation'] }])] })).toEqual({ es: 'este' })
    expect(queEs(t, { huella, grabaciones: [] })).toEqual({ es: 'otra', porque: 'soloOtra' })
    // "Porque te amo" (La Cumbia): la otra ("Siento que me amas", Amar Azul) se mandó 35 veces
    const c = { artist: 'La Cumbia', title: 'Porque te Amo', duration: 219.5, otra: { titulo: 'Siento que me amas', artista: 'Amar Azul' } }
    expect(queEs(c, { huella: [{ score: 1, recordings: [hr('Siento que me amas', 'Amar Azul', null, 35)] }], grabaciones: [grab('Porque te amo', 'La Cumbia', [])] })).toEqual({ es: 'otra', porque: 'soloOtra' })
  })
  it('la que dura como el archivo, si la otra no: "Last Step" dura 453 s, el archivo 457 y "1999 (Stonebridge dub)" 458', () => {
    const t = { artist: 'Ramon Tapia', title: 'Last Step', duration: 456.8, otra: { titulo: '1999 (Stonebridge 1999 dub mix)', artista: 'Four Unusual Suspects' } }
    expect(queEs(t, { huella: [{ score: 1, recordings: [hr('Last Step', 'Ramon Tapia', 453, 7), hr('1999 (Stonebridge 1999 dub mix)', 'Four Unusual Suspects', 457.6, 23)] }], grabaciones: [] })).toEqual({ es: 'otra', porque: 'duracion' })
    // "Feel This Way" (Truncate) dura lo mismo que el archivo y "Mission Creep" 12 s más, aunque se mandó más veces
    const f = { artist: 'Truncate', title: 'Feel This Way', duration: 303.4, otra: { titulo: 'Mission Creep', artista: 'Hybris' } }
    expect(queEs(f, { huella: [{ score: 0.999, recordings: [hr('Mission Creep', 'Hybris', 315.3, 3), hr('Feel This Way', 'Truncate', 303, 2)] }], grabaciones: [] })).toEqual({ es: 'este' })
  })
  it('sin duraciones para comparar, la que se mandó más veces ("The Unforgiven" 10, "Lily the Pink" 1)', () => {
    const t = { artist: 'Metallica', title: 'The Unforgiven', duration: 258.7, otra: { titulo: 'Lily the Pink', artista: 'The Scaffold' } }
    expect(queEs(t, { huella: [{ score: 1, recordings: [hr('The Reflex', 'Duran Duran', 263, 1), hr('The Unforgiven', 'Metallica', null, 7), hr('Lily the Pink', 'The Scaffold', 261.7, 1), hr('The Unforgiven', 'Metallica', null, 3)] }], grabaciones: [] })).toEqual({ es: 'este' })
    expect(queEs(t, { huella: [{ score: 1, recordings: [hr('The Unforgiven', 'Metallica', null, 1), hr('Lily the Pink', 'The Scaffold', null, 4)] }], grabaciones: [] })).toEqual({ es: 'otra', porque: 'masVeces' })
  })
})

describe('el disco original', () => {
  const orig = (title: string, artist: string, recs: MbGrabacion[]) => discoOriginal({ title }, edicionesDe({ artist, title }, recs))
  it('el álbum donde salió, no la reedición aniversario, el simple, un vivo ni una recopilación ("Billie Jean" → Thriller, 1982)', () => {
    expect(orig('Billie Jean', 'Michael Jackson', billieJean)).toMatchObject({ disco: 'Thriller', anio: '1982' })
  })
  it('el simple de adelanto sale antes: si el álbum salió hasta un año después, va el álbum; si no, el simple', () => {
    expect(orig('Roar', 'Katy Perry', [grab('Roar', 'Katy Perry', [{ disco: 'Roar', fecha: '2013-08-12', tipo: 'Single' }, { disco: 'PRISM', fecha: '2013-10-21' }])])).toMatchObject({ disco: 'PRISM', anio: '2013' })
    expect(orig('Chantaje', 'Shakira', [grab('Chantaje', 'Shakira', [{ disco: 'Chantaje', fecha: '2016-10-28', tipo: 'Single' }, { disco: 'El Dorado', fecha: '2017-05-26' }])])).toMatchObject({ disco: 'El Dorado', anio: '2017' })
    expect(orig('Tema', 'Xavi', [grab('Tema', 'Xavi', [{ disco: 'Tema', fecha: '2015-03-01', tipo: 'Single' }, { disco: 'Disco', fecha: '2018-05-01' }])])).toMatchObject({ disco: 'Tema', anio: '2015' })
    // un simple que nunca entró en un álbum ("Que tire pa lante"; las recopilaciones no cuentan)
    expect(orig('Que tire pa lante', 'Daddy Yankee', [grab('Que tire pa lante', 'Daddy Yankee', [{ disco: 'Que tire pa lante', fecha: '2019-10-18', tipo: 'Single' }, { disco: 'Bailando en la oficina', fecha: '2019-11-15', sec: ['Compilation'] }])]))
      .toMatchObject({ disco: 'Que tire pa lante', anio: '2019' })
  })
  it('una fecha con solo el año va después de las de ese año con día ("thank u, next" antes que "Thank U, Next: Reworked")', () => {
    expect(orig('bloodline', 'Ariana Grande', [grab('bloodline', 'Ariana Grande', [{ disco: 'Thank U, Next: Reworked', fecha: '2019' }, { disco: 'thank u, next', fecha: '2019-02-08' }])])).toMatchObject({ disco: 'thank u, next' })
  })
  it('una banda de sonido del artista sí, una de varios artistas no ("Boss Bitch" → su simple, no "Birds of Prey: The Album")', () => {
    expect(orig('Boss Bitch', 'Doja Cat', [grab('Boss Bitch', 'Doja Cat', [{ disco: 'Boss Bitch', fecha: '2020-01-23', tipo: 'Single', sec: ['Soundtrack'] },
      { disco: 'Birds of Prey: The Album', fecha: '2020-02-07', sec: ['Soundtrack'], artista: 'Various Artists' }])])).toMatchObject({ disco: 'Boss Bitch', anio: '2020' })
  })
  it('un disco de remixes solo si el tema es un remix ("Bowie in Harmony (FJAAK Remix)" → Alientronic Rmxs 2)', () => {
    const remix = [grab('Bowie in Harmony (Fjaak remix)', 'Ellen Allien', [{ disco: 'Alientronic Rmxs 2', fecha: '2019-09-27', tipo: 'EP', sec: ['Remix'] }, { disco: 'Alientronic Rmxs 2.1', fecha: '2019-09-27', tipo: 'Single', sec: ['Remix'] }])]
    expect(orig('Bowie in Harmony (FJAAK Remix)', 'Ellen Allien', remix)).toMatchObject({ disco: 'Alientronic Rmxs 2', anio: '2019' })
    expect(orig('Tema', 'Xavi', [grab('Tema', 'Xavi', [{ disco: 'Remixes', fecha: '2019', tipo: 'EP', sec: ['Remix'] }])])).toBeNull()
  })
  it('una caja o un simple de dos temas no; otra canción del mismo artista tampoco', () => {
    expect(orig('Bron-Y-Aur Stomp', 'Led Zeppelin', [grab('Bron‐Y‐Aur Stomp', 'Led Zeppelin', [{ disco: 'Bron‐Y‐Aur‐Stomp / Out on the Tiles', fecha: '1970', tipo: 'Single' }, { disco: 'Led Zeppelin III', fecha: '1970-10-05' }]),
      grab('Ramble On', 'Led Zeppelin', [{ disco: 'Led Zeppelin II', fecha: '1969-10-22' }], { deHuella: true })])).toMatchObject({ disco: 'Led Zeppelin III', anio: '1970' })
    // de la huella vale el nombre parecido (la misma grabación escrita distinto), por el nombre solo el mismo
    expect(edicionesDe({ artist: 'Led Zeppelin', title: 'Bron-Y-Aur Stomp' }, [grab('Bron‐Yr‐Aur Stomp', 'Led Zeppelin', [{ disco: 'Led Zeppelin III', fecha: '1970' }])]).map((e) => e.disco)).toEqual(['Led Zeppelin III'])
  })
})

describe('qué se propone', () => {
  const eds = (title: string, artist: string, recs: MbGrabacion[]) => edicionesDe({ artist, title }, recs)
  it('lo de antes, si tenía algo', () => {
    expect(corregir(afectado([escrito('album', 'Jimmy Cliff', 'Thriller')]), [])).toMatchObject([{ field: 'album', valor: 'Thriller', de: 'antes' }])
  })

  it('el disco original y su año (Billie Jean: Thriller 1982, no Thriller 25)', () => {
    expect(corregir(afectado([escrito('album', 'Jimmy Cliff'), escrito('year', '1985')]), eds('Billie Jean', 'Michael Jackson', billieJean)).map((c) => [c.field, c.valor, c.de]))
      .toEqual([['album', 'Thriller', 'musicbrainz'], ['year', '1982', 'musicbrainz']])
  })

  it('un simple que se llama como el tema va escrito como el título del tema', () => {
    const qtpl = eds('Que Tire Pa Lante', 'Daddy Yankee', [grab('Que tire pa lante', 'Daddy Yankee', [{ disco: 'Que tire pa lante', fecha: '2019-10-18', tipo: 'Single' }])])
    expect(corregir(afectado([escrito('album', 'PB.DB The Mixtape')], { title: 'Que Tire Pa Lante', artist: 'Daddy Yankee' }), qtpl)).toMatchObject([{ valor: 'Que Tire Pa Lante' }])
  })

  it('lo que coincide con algún lanzamiento de este tema queda, aunque no sea el original (el autor, 13/12)', () => {
    // "All Up To You": La revolución (Wisin & Yandel, que están en el tema) y 2009 son de este tema; el original es The Last
    const allUp = eds('All Up To You (La Revolucion)', 'Aventura & Akon', [grab('All Up 2 You', 'Aventura', [{ disco: 'The Last', fecha: '2009-04-14' }], { deHuella: true, 'artist-credit': [{ name: 'Aventura' }, { name: 'Akon' }, { name: 'Wisin & Yandel' }] }),
      { ...grab('All Up 2 You', 'Aventura', [{ disco: 'La revolución', fecha: '2009-05-26', artista: 'Wisin & Yandel' }]), deHuella: true, 'artist-credit': [{ name: 'Aventura' }, { name: 'Wisin & Yandel' }] }])
    expect(corregir(afectado([escrito('album', 'La revolución'), escrito('year', '2009')], { title: 'All Up To You (La Revolucion)', artist: 'Aventura & Akon' }), allUp)).toEqual([])
    // "Sweet Dreams": el disco era de los Thompson Twins y cambia; 1983 es el del disco original y queda
    const sweet = eds('Sweet Dreams (Are Made of This)', 'Eurythmics', [grab('Sweet Dreams (Are Made of This)', 'Eurythmics', [{ disco: 'Sweet Dreams (Are Made of This)', fecha: '1982-12', tipo: 'Single', grupo: 's' }, { disco: 'Sweet Dreams (Are Made of This)', fecha: '1983-01-04' }])])
    expect(corregir(afectado([escrito('album', 'Quick Step & Side Kick'), escrito('year', '1983')], { title: 'Sweet Dreams (Are Made of This)', artist: 'Eurythmics' }), sweet).map((c) => [c.field, c.valor]))
      .toEqual([['album', 'Sweet Dreams (Are Made of This)']])
    // solo el año escrito ("Hot N Cold"): queda si es el de alguno de sus discos; si no, el del original
    const hot = eds('Hot N Cold', 'Katy Perry', [grab('Hot n Cold', 'Katy Perry', [{ disco: 'One of the Boys', fecha: '2008-06-17' }, { disco: 'Hot n Cold', fecha: '2008-11-17', tipo: 'Single' }], { deHuella: true })])
    expect(corregir(afectado([escrito('year', '2008')], { title: 'Hot N Cold', artist: 'Katy Perry' }), hot)).toEqual([])
    expect(corregir(afectado([escrito('year', '2005')], { title: 'Hot N Cold', artist: 'Katy Perry' }), hot)).toMatchObject([{ valor: '2008' }])
    // el disco escrito es el mismo grupo de lanzamiento con otro nombre: queda
    const inv = eds('Feel This Way', 'Truncate', [grab('Feel This Way', 'Truncate', [{ disco: 'INV019', fecha: '2018-02-20', tipo: 'EP', grupo: 'g-inv' }])])
    expect(corregir(afectado([escrito('album', 'Invisible 019')], { title: 'Feel This Way', artist: 'Truncate' }), inv, 'g-inv')).toEqual([])
  })

  it('sin un disco bueno se vacía lo que no coincide con ningún lanzamiento de este tema; lo que coincide queda', () => {
    const hippies = eds('Los Hippies', 'Babasónicos', [grab('Los hippies', 'Babasónicos', [{ disco: 'Carolo', fecha: '2012-08-09', sec: ['Compilation'] }])])
    expect(corregir(afectado([escrito('album', 'Jessico'), escrito('year', '2001')], { title: 'Los Hippies', artist: 'Babasónicos' }), hippies).map((c) => [c.field, c.valor, c.de]))
      .toEqual([['album', null, 'vacio'], ['year', null, 'vacio']])
    expect(corregir(afectado([escrito('album', 'Jessico'), escrito('year', '2012')], { title: 'Los Hippies', artist: 'Babasónicos' }), hippies).map((c) => [c.field, c.valor]))
      .toEqual([['album', null]])
    // nada en internet: se vacía; el género y el número de pista de la otra canción también
    expect(corregir(afectado([escrito('album', 'Floored'), escrito('genre', 'Rock'), escrito('track', '3')]), []).map((c) => [c.field, c.valor, c.de]))
      .toEqual([['album', null, 'vacio'], ['genre', null, 'vacio'], ['track', null, 'vacio']])
  })
})

describe('la tapa del disco de la otra canción', () => {
  it('si el disco cambia, vuelve a la que tenía antes o va la del disco original; sin ninguna, queda', () => {
    const roar = tema({ artist: 'Katy Perry', title: 'Roar', album: 'One of the Boys', year: '2014' }, { title: 'Fingerprints', artist: 'Katy Perry' }, [{ field: 'album', before: null, after: 'One of the Boys' }])
    const bron = tema({ artist: 'Led Zeppelin', title: 'Bron-Y-Aur Stomp', album: 'Led Zeppelin II' }, { title: 'Ramble On', artist: 'Led Zeppelin' }, [{ field: 'album', before: null, after: 'Led Zeppelin II' }])
    const tapa = (id: number, before: string | null, after: string, at: string) => db.prepare("INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at) VALUES (2, ?, 'x', 'cover', ?, ?, ?)").run(id, before, after, at)
    tapa(roar, null, 'boys', '2026-12-08T04:15')
    tapa(bron, 'zep3', 'zep2', '2026-12-08T04:15')
    const [r, b] = afectados(db).sort((x, y) => (x.fileId === roar ? -1 : y.fileId === roar ? 1 : 0))
    expect(tapaDeOtra(db, r)).toEqual({ ahora: 'boys', antes: null })
    expect(tapaDeOtra(db, b)).toEqual({ ahora: 'zep2', antes: 'zep3' })
    const cambia = (a: Afectado) => [{ fileId: a.fileId, field: 'album' as const, ahora: 'x', valor: 'y', de: 'musicbrainz' as const, nota: { tipo: 'otraCancion' as const, campo: 'album', cancion: 'c', de: 'musicbrainz' as const } }]
    expect(corregirTapa(r, tapaDeOtra(db, r), cambia(r), 'prism')).toMatchObject({ field: 'cover', ahora: 'boys', valor: 'prism', de: 'musicbrainz' })
    expect(corregirTapa(b, tapaDeOtra(db, b), cambia(b), 'prism')).toMatchObject({ valor: 'zep3', de: 'antes' })
    // sin la del disco original y sin una de antes, queda la de hoy; y si el disco no cambia, la tapa tampoco
    expect(corregirTapa(r, tapaDeOtra(db, r), cambia(r), null)).toBeNull()
    expect(corregirTapa(r, tapaDeOtra(db, r), [], 'prism')).toBeNull()
    expect(notaTexto({ tipo: 'otraCancion', campo: 'cover', cancion: 'Fingerprints', artista: 'Katy Perry', de: 'musicbrainz' })).toBe('PAILA había puesto la tapa del disco de otra canción (Fingerprints, Katy Perry); esta es la del disco original del tema')
  })
  it('una tapa puesta antes de escribir el disco de la otra canción no es de ese disco', () => {
    const id = tema({ artist: 'A', title: 'Uno', album: 'Malo' }, { title: 'Dos', artist: 'B' }, [{ field: 'album', before: null, after: 'Malo' }])
    db.prepare("INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at) VALUES (2, ?, 'x', 'cover', NULL, 'vieja', '2026-12-01')").run(id)
    expect(tapaDeOtra(db, afectados(db)[0])).toBeNull()
  })
})

describe('Cambios pendientes', () => {
  it('se arman con su nota, como elegidos (no como algo que armó Ordenar sola), y nada se escribe', () => {
    const id = tema({ artist: 'Michael Jackson', title: 'Billie Jean', album: 'Jimmy Cliff', year: '1985' }, { title: 'Vietnam', artist: 'Jimmy Cliff' },
      [{ field: 'year', before: null, after: '1985' }, { field: 'album', before: null, after: 'Jimmy Cliff' }])
    const changes = new Changes(db, () => null, '', path.join(dir, 'resguardo'))
    const [a] = afectados(db)
    const cs = corregir(a, edicionesDe(a, billieJean))
    expect(armar(db, changes, cs)).toBe(2)
    const lista = paraAplicar(db, changes)
    expect(lista.map((p) => [p.fileId, p.field, p.before, p.after, !!p.sola])).toEqual([[id, 'album', 'Jimmy Cliff', 'Thriller', false], [id, 'year', '1985', '1982', false]])
    expect(lista[0].nota).toBe('PAILA había puesto el disco de otra canción (Vietnam, Jimmy Cliff); este es el de MusicBrainz para este tema')
    expect(lista[1].nota).toBe('PAILA había puesto el año de otra canción (Vietnam, Jimmy Cliff); este es el de MusicBrainz para este tema')
    ponerIdioma('en')
    expect(pendingRows(db)[0].nota).toBe("PAILA had set the album of another song (Vietnam, Jimmy Cliff); this is MusicBrainz's for this track")
    ponerIdioma('es')
    // la base sigue igual hasta Aplicar
    expect(db.prepare('SELECT album, year FROM files WHERE id = ?').get(id)).toEqual({ album: 'Jimmy Cliff', year: '1985' })
    // otra herramienta lo vuelve a proponer: la nota de antes ya no vale; descartado, se va
    changes.stage([id], 'album', 'Otro disco')
    expect(pendingRows(db).find((p) => p.field === 'album')?.nota).toBeUndefined()
    changes.discard()
    expect(db.prepare('SELECT COUNT(*) AS n FROM pending_nota').get()).toEqual({ n: 0 })
  })

  it('si el tema cambió desde que se miró, no se arma (lo de hoy ya es tuyo)', () => {
    tema({ artist: 'A', title: 'Uno', album: 'Malo' }, { title: 'Dos', artist: 'B' }, [{ field: 'album', before: null, after: 'Malo' }])
    const changes = new Changes(db, () => null, '', path.join(dir, 'resguardo'))
    const cs = corregir(afectados(db)[0], [])
    db.exec("UPDATE files SET album = 'Lo cambié yo'")
    expect(armar(db, changes, cs)).toBe(0)
  })

  // revisión de código del 13/12, m9: la nota se le ponía a cualquier cambio pendiente de ese tema y dato, también al de antes
  it('un cambio que ya estaba de antes y que esta corrida no armó no se lleva la nota', () => {
    const id = tema({ artist: 'A', title: 'Uno', album: 'Malo' }, { title: 'Dos', artist: 'B' }, [{ field: 'album', before: null, after: 'Malo' }])
    const changes = new Changes(db, () => null, '', path.join(dir, 'resguardo'))
    const cs = corregir(afectados(db)[0], [])
    changes.stage([id], 'album', 'El que puse yo')
    db.exec("UPDATE files SET album = 'Lo cambié yo'")
    expect(armar(db, changes, cs)).toBe(0)
    expect(pendingRows(db).find((p) => p.field === 'album')?.nota).toBeUndefined()
    expect(db.prepare('SELECT COUNT(*) AS n FROM pending_nota').get()).toEqual({ n: 0 })
    changes.discard()
  })

  it('la nota dice de dónde sale lo que se propone', () => {
    expect(notaTexto({ tipo: 'otraCancion', campo: 'year', cancion: 'Fly', artista: 'Sugar Ray', de: 'vacio' })).toBe('PAILA había puesto el año de otra canción (Fly, Sugar Ray); no se encontró el bueno: queda vacío')
    expect(notaTexto({ tipo: 'otraCancion', campo: 'album', cancion: 'Fly', de: 'antes' })).toBe('PAILA había puesto el disco de otra canción (Fly); vuelve a lo que tenía')
  })
})
