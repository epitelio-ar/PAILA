// WAV y AIFF por dentro (core/bloques.ts, bloques-tags.ts y bloques-control.ts): un dato escrito queda igual en todos los lugares que lo
// tienen, lo que no es de PAILA queda byte a byte, y un archivo que no cierra o que cambió de más no pasa. Archivos armados a mano, sin ffmpeg.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { controlarBloques } from '@paila/core/bloques-control'
import { readComment, readTags, writeTags } from '@paila/core/tagio'
import { AJENOS, be, bloques, ck, comm, data, dice, fmt, forma, id3, info, sonido, ssnd } from './bloques-base'

let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-bloques-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
let n = 0
const hacer = (b: Buffer, ext = 'wav') => { const f = path.join(dir, `${++n}.${ext}`); fs.writeFileSync(f, b); return f }
const wav = (...cs: Buffer[]) => hacer(forma('WAVE', cs)), aiff = (...cs: Buffer[]) => hacer(forma('AIFF', cs), 'aiff')
const I = { INAM: 'Uno', IART: 'La Renga', IPRD: 'Detonador', IPRT: '3/12', ICRD: '1998', IGNR: 'Rock', ICMT: 'hola', ISFT: 'Lavf60' }
/** Escribe en una copia y devuelve la copia, controlada contra la de antes. */
async function escribir(f: string, cambio: Parameters<typeof writeTags>[1]) {
  const g = f.replace(/(\.\w+)$/, '-nuevo$1')
  fs.copyFileSync(f, g); writeTags(g, cambio); await controlarBloques(f, g, Object.keys(cambio))
  return g
}
const ajenos = (f: string) => bloques(f).filter(([k]) => /^(cue |LIST|bext|JUNK|raro|data|fmt |SSND|COMM|MARK)$/.test(k))

describe('leer', () => {
  it('un WAV de ffmpeg (solo INFO): cada dato es el suyo; el artista no es el del álbum', () => {
    const f = wav(fmt, info(I), data)
    expect(readTags(f)).toEqual({ title: 'Uno', artist: 'La Renga', albumArtist: null, album: 'Detonador', track: '3', year: '1998', genre: 'Rock' })
    expect(readComment(f)).toBe('hola')
  })
  it('si los lugares no dicen lo mismo, gana el último del archivo, como en ffprobe', () => {
    expect(readTags(wav(fmt, info({ IART: 'Lista' }), data, ck('id3 ', id3({ TPE1: 'Id3' })))).artist).toBe('Id3')
    expect(readTags(wav(fmt, ck('id3 ', id3({ TPE1: 'Id3' })), data, info({ IART: 'Lista' }))).artist).toBe('Lista')
  })
  it('una fecha sin guiones («20140617», de YouTube) da el mismo año antes y después de guardar, y queda entera en el archivo', async () => {
    const f = wav(fmt, info({ ...I, ICRD: '20140617' }), data)
    expect(readTags(f).year).toBe('2014')
    const g = await escribir(f, { genre: 'Tango' })
    expect([readTags(g).year, readTags(g, { exact: true }).year, dice(g, 'INFO ICRD')]).toEqual(['2014', '2014', ['20140617']])
  })
  it('un AIFF: el NAME es el título, también con largo impar antes de COMM', () => {
    expect(readTags(aiff(be('NAME', 'Uno'), comm, ssnd)).title).toBe('Uno')
  })
})

