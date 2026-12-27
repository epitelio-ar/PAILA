// WAV y AIFF de punta a punta (core/bloques-tags.ts, core/lugares.ts), con ffmpeg y la base: aplicar, escanear, deshacer entero y por partes,
// un corte, lo que dejó escrito la 1.2.0 y un lugar que cambió la persona. Lo que dice la base tiene que ser siempre lo que lee ffprobe.
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pcmHash } from '@paila/core/audiohash'
import { ArchivoBloques } from '@paila/core/bloques-tags'
import { probe } from '@paila/core/probe'
import { readTags } from '@paila/core/tagio'
import { AJENOS, bloques, ck, data, dice, fmt, forma, id3, info } from './bloques-base'
import { armar, ffmpeg, ffprobe, foto, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { vi.restoreAllMocks(); b?.cerrar(); b = null })
const META = { artist: 'La Renga', title: 'Uno', album: 'Detonador', date: '1998', track: '3', genre: 'Rock' }
const enBase = (id: number) => b!.lib.db.prepare('SELECT title, artist, album_artist AS albumArtist, album, track, year, genre FROM files WHERE id = ?').get(id) as Record<string, unknown>
/** La base, ffprobe y el lector de PAILA dicen lo mismo; y escanear no cambia nada. Devuelve eso. */
async function todosDicen(id: number, rel: string) {
  const antes = enBase(id), p = await probe(ffprobe, b!.M(rel)) as unknown as Record<string, unknown>, t = readTags(b!.M(rel)) as Record<string, string | null>
  for (const k of ['title', 'artist', 'albumArtist', 'album', 'genre']) expect([k, p[k] ?? null, t[k]]).toEqual([k, antes[k], antes[k]])
  await b!.lib.scan(); expect(enBase(id)).toEqual(antes)
  return antes
}

describe.each(['wav', 'aiff'])('un %s hecho con ffmpeg', (ext) => {
  const rel = `Descargas/uno.${ext}`
  it('aplicar: todos leen lo nuevo y el sonido queda igual; deshacer: vuelve byte a byte y la base también', async () => {
    b = await armar({ temas: [[rel, META, 300]], copias: [] })
    const id = b.id(`uno.${ext}`), original = foto(b.M()), era = enBase(id), son = await pcmHash(ffmpeg, b.M(rel))
    b.changes.stage([id], 'artist', 'Divididos'); b.changes.stage([id], 'title', 'Ñandú'); b.changes.stage([id], 'album', 'Otro')
    const { tanda } = await b.aplicar()
    expect(await todosDicen(id, rel)).toMatchObject({ artist: 'Divididos', title: 'Ñandú', album: 'Otro' })
    expect(await pcmHash(ffmpeg, b.M(rel))).toBe(son)
    if (ext === 'wav') expect([dice(b.M(rel), 'INFO IART'), dice(b.M(rel), 'INFO INAM')]).toEqual([['Divididos'], ['Ñandú']])
    else expect(dice(b.M(rel), 'NAME')).toEqual(['Ñandú'])
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    expect(foto(b.M())).toEqual(original)
    expect(await todosDicen(id, rel)).toEqual(era)
  })
  it('dos tandas y se deshace la primera: vuelve solo lo suyo, en cada lugar', async () => {
    b = await armar({ temas: [[rel, META, 300]], copias: [] })
    const id = b.id(`uno.${ext}`), original = foto(b.M())
    b.changes.stage([id], 'title', 'Dos'); const uno = await b.aplicar()
    b.changes.stage([id], 'genre', 'Tango'); const dos = await b.aplicar()
    expect((await b.hist.undo('aplicar', uno.tanda)).failed).toEqual([])
    expect(await todosDicen(id, rel)).toMatchObject({ title: 'Uno', genre: 'Tango' })
    expect(dice(b.M(rel), ext === 'wav' ? 'INFO INAM' : 'NAME')).toEqual(['Uno'])
    expect((await b.hist.undo('aplicar', dos.tanda)).failed).toEqual([])
    expect(foto(b.M())).toEqual(original)
  })
})

