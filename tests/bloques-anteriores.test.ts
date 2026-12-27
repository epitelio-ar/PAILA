// WAV y AIFF que ya tocó la 1.2.0 (el dato nuevo en el ID3 y la lista INFO con lo de antes), varios artistas, y los que no se pueden escribir en
// todos lados: lo que muestra la lista es lo que puso la persona, al aplicar, al deshacer y después de escanear (core/lugares.ts). Con ffmpeg.
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArchivoBloques } from '@paila/core/bloques-tags'
import { be, ck, comm, data, dice, fmt, forma, id3, info, sonido, ssnd } from './bloques-base'
import { armar, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { vi.restoreAllMocks(); b?.cerrar(); b = null })
const con = async (rel: string, x: Buffer) => { b = await armar({ temas: [], copias: [], sueltos: [[rel, '']], antes: (d) => fs.writeFileSync(`${d}/M/${rel}`, x) }); return b.id(rel) }
const lista = (id: number) => b!.lib.db.prepare('SELECT title, artist, album, year, genre FROM files WHERE id = ?').get(id) as Record<string, string | null>
const poner = async (id: number, campo: string, v: string | null) => { b!.changes.stage([id], campo as never, v as string); const r = await b!.aplicar(); return r.tanda }
/** La lista, y la lista después de escanear un archivo que «cambió» de fecha. */
const yEscaneado = async (id: number, rel: string) => { const antes = lista(id); fs.utimesSync(b!.M(rel), new Date(), new Date(Date.now() + 60_000)); await b!.lib.scan(); expect(lista(id)).toEqual(antes); return antes }

describe('un WAV que ya escribió la 1.2.0', () => {
  const rel = 'viejo.wav'
  /** Dos tandas de la 1.2.0: el título y el artista. Lo que ella leía de la lista INFO, vacío. */
  const viejo = async () => {
    const id = await con(rel, forma('WAVE', [fmt, info({ IART: 'La Renga', INAM: 'Uno' }), data])), uno = await poner(id, 'title', 'Dos'), dos = await poner(id, 'artist', 'Divididos')
    fs.writeFileSync(b!.M(rel), forma('WAVE', [fmt, data, ck('id3 ', id3({ TPE1: 'Divididos', TIT2: 'Dos' })), info({ IART: 'La Renga', INAM: 'Uno' })]))
    b!.lib.db.exec("UPDATE journal SET before = NULL"); fs.rmSync(b!.M('_PAILA'), { recursive: true, force: true })
    const st = fs.statSync(b!.M(rel)); b!.lib.db.prepare('UPDATE files SET size = ?, mtime = ? WHERE id = ?').run(st.size, st.mtimeMs, id)
    return { id, uno, dos }
  }
  it('se deshace una sola de las dos tandas', async () => {
    const { id, uno } = await viejo(), r = await b!.hist.undo('aplicar', uno)
    expect([r.failed, r.done]).toEqual([[], 1])
    expect([lista(id).title, lista(id).artist]).toEqual(['Uno', 'Divididos'])
    expect(await yEscaneado(id, rel)).toMatchObject({ title: 'Uno', artist: 'Divididos' })
  })
  it('cambiar solo el género no trae de vuelta el artista viejo, y todos los lugares quedan de acuerdo', async () => {
    const { id, dos } = await viejo(), tres = await poner(id, 'genre', 'Rock')
    expect(await yEscaneado(id, rel)).toMatchObject({ title: 'Dos', artist: 'Divididos', genre: 'Rock' })
    expect([dice(b!.M(rel), 'INFO IART'), dice(b!.M(rel), 'INFO INAM')]).toEqual([['Divididos'], ['Dos']])
    // y ese artista se sigue pudiendo deshacer: el diario ahora sabe qué había
    expect((await b!.hist.undo('aplicar', dos)).failed).toEqual([])
    expect(await yEscaneado(id, rel)).toMatchObject({ title: 'Dos', artist: 'La Renga', genre: 'Rock' })
    expect((await b!.hist.undo('aplicar', tres)).failed).toEqual([])
  })
  it('en el lugar de su respaldo quedó el de otra tanda (se borró la carpeta a mano): no le cree, y vuelven todos los lugares', async () => {
    const { id, dos } = await viejo(), tres = await poner(id, 'genre', 'Rock')
    b!.lib.db.prepare("UPDATE backups SET dir = (SELECT dir FROM backups WHERE op = 'tags' AND ref = ?) WHERE op = 'tags' AND ref = ?").run(tres, dos)
    expect((await b!.hist.undo('aplicar', dos)).failed).toEqual([])
    expect(await yEscaneado(id, rel)).toMatchObject({ title: 'Dos', artist: 'La Renga', genre: 'Rock' })
    expect(ArchivoBloques.abrir(b!.M(rel))!.tag.joinedPerformers).toBe('La Renga')
  })
  it('deshechas todas, el archivo es el de antes y la lista también: sin el artista del álbum que se había sumado al escribir', async () => {
    const x = forma('WAVE', [fmt, info({ IART: 'La Renga', INAM: 'Uno' }), data]), id = await con(rel, x), uno = await poner(id, 'title', 'Dos'), dos = await poner(id, 'artist', 'Divididos')
    const album = () => (b!.lib.db.prepare('SELECT album_artist AS a FROM files WHERE id = ?').get(id) as { a: string | null }).a
    b!.lib.db.prepare("UPDATE files SET album_artist = 'Divididos' WHERE id = ?").run(id) // lo anotaba la 1.2.0
    for (const t of [dos, uno]) expect((await b!.hist.undo('aplicar', t)).failed).toEqual([])
    expect(fs.readFileSync(b!.M(rel)).equals(x)).toBe(true); expect([album(), lista(id)]).toMatchObject([null, { title: 'Uno', artist: 'La Renga' }])
  })
  it('escanearlo tampoco lo trae; pero si alguien puso otra cosa en ese lugar, vale lo que puso', async () => {
    const { id } = await viejo()
    expect(await yEscaneado(id, rel)).toMatchObject({ artist: 'Divididos' })
    b!.lib.db.exec("UPDATE journal SET before = 'La Renga' WHERE field = 'artist'")
    const x = fs.readFileSync(b!.M(rel)); x.write('Otro Mas', x.indexOf('La Renga')); fs.writeFileSync(b!.M(rel), x); await b!.lib.scan()
    expect(lista(id).artist).toBe('Otro Mas')
  })
})
it('lugares que no coinciden y el diario no dice nada: escribir otra cosa no cambia lo que mostraba la lista ni ese lugar', async () => {
  const id = await con('x.wav', forma('WAVE', [fmt, data, ck('id3 ', id3({ TPE1: 'Del id3' })), info({ IART: 'De la lista' })]))
  b!.lib.db.prepare("UPDATE files SET artist = 'Del id3' WHERE id = ?").run(id); await poner(id, 'genre', 'Rock')
  expect([lista(id).artist, dice(b!.M('x.wav'), 'INFO IART')]).toEqual(['Del id3', ['De la lista']])
})