describe('escribir', () => {
  it('el ID3 y la lista INFO dicen lo mismo, los demás datos quedan y lo ajeno queda byte a byte y en su orden', async () => {
    const f = wav(fmt, info(I), data, ...AJENOS), g = await escribir(f, { artist: 'Divididos', album: 'Acariciando lo áspero', track: '7' })
    expect([dice(g, 'INFO IART'), dice(g, 'INFO IPRD'), dice(g, 'INFO IPRT'), dice(g, 'INFO INAM'), dice(g, 'INFO ISFT')]).toEqual([['Divididos'], ['Acariciando lo áspero'], ['7/12'], ['Uno'], ['Lavf60']])
    expect(readTags(g)).toEqual({ title: 'Uno', artist: 'Divididos', albumArtist: null, album: 'Acariciando lo áspero', track: '7', year: '1998', genre: 'Rock' })
    expect(readTags(g, { exact: true, soloId3: true })).toMatchObject({ title: 'Uno', artist: 'Divididos', album: 'Acariciando lo áspero', track: '7' })
    expect(ajenos(g)).toEqual(ajenos(f))
    expect(bloques(g).map(([k]) => k)).toEqual([...bloques(f).map(([k]) => k), 'id3 ']) // ni una lista vacía, ni IDVX, ni relleno
  })
  it('más de diez bloques, y dos listas INFO: se escriben las dos', async () => {
    const raro = (i: number) => ck(`xx${10 + i}`, `n${i}`)
    const f = wav(fmt, raro(1), info({ IART: 'La Renga' }), ...[2, 3, 4, 5, 6, 7].map(raro), data, raro(8), ck('id3 ', id3({ TPE1: 'La Renga', TIT2: 'Uno' })), info(I), raro(9))
    const g = await escribir(f, { artist: 'Divididos' })
    expect([dice(g, 'INFO IART'), readTags(g, { soloId3: true }).artist]).toEqual([['Divididos', 'Divididos'], 'Divididos'])
    expect(bloques(g).map(([k]) => k)).toEqual(bloques(f).map(([k]) => k))
  })
  it('un dato vacío se saca de todos lados', async () => {
    const g = await escribir(wav(fmt, info(I), data, ck('id3 ', id3({ TPE1: 'La Renga', TIT2: 'Uno' }))), { artist: null })
    expect([dice(g, 'INFO IART'), readTags(g).artist, readTags(g).title]).toEqual([[], null, 'Uno'])
  })
  it('un AIFF con algo después del ID3: no se pierde ni un byte (antes, 8)', async () => {
    const f = aiff(be('NAME', 'Uno'), comm, ssnd, be('ID3 ', id3({ TIT2: 'Uno', TPE1: 'La Renga' })), be('MARK', '\0\x01\0\x01\0\0\0\x05\x01A'), be('AUTH', 'La Renga'), be('(c) ', '1998'))
    const g = await escribir(f, { title: 'Un título más largo', artist: 'Divididos' })
    expect([dice(g, 'NAME'), dice(g, 'AUTH'), dice(g, '(c) ')]).toEqual([['Un título más largo'], ['Divididos'], ['1998']])
    expect(ajenos(g)).toEqual(ajenos(f))
  })
  it('un AUTH que era otra cosa (el autor) queda como está', async () => {
    expect(dice(await escribir(aiff(comm, ssnd, be('ID3 ', id3({ TPE1: 'La Renga' })), be('AUTH', 'Chizzo')), { artist: 'Divididos' }), 'AUTH')).toEqual(['Chizzo'])
  })
})

describe('los acentos', () => {
  const canción = Buffer.from('Canción', 'latin1')
  it('un WAV con letras de Windows se lee bien y se escribe con las mismas', async () => {
    const f = wav(fmt, info({ INAM: canción, IART: 'La Renga' }), data)
    expect(readTags(f).title).toBe('Canción')
    const g = await escribir(f, { artist: 'Los Piojos ñ' })
    expect([dice(g, 'INFO IART', 'latin1'), readTags(g).artist, readTags(g).title]).toEqual([['Los Piojos ñ'], 'Los Piojos ñ', 'Canción'])
  })
  it('en UTF-8, sigue en UTF-8; y lo que no entra en las letras de Windows, también', async () => {
    expect(dice(await escribir(wav(fmt, info({ INAM: 'Canción', IART: 'x' }), data), { artist: 'Ñandú' }), 'INFO IART')).toEqual(['Ñandú'])
    expect(dice(await escribir(wav(fmt, info({ INAM: canción, IART: 'x' }), data), { artist: '東京' }), 'INFO IART')).toEqual(['東京'])
  })
  it('un AIFF con las letras de una Mac vieja', async () => {
    const f = aiff(be('NAME', Buffer.from([0x43, 0x61, 0x6e, 0x63, 0x69, 0x97, 0x6e])), comm, ssnd)
    expect(readTags(f).title).toBe('Canción')
    expect(dice(await escribir(f, { title: 'Año' }), 'NAME', 'latin1')).toEqual(['A\x96o'])
  })
})

