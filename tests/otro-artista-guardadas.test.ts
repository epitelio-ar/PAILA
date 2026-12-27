// Completar desde internet no usa una canción de OTRO artista que se llama igual (medición del 21/12; los casos sin base están en
// tests/otro-artista.test.ts). Acá, con una base armada a mano: la búsqueda entera (si la huella trae solo la canción de otro, va por
// el nombre) y lo que quedó guardado antes del arreglo, que se filtra al proponer sin tocar la base: la respuesta de otro artista
// (core/musicbrainz.ts, proposals), el año original que pudo venir de otro (core/mb-guardadas.ts) y lo que ya estaba sin tildar en
// Cambios pendientes (core/revision-internet.ts, limpiarDescartados). Sin red.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { apagar, claveCambio } from '@paila/core/revision-apagados'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { sonidoDe, usabaOtroArtista } from '@paila/core/sonido-mb'
import { deMusicBrainz, limpiarDescartados, sumarSinTildar } from '@paila/core/revision-internet'
import { OnlineCache } from '@paila/core/online/http'
import { printKey } from '@paila/core/official-findings'
import type { AcoustHit } from '@paila/core/online/sources'
import type { CreditPart } from '@paila/core/online/hits'
import { fallasHacia } from '@paila/core/fallas'
import { internetDeOrdenar } from '../apps/paila/electron/ipc/ordenar-internet'
import { res } from './motor-base'

/** Una grabación de AcoustID: de quién (un nombre, o el crédito con sus uniones), cómo se llama y cuánto dura. */
const g = (id: string, de: string | CreditPart[], title: string, length: number | null) => ({ source: 'acoustid' as const, id, title, length, credit: typeof de === 'string' ? [{ name: de, join: '' }] : de })
const huella = (...recordings: ReturnType<typeof g>[]): AcoustHit[] => [{ score: 0.98, recordings }]

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

/** Una base con los temas pedidos; `huellas`: lo que AcoustID ya contestó por el sonido de cada uno (queda guardado, como en la app). */
function base(temas: { rel: string; artist: string; title: string; duration: number; album?: string; year?: string; genre?: string; track?: string; huella?: AcoustHit[] }[]) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-otro-artista-'))
  const d = openDb(path.join(dir, 'paila.db')); db = d
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration, album, year, genre, track) VALUES (1, ?, 1, 1, 'musica', 'mp3', ?, ?, ?, ?, ?, ?, ?)")
  const cache = new OnlineCache(d)
  const ids = temas.map((t) => {
    const id = Number(ins.run(t.rel, t.artist, t.title, t.duration, t.album ?? null, t.year ?? null, t.genre ?? null, t.track ?? null).lastInsertRowid)
    if (t.huella) {
      d.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint) VALUES (?, 1, 1, 1, '', ?)").run(id, `HUELLA-${id}`)
      cache.put('acoustid', printKey(`HUELLA-${id}`), 'ok', t.huella)
    }
    return id
  })
  const guardar = (id: number, result: object) => d.prepare("INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, 'ok', ?, '')").run(id, JSON.stringify(result))
  return { d, ids, cache, guardar }
}
/** Una respuesta guardada por el sonido antes del arreglo (sin `porArtista`). */
const vieja = (artist: string, title: string, album: string, year: string, mas: object = {}) =>
  ({ mbid: 'm', score: 100, confidence: 'alta', artist, title, album, year, releaseId: 'rel', track: null, genre: 'Techno', suspicious: false, anioOriginal: year, todas: true, sonido: true, porTema: true, discos: [], pistas: { rel: { n: 2, d: 1, igual: true } }, ...mas })
const sinInternet = async () => { throw new Error('sin internet') }