describe('un WAV donde cada lugar decía otra cosa', () => {
  const rel = 'Descargas/raro.wav'
  const con = async () => {
    b = await armar({ temas: [], copias: [], sueltos: [[rel, '']], antes: (d) => fs.writeFileSync(`${d}/M/${rel}`, forma('WAVE', [fmt, info({ IART: 'De la lista', INAM: Buffer.from('Canción', 'latin1') }), data, ...AJENOS, ck('id3 ', id3({ TPE1: 'Del id3', TIT2: 'Canción', TXXX: 'x\0y' }))])) })
    return b.id('raro.wav')
  }
  it('por partes, cada lugar vuelve a lo que decía él', async () => {
    const id = await con(), f = b!.M(rel), antes = bloques(f)
    b!.changes.stage([id], 'artist', null as unknown as string); const uno = await b!.aplicar()
    expect([dice(f, 'INFO IART'), (await todosDicen(id, rel)).artist]).toEqual([[], null])
    b!.changes.stage([id], 'title', 'Otro'); await b!.aplicar()
    expect((await b!.hist.undo('aplicar', uno.tanda)).failed).toEqual([])
    expect([dice(f, 'INFO IART'), readTags(f, { soloId3: true }).artist, dice(f, 'INFO INAM')]).toEqual([['De la lista'], 'Del id3', ['Otro']])
    expect(await todosDicen(id, rel)).toMatchObject({ artist: 'Del id3', title: 'Otro' })
    const ajeno = (x: [string, Buffer][]) => x.filter(([k]) => !/INFO|id3/.test(k))
    expect(ajeno(bloques(f))).toEqual(ajeno(antes))
  })
  it('sin el respaldo también vuelve: solo los lugares que dicen lo de PAILA', async () => {
    const id = await con(), f = b!.M(rel)
    b!.changes.stage([id], 'title', 'Otro'); const uno = await b!.aplicar()
    fs.rmSync(b!.M('_PAILA'), { recursive: true, force: true })
    expect((await b!.hist.undo('aplicar', uno.tanda)).failed).toEqual([])
    expect([dice(f, 'INFO INAM'), readTags(f).title]) // sin otro acento que diga las letras, en UTF-8.toEqual([['Canción'], 'Canción'])
    expect((await todosDicen(id, rel)).artist).toBe('Del id3')
  })
  it('si la persona cambió uno solo de los lugares, no se pisa', async () => {
    const id = await con(), f = b!.M(rel)
    b!.changes.stage([id], 'artist', 'Divididos'); const uno = await b!.aplicar()
    const x = fs.readFileSync(f); x.write('Dividimos', x.indexOf('Divididos')); fs.writeFileSync(f, x) // el IART
    const suyo = fs.readFileSync(f), r = await b!.hist.undo('aplicar', uno.tanda)
    expect([r.done, r.failed[0]?.tuyo, fs.readFileSync(f).equals(suyo)]).toEqual([0, true, true])
  })
  it('si al guardar cambiara algo que no se pidió, el archivo no se toca y se dice', async () => {
    const id = await con(), f = b!.M(rel), antes = fs.readFileSync(f), save = ArchivoBloques.prototype.save
    vi.spyOn(ArchivoBloques.prototype, 'save').mockImplementation(function (this: ArchivoBloques) { save.call(this); const x = fs.readFileSync(this.name); x.write('X', x.indexOf('dato de otro')); fs.writeFileSync(this.name, x) })
    b!.changes.stage([id], 'artist', 'Divididos')
    const r = await b!.changes.apply()
    expect([r.applied, r.failed[0]?.error]).toEqual([0, expect.stringMatching(/JUNK/)])
    expect(fs.readFileSync(f).equals(antes)).toBe(true)
  })
})

it('lo que escribió la 1.2.0 (el ID3 nuevo y la lista INFO vieja) se deshace, con y sin respaldo', async () => {
  // así quedaba: el artista nuevo solo en el ID3, y el diario con lo que leía la librería (el artista, vacío)
  const rel = 'Descargas/viejo.wav', viejo = forma('WAVE', [fmt, info({ IART: 'La Renga', INAM: 'Uno' }), data, ck('id3 ', id3({ TPE1: 'Divididos', TIT2: 'Uno', TPE2: 'La Renga' }))])
  b = await armar({ temas: [], copias: [], sueltos: [[rel, '']], antes: (d) => fs.writeFileSync(`${d}/M/${rel}`, forma('WAVE', [fmt, info({ IART: 'La Renga', INAM: 'Uno' }), data])) })
  const id = b.id('viejo.wav')
  b.changes.stage([id], 'artist', 'Divididos'); const { tanda } = await b.aplicar()
  fs.writeFileSync(b.M(rel), viejo); b.lib.db.prepare("UPDATE journal SET before = NULL WHERE field = 'artist'").run()
  fs.rmSync(b.M('_PAILA'), { recursive: true, force: true })
  await b.lib.scan()
  const r = await b.hist.undo('aplicar', tanda)
  expect(r.failed).toEqual([])
  expect([dice(b.M(rel), 'INFO IART'), (await todosDicen(id, rel)).artist]).toEqual([['La Renga'], 'La Renga'])
})