describe('los que no cierran', () => {
  const intacto = (f: string, por: RegExp) => { const antes = fs.readFileSync(f); expect(() => writeTags(f, { title: 'Otro' })).toThrow(por); expect(fs.readFileSync(f).equals(antes)).toBe(true) }
  it('sin el bloque del sonido: no se escribe y se dice por qué (los que quedaron sin cerrar, en bloques-control.test.ts)', () => { intacto(wav(fmt, info(I)), /no tiene el bloque del sonido/) })
  it('RF64 y BW64: no se tocan', () => {
    for (const t of ['RF64', 'BW64']) { const b = forma('WAVE', [fmt, data]); b.write(t, 0, 'latin1'); intacto(hacer(b), new RegExp(t)) }
  })
  it('un encabezado que dice menos, con bloques después: se escribe y queda bien dicho', async () => {
    const b = forma('WAVE', [fmt, data, info(I)]); b.writeUInt32LE(36 + sonido.length, 4)
    const g = await escribir(hacer(b), { artist: 'Divididos' })
    expect([dice(g, 'INFO IART'), dice(g, 'INFO INAM')]).toEqual([['Divididos'], ['Uno']]) // `bloques` controla el largo del encabezado
  })
  it('restos al final que no son un bloque: quedan, y el encabezado no los cuenta', async () => {
    const resto = Buffer.from('TAG\0\0\0\0\0\0\0\0\0\0'), f = hacer(Buffer.concat([forma('WAVE', [fmt, data]), resto])), b = fs.readFileSync(await escribir(f, { title: 'Uno' }))
    expect([b.subarray(-resto.length).equals(resto), b.readUInt32LE(4) + 8 + resto.length]).toEqual([true, b.length])
  })
  it('al último bloque, impar, le faltaba su relleno: se agrega', async () => {
    const b = forma('WAVE', [fmt, data, ck('raro', 'abc')]).subarray(0, -1)
    expect(dice(await escribir(hacer(b), { title: 'Uno' }), 'raro')).toEqual(['abc'])
  })
})

describe('el control de antes de reemplazar', () => {
  const con = async (toque: (b: Buffer) => Buffer) => {
    const f = aiff(comm, ssnd, be('ID3 ', id3({ TIT2: 'Uno' })), be('MARK', '\0\x01\0\x01\0\0\0\x05\x01A'), be('ANNO', 'nota')), g = await escribir(f, { title: 'Dos' })
    fs.writeFileSync(g, toque(fs.readFileSync(g)))
    return controlarBloques(f, g, ['title'])
  }
  it('ve los 8 bytes que se comía la librería, un bloque cambiado, uno de menos, uno de más y el encabezado mal', async () => {
    const at = (b: Buffer, s: string) => b.indexOf(s), declarar = (b: Buffer) => { b.writeUInt32BE(b.length - 8, 4); return b }
    await expect(con((b) => b)).resolves.toBeUndefined()
    await expect(con((b) => declarar(Buffer.concat([b.subarray(0, at(b, 'MARK')), b.subarray(at(b, 'MARK') + 8)])))).rejects.toThrow(/No se tocó/)
    await expect(con((b) => { b.write('N', at(b, 'nota')); return b })).rejects.toThrow(/ANNO/)
    await expect(con((b) => { b[at(b, 'SSND') + 900] ^= 1; return b })).rejects.toThrow(/SSND/)
    await expect(con((b) => declarar(Buffer.from(b.subarray(0, at(b, 'ANNO')))))).rejects.toThrow(/ANNO/)
    await expect(con((b) => declarar(Buffer.concat([b, be('raro', 'abcd')])))).rejects.toThrow(/raro/)
    await expect(con((b) => { b.writeUInt32BE(b.length - 20, 4); return b })).rejects.toThrow(/bien armado/)
  })
  it('un renglón de INFO que no se pidió cambiar', async () => {
    const f = wav(fmt, info(I), data), g = await escribir(f, { artist: 'Divididos' }), b = fs.readFileSync(g)
    b.write('X', b.indexOf('Detonador')); fs.writeFileSync(g, b)
    await expect(controlarBloques(f, g, ['artist'])).rejects.toThrow(/IPRD/)
  })
})