describe('la búsqueda entera (musicbrainz.ts, run)', () => {
  it('si la huella trae solo la canción de otro, no se pregunta por ella: se busca por el nombre, con el artista y la duración', async () => {
    const { d, ids, cache } = base([
      { rel: 'Anfisa Letyago/So Good.mp3', artist: 'Anfisa Letyago', title: 'So Good', duration: 366, huella: huella(g('rec-fade', 'Fade', 'So Good (original mix)', 713)) },
      { rel: 'Fur Coat/Ethereal.mp3', artist: 'Fur Coat', title: 'Ethereal', duration: 479, huella: huella(g('rec-furcoat', 'Fur Coat', 'Ethereal', 479), g('rec-exium', 'Exium', 'Ethereal', null)) },
    ])
    const urls: string[] = []
    const disco = (id: string, title: string, date: string) => ({ id, title, date, status: 'Official', 'release-group': { id: `g-${id}`, 'primary-type': 'Single' } })
    const grab = (id: string, artist: string, title: string, ms: number, fecha: string, d2: object) => ({ id, title, score: 100, length: ms, 'first-release-date': fecha, 'artist-credit': [{ name: artist, artist: { name: artist } }], releases: [d2] })
    const fetchFn = async (url: string) => {
      const u = decodeURIComponent(url); urls.push(u)
      if (u.includes('rid:(')) return res(200, { recordings: [grab('rec-furcoat', 'Fur Coat', 'Ethereal', 479000, '2019-05-10', disco('d1', 'Ethereal', '2019-05-10')), grab('rec-exium', 'Exium', 'Ethereal', 400000, '2002-01-01', disco('d2', 'Rented Opinion', '2002'))] })
      // por el nombre, MusicBrainz trae la de ella y la de Fade: solo la de ella tiene el mismo artista y dura parecido
      return res(200, { recordings: [grab('rec-fade', 'Fade', 'So Good', 713000, '1995-01-01', disco('d3', 'So Good', '1995')), grab('rec-anfisa', 'Anfisa Letyago', 'So Good', 365000, '2021-03-05', disco('d4', 'Listen', '2021-03-05'))] })
    }
    const mb = new MusicBrainz(d, 'prueba', fetchFn as never, 0)
    mb.sonidoDe = sonidoDe(d, cache, () => null) // lo guardado de AcoustID, sin clave: no pregunta nada
    await mb.run(() => {}, () => false)
    // por el sonido se preguntó solo por la grabación de Fur Coat; la de Exium y la de Fade no viajaron
    expect(urls.filter((u) => u.includes('rid:('))).toEqual([expect.stringContaining('rid:(rec-furcoat)')])
    expect(urls.filter((u) => u.includes('recording:"'))).toEqual([expect.stringContaining('recording:"So Good" AND artist:"Anfisa Letyago"')])
    expect(mb.cached(ids[0])?.result).toMatchObject({ artist: 'Anfisa Letyago', album: 'Listen', year: '2021', anioOriginal: '2021' })
    expect(mb.cached(ids[0])?.result?.sonido).toBeUndefined()
    // la respuesta por el sonido queda marcada: se armó solo con grabaciones del artista
    expect(mb.cached(ids[1])?.result).toMatchObject({ artist: 'Fur Coat', album: 'Ethereal', year: '2019', anioOriginal: '2019', sonido: true, porArtista: true })
    const props = mb.proposals()
    expect(props.map((p) => [p.fileId, p.album]).sort()).toEqual([[ids[0], 'Listen'], [ids[1], 'Ethereal']])
  })
})