describe('varios artistas', () => {
  it.each([['wav', forma('WAVE', [fmt, info({ IART: 'Uno' }), data])], ['aiff', forma('AIFF', [comm, ssnd])], ['aiff', forma('AIFF', [comm, ssnd, be('ID3 ', id3({ TPE1: 'Uno' }))])]])('%s: la lista muestra los dos, también después de escanear, y deshacer vuelve', async (ext, x) => {
    const rel = `v.${ext}`, id = await con(rel, x), era = lista(id), t = await poner(id, 'artist', 'Ana; Beto')
    expect((await yEscaneado(id, rel)).artist).toBe('Ana; Beto')
    fs.writeFileSync(b!.M(rel), fs.readFileSync(b!.M(rel))); expect((await b!.hist.undo('aplicar', t)).failed).toEqual([])
    expect((await yEscaneado(id, rel)).artist).toBe(era.artist)
  })
  it('uno que ya traía cada artista aparte vuelve a tenerlos aparte', async () => {
    const id = await con('a.wav', forma('WAVE', [fmt, data, ck('id3 ', id3({ TPE1: 'Ana\0Beto' }))])), t = await poner(id, 'artist', 'Uno'); await poner(id, 'title', 'x')
    expect((await b!.hist.undo('aplicar', t)).failed).toEqual([])
    expect(fs.readFileSync(b!.M('a.wav')).includes('Ana\0Beto')).toBe(true)
  })
})

describe('lo que dice «Aplicado» es lo que se ve', () => {
  it.each([
    ['dos ID3', 'wav', forma('WAVE', [fmt, data, ck('id3 ', id3({ TPE1: 'A', TIT2: 'Uno' })), ck('id3 ', id3({ TPE1: 'B' }))])],
    ['un bloque sin nombre en el medio', 'wav', forma('WAVE', [fmt, data, ck('\0\x01\x02\x03', 'algo raro'), info({ IART: 'A' })])],
    ['el ID3 en minúscula', 'aiff', forma('AIFF', [comm, ssnd, be('id3 ', id3({ TPE1: 'A' }))])],
    ['impar sin relleno', 'wav', forma('WAVE', [fmt, ck('data', sonido.subarray(1)).subarray(0, -1), info({ IART: 'A' })])],
    ['sin cerrar', 'wav', (() => { const x = forma('WAVE', [fmt, data]); x.writeUInt32LE(0, 12 + fmt.length + 4); return x })()],
    ['con letras de Windows', 'wav', forma('WAVE', [fmt, data, ck('id3 ', id3({ TPE1: 'A' })), info({ IART: 'A', INAM: Buffer.from('Canción', 'latin1') })])],
  ])('%s', async (_n, ext, x) => {
    const rel = `r.${ext}`, id = await con(rel, x), t = await poner(id, 'artist', 'Ñandú')
    expect((await yEscaneado(id, rel)).artist).toBe('Ñandú')
    await b!.hist.undo('aplicar', t); expect(fs.readFileSync(b!.M(rel)).equals(x)).toBe(true)
  })
  it('si no se pudiera, no se toca y se dice', async () => {
    const x = forma('WAVE', [fmt, info({ IART: 'A' }), data]), id = await con('n.wav', x)
    const poneBien = ArchivoBloques.prototype.save
    vi.spyOn(ArchivoBloques.prototype, 'save').mockImplementation(function (this: ArchivoBloques) { poneBien.call(this); const y = fs.readFileSync(this.name); fs.writeFileSync(this.name, Buffer.from(y.toString('latin1').replace('id3 ', 'ID32'), 'latin1')); const z = fs.readFileSync(this.name); z.write('Q', z.indexOf('Divididos')); fs.writeFileSync(this.name, z) })
    vi.spyOn(ArchivoBloques.prototype, 'leido').mockImplementation((c, v) => v)
    b!.changes.stage([id], 'artist', 'Divididos'); const r = await b!.changes.apply()
    expect([r.applied, r.failed[0]?.error]).toEqual([0, expect.stringMatching(/guarda el artista también en un lugar/)])
    expect(fs.readFileSync(b!.M('n.wav')).equals(x)).toBe(true)
  })
})