describe('lo guardado antes del arreglo no se sigue proponiendo (musicbrainz.ts, proposals)', () => {
  it('una respuesta que es de otro artista no propone ni el disco, ni el año, ni el género, ni el número', () => {
    const { d, ids, guardar } = base([
      { rel: 'a/So Good.mp3', artist: 'Anfisa Letyago', title: 'So Good', duration: 366 },
      { rel: 'b/Cashmere.mp3', artist: 'Hidden Empire', title: 'Cashmere', duration: 454 },
      { rel: 'c/Ethereal.mp3', artist: 'Fur Coat', title: 'Ethereal', duration: 479 },
      { rel: 'd/Nothing Around Us.mp3', artist: 'Mathame feat. Lyke', title: 'Nothing Around Us', duration: 346 },
    ])
    guardar(ids[0], vieja('Fade', 'So Good (original mix)', 'So Good', '1995'))
    guardar(ids[1], vieja('Fransis Derelle', 'Cashmere', 'Confessions', '2016'))
    guardar(ids[2], vieja('Exium', 'Ethereal', 'Rented Opinion', '2002'))
    guardar(ids[3], vieja('MATHAMELyke', 'Nothing Around Us', 'Nothing Around Us', '2018')) // la del artista se sigue proponiendo
    const props = new MusicBrainz(d, 'prueba', sinInternet).proposals()
    expect(props.map((p) => p.fileId)).toEqual([ids[3]])
    expect(props[0].fills.map((f) => f.field).sort()).toEqual(['album', 'genre', 'track', 'year'])
  })

  it('«Summer» de Calvin Harris (2014): el 1995 de Lemonbabies no se ofrece como año original, ni en un tema completo', () => {
    const { d, ids, guardar } = base([
      { rel: 'a/Summer.mp3', artist: 'Calvin Harris', title: 'Summer', duration: 223, album: 'Motion', year: '2014', genre: 'Dance', track: '3' },
      { rel: 'b/Tik Tok.mp3', artist: 'Kesha', title: 'TiK ToK', duration: 200, album: 'Animal', year: '2010', genre: 'Pop', track: '2' },
      { rel: 'c/Sign of the Times.mp3', artist: 'Harry Styles', title: 'Sign of the Times', duration: 341, album: 'Harry Styles', year: '2017', genre: 'Pop', track: '1' },
    ])
    guardar(ids[0], vieja('Lemonbabies', 'Summer', 'pussy!pop', '1995'))
    // aunque la respuesta diga que se armó solo con grabaciones del artista: si el artista guardado es otro, no se ofrece
    guardar(ids[2], vieja('The Belle Stars', 'Sign of the Times', 'The Belle Stars', '1983', { porArtista: true }))
    guardar(ids[1], vieja('Ke$ha', 'Tik Tok', 'Animal', '2010', { anioOriginal: '2009', porArtista: true })) // «Ke$ha» es Kesha: se ofrece
    const props = new MusicBrainz(d, 'prueba', sinInternet).proposals()
    expect(props.map((p) => [p.fileId, p.fills])).toEqual([[ids[1], [{ field: 'year', value: '2009', original: true, corrige: '2010' }]]])
  })

  it('una respuesta vieja del artista con una grabación de otro entre las que se usaron: el año original no se propone («Cheap Thrills» 2008)', () => {
    const sia: CreditPart[] = [{ name: 'Sia', join: ' feat. ' }, { name: 'Sean Paul', join: '' }]
    const herve: CreditPart[] = [{ name: 'Hervé', join: ' feat. ' }, { name: 'Plastic Little', join: '' }]
    const mezclada = huella(g('h', herve, 'Cheap Thrills', 225), g('s1', sia, 'Cheap Thrills', 225), g('s2', sia, 'Cheap Thrills', 224))
    const limpia = huella(g('s1', sia, 'Cheap Thrills', 225), g('s2', sia, 'Cheap Thrills', 224), g('s3', 'Sia', 'Cheap Thrills', 227), g('lejos', herve, 'Cheap Thrills', 230))
    const tema = (rel: string, h?: AcoustHit[]) => ({ rel, artist: 'Sia feat. Sean Paul', title: 'Cheap Thrills', duration: 225, album: 'This Is Acting', year: '2021', genre: 'Pop', track: '6', huella: h })
    const { d, ids, guardar } = base([tema('a/1.mp3', mezclada), tema('b/2.mp3', limpia), tema('c/3.mp3'), tema('d/4.mp3', mezclada), tema('e/5.mp3', mezclada)])
    const r = vieja('SiaSean Paul', 'Cheap Thrills', 'This Is Acting', '2016', { anioOriginal: '2008' })
    for (const id of ids.slice(0, 3)) guardar(id, r)
    guardar(ids[3], { ...r, anioOriginal: '2015', porArtista: true }) // contestada después del arreglo: su año original es de Sia
    guardar(ids[4], { ...r, anioOriginal: '2016' }) // el mismo año que el disco elegido, que es de Sia: lo confirma su grabación
    const props = new MusicBrainz(d, 'prueba', sinInternet).proposals()
    // el primero (la de Hervé estaba entre las 3) y el tercero (sin la huella guardada no se puede saber): nada
    expect(props.map((p) => [p.fileId, p.fills[0].value])).toEqual([[ids[1], '2008'], [ids[3], '2015'], [ids[4], '2016']])
    // la de Hervé estaba en la huella del segundo, pero no entre las 3 más parecidas en duración que se usaban
    expect(usabaOtroArtista(limpia, { artist: 'Sia feat. Sean Paul', title: 'Cheap Thrills', duration: 225 })).toBe(false)
    expect(usabaOtroArtista(mezclada, { artist: 'Sia feat. Sean Paul', title: 'Cheap Thrills', duration: 225 })).toBe(true)
    expect(usabaOtroArtista(null, { artist: 'Sia feat. Sean Paul', title: 'Cheap Thrills', duration: 225 })).toBe(true)
  })

  it('lo mismo en un tema al que todavía le falta algo (no solo en los completos): su año no se corrige con el de otro', () => {
    const sia: CreditPart[] = [{ name: 'Sia', join: ' feat. ' }, { name: 'Sean Paul', join: '' }]
    const mezclada = huella(g('h', 'Hervé', 'Cheap Thrills', 225), g('s1', sia, 'Cheap Thrills', 225), g('s2', sia, 'Cheap Thrills', 224))
    const limpia = huella(g('s1', sia, 'Cheap Thrills', 225), g('s2', sia, 'Cheap Thrills', 224))
    // con año y sin género: se busca (le falta algo) y, como ya tiene año, el original se ofrecería como corrección
    const tema = (rel: string, h: AcoustHit[]) => ({ rel, artist: 'Sia feat. Sean Paul', title: 'Cheap Thrills', duration: 225, album: 'This Is Acting', year: '2021', track: '6', huella: h })
    const { d, ids, guardar } = base([tema('a/1.mp3', mezclada), tema('b/2.mp3', limpia)])
    for (const id of ids) guardar(id, vieja('SiaSean Paul', 'Cheap Thrills', 'This Is Acting', '2016', { anioOriginal: '2008' }))
    const props = new MusicBrainz(d, 'prueba', sinInternet).proposals()
    const deAnio = (id: number) => props.find((p) => p.fileId === id)?.fills.filter((f) => f.field === 'year').map((f) => f.value)
    expect(props.map((p) => p.fileId).sort()).toEqual([...ids].sort()) // a los dos se les propone el género
    expect(deAnio(ids[0])).toEqual([])
    expect(deAnio(ids[1])).toEqual(['2008'])
  })

  it('si a la respuesta se le sacó el año original, el año del disco que propone va sin tildar: puede ser el de una reedición (E135)', () => {
    const mezclada = huella(g('otra', 'Cassie Steele', 'Wrecking Ball', 221), g('m1', 'Miley Cyrus', 'Wrecking Ball', 221), g('m2', 'Miley Cyrus', 'Wrecking Ball', 222))
    const tema = (rel: string) => ({ rel, artist: 'Miley Cyrus', title: 'Wrecking Ball', duration: 221, album: 'Bangerz', genre: 'Pop', track: '6', huella: mezclada }) // sin año
    const { d, ids, guardar } = base([tema('a/1.mp3'), tema('b/2.mp3')])
    // la edición elegida es la reedición de 2023; el «original» 2008 pudo salir de la canción de otra artista
    guardar(ids[0], vieja('Miley Cyrus', 'Wrecking Ball', 'Bangerz', '2023', { anioOriginal: '2008' }))
    guardar(ids[1], vieja('Miley Cyrus', 'Wrecking Ball', 'Bangerz', '2013', { anioOriginal: '2013' })) // sin nada que sacar: como siempre
    const { seguros, dudosos } = deMusicBrainz(new MusicBrainz(d, 'prueba', sinInternet).proposals())
    const de = (xs: { id: number; field: string; value: string | null }[]) => xs.filter((x) => x.field === 'year').map((x) => [x.id, x.value])
    expect(de(dudosos)).toEqual([[ids[0], '2023']])
    expect(de(seguros)).toEqual([[ids[1], '2013']])
  })
})

/** Lo que quedó en Cambios pendientes, y la limpieza como la corre la app (ipc/ordenar-internet.ts). */
const quedan = (d: Db) => (d.prepare('SELECT file_id AS id, field, after FROM pending_changes ORDER BY file_id, field').all() as { id: number; field: string; after: string | null }[]).map((r) => [r.id, r.field, r.after])
const cambiosDe = (d: Db) => new Changes(d, () => null, 'ffmpeg-no-se-usa', path.join(dir, 'resguardo'))
function limpiar(d: Db, changes: Changes) {
  const mb = new MusicBrainz(d, 'prueba', sinInternet), avisos: number[] = []
  return { sacados: limpiarDescartados(d, changes, (id) => mb.cached(id)?.result ?? null, (n) => avisos.push(n)), avisos }
}

describe('lo que ya estaba en Cambios pendientes sin tildar (revision-internet.ts, limpiarDescartados)', () => {
  it('lo que salió de una respuesta de otro artista sale de la lista; lo tildado, lo cambiado y lo del artista se quedan', () => {
    const { d, ids, guardar } = base([
      { rel: 'a/Nací Para Ti.mp3', artist: 'El Original', title: 'Nací Para Ti', duration: 165 },
      { rel: 'b/Tel Aviv.mp3', artist: 'Pablo Fierro', title: 'Tel Aviv To Casablanca', duration: 398 },
      { rel: 'c/Skywalking.mp3', artist: 'Mathame', title: 'Skywalking', duration: 375 },
      { rel: 'd/Nothing Around Us.mp3', artist: 'Mathame feat. Lyke', title: 'Nothing Around Us', duration: 346 },
    ])
    const [original, fierro, sky, nothing] = ids
    guardar(original, vieja('Los Solitarios de Sonora', 'Para ti naci', 'Los Solitarios de Sonora', '1983', { pistas: { rel: { n: 8, d: 1, igual: true } } }))
    guardar(fierro, vieja('Luis Aguilé', 'Tel-Aviv', 'Puedes echarte a volar', '1963'))
    guardar(sky, vieja('Von Pariahs', 'Skywalking', 'Von Pariahs', '2019'))
    guardar(nothing, vieja('MATHAMELyke', 'Nothing Around Us', 'Nothing Around Us', '2018'))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, [
      { id: original, field: 'track', value: '8' }, { id: original, field: 'year', value: '1983' }, { id: original, field: 'album', value: 'Los Solitarios de Sonora' }, { id: original, field: 'genre', value: 'Techno' },
      { id: fierro, field: 'track', value: '2' }, // la persona lo tildó: es suyo
      { id: sky, field: 'year', value: '2019' }, // después lo cambió a mano (sigue sin tildar): tampoco se toca
      { id: nothing, field: 'year', value: '2018' }, { id: nothing, field: 'track', value: '2' }, // del artista del tema: se quedan
    ])
    apagar(d, [claveCambio(fierro, 'track')], false)
    changes.stageMany([{ id: sky, field: 'year', value: '2020' }], 'internet')
    // avisa cuántos sacó por ser de otro artista, para el registro de la app
    expect(limpiar(d, changes)).toEqual({ sacados: 4, avisos: [4] })
    expect(quedan(d)).toEqual([[fierro, 'track', '2'], [sky, 'year', '2020'], [nothing, 'track', '2'], [nothing, 'year', '2018']])
    // la segunda vez no hay nada que sacar, y no avisa
    expect(limpiar(d, changes)).toEqual({ sacados: 0, avisos: [] })
  })

  it('avisa solo de lo que sacó por otro artista, no de lo que sale por ser de una recopilación (el criterio de antes)', () => {
    const { d, ids, guardar } = base([
      { rel: 'a/Africa.mp3', artist: 'Toto', title: 'Africa', duration: 295 },
      { rel: 'b/De Do Do Do.mp3', artist: 'The Police', title: 'De Do Do Do, De Da Da Da', duration: 248 },
    ])
    guardar(ids[0], vieja('Toto', 'Africa', 'Greatest Hits of the 80s', '2001', { anioOriginal: '1982', suspicious: true })) // del artista, pero de una recopilación
    guardar(ids[1], vieja('Vitamin Swing', 'De Do Do Do, de da da Da', "Swingin' to Sting and the Police", '1999'))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, [{ id: ids[0], field: 'album', value: 'Greatest Hits of the 80s' }, { id: ids[0], field: 'year', value: '2001' }, { id: ids[1], field: 'year', value: '1999' }])
    expect(limpiar(d, changes)).toEqual({ sacados: 3, avisos: [1] })
    expect(quedan(d)).toEqual([])
    // sin nada de otro artista, saca lo de la recopilación y no avisa
    sumarSinTildar(d, changes, [{ id: ids[0], field: 'album', value: 'Greatest Hits of the 80s' }])
    expect(limpiar(d, changes)).toEqual({ sacados: 1, avisos: [] })
  })

  it('un número de pista que cambiaste a mano no se saca, aunque siga sin tildar', () => {
    const tema = (rel: string) => ({ rel, artist: 'El Original', title: 'Nací Para Ti', duration: 165 })
    const { d, ids, guardar } = base([tema('a/1.mp3'), tema('b/2.mp3')])
    for (const id of ids) guardar(id, vieja('Los Solitarios de Sonora', 'Para ti naci', 'Los Solitarios de Sonora', '1983', { pistas: { rel: { n: 8, d: 1, igual: true }, otra: { n: 3, d: 1, igual: true } } }))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, ids.map((id) => ({ id, field: 'track' as const, value: '8' })))
    changes.stageMany([{ id: ids[1], field: 'track', value: '5' }], 'internet') // el 5 no lo dijo esa respuesta en ninguno de sus discos
    expect(limpiar(d, changes)).toEqual({ sacados: 1, avisos: [1] })
    expect(quedan(d)).toEqual([[ids[1], 'track', '5']])
  })

  it('un cambio que vacía un dato no lo dijo ninguna respuesta: no se saca, aunque la respuesta ajena tampoco traiga ese dato', () => {
    // así corrige core/otra-cancion.ts lo que quedó escrito desde otra canción: propone vaciarlo, sin tildar
    const { d, ids, guardar } = base([{ rel: 'a/Summer.mp3', artist: 'Calvin Harris', title: 'Summer', duration: 223, album: 'pussy!pop', year: '1995' }])
    guardar(ids[0], vieja('Lemonbabies', 'Summer', 'x', '1995', { album: null, year: null, anioOriginal: null }))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, [{ id: ids[0], field: 'year', value: null }, { id: ids[0], field: 'album', value: null }])
    expect(quedan(d)).toEqual([[ids[0], 'album', null], [ids[0], 'year', null]])
    expect(limpiar(d, changes)).toEqual({ sacados: 0, avisos: [] })
    expect(quedan(d)).toEqual([[ids[0], 'album', null], [ids[0], 'year', null]])
  })

  it('el año se compara también con el año original de esa respuesta, no solo con el de su disco', () => {
    const { d, ids, guardar } = base([{ rel: 'a/De Do Do Do.mp3', artist: 'The Police', title: 'De Do Do Do, De Da Da Da', duration: 248 }])
    guardar(ids[0], vieja('Vitamin Swing', 'De Do Do Do, de da da Da', "Swingin' to Sting and the Police", '1999', { anioOriginal: '1986' }))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, [{ id: ids[0], field: 'year', value: '1986' }])
    expect(limpiar(d, changes)).toEqual({ sacados: 1, avisos: [1] })
    expect(quedan(d)).toEqual([])
  })

  it('la app deja un renglón en su registro con cuántos sacó por venir de otro artista (ipc/ordenar-internet.ts)', async () => {
    const { d, ids, guardar } = base([{ rel: 'a/De Do Do Do.mp3', artist: 'The Police', title: 'De Do Do Do, De Da Da Da', duration: 248 }])
    guardar(ids[0], vieja('Vitamin Swing', 'De Do Do Do, de da da Da', "Swingin' to Sting and the Police", '1999', { anioOriginal: '1986' }))
    const changes = cambiosDe(d)
    sumarSinTildar(d, changes, [{ id: ids[0], field: 'year', value: '1999' }, { id: ids[0], field: 'track', value: '2' }])
    const notas: [string, string][] = []
    fallasHacia((donde, msg) => notas.push([donde, msg]))
    try {
      // una vuelta de internet de Ordenar sin trabajos que correr: propone lo guardado y limpia la lista
      const net = internetDeOrdenar({ lib: { db: d }, changes, musicbrainz: new MusicBrainz(d, 'prueba', sinInternet), internet: {} } as never, async () => {}, () => {})
      net.correr()
      while (net.corriendo()) await new Promise((r) => setTimeout(r, 5))
    } finally { fallasHacia(null) }
    // se ve entre los «Últimos errores»: tiene que empezar diciendo que no lo es
    expect(notas).toEqual([['Aviso, no es un error', '«Ordenar todo» sacó de la lista 2 cambios sin tildar porque salían de una canción de otro artista']])
    expect(quedan(d)).toEqual([])
  })
})
