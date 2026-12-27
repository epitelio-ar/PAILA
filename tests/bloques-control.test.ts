// WAV y AIFF difíciles por dentro (core/bloques.ts, bloques-tags.ts, id3-control.ts), con archivos armados a mano: los que no se cerraron, los
// impares sin su byte de relleno, un bloque sin nombre en el medio, dos ID3, y que adentro del ID3 no cambie nada que no se pidió.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { controlarBloques } from '@paila/core/bloques-control'
import { readTags, writeTags } from '@paila/core/tagio'
import { AJENOS, be, bloques, ck, comm, data, dice, fmt, forma, id3, info, sonido, ssnd } from './bloques-base'

let dir: string, n = 0
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-bloques-c-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const hacer = (b: Buffer, ext = 'wav') => { const f = path.join(dir, `${++n}.${ext}`); fs.writeFileSync(f, b); return f }
const wav = (...cs: Buffer[]) => hacer(forma('WAVE', cs)), aiff = (...cs: Buffer[]) => hacer(forma('AIFF', cs), 'aiff')
async function escribir(f: string, cambio: Parameters<typeof writeTags>[1]) {
  const g = f.replace(/(\.\w+)$/, '-nuevo$1')
  fs.copyFileSync(f, g); writeTags(g, cambio); await controlarBloques(f, g, Object.keys(cambio))
  return g
}
const largo = (v: number) => { const d = Buffer.from(data); d.writeUInt32LE(v, 4); return d }

describe('una grabación que quedó sin cerrar', () => {
  it.each([['0', 0], ['el máximo', 0xffffffff], ['la mitad del máximo', 0x7fffffff], ['dos bytes de más', sonido.length + 2], ['veinte veces más', sonido.length * 20]])('el sonido dice medir %s: se escribe adelante, y ni el sonido ni ese largo cambian', async (_n, v) => {
    const f = wav(fmt, info({ IART: 'La Renga' }), largo(v)), g = await escribir(f, { title: 'Otro', artist: 'Divididos' }), b = fs.readFileSync(g)
    expect(readTags(g)).toMatchObject({ title: 'Otro', artist: 'Divididos' })
    expect(b.subarray(-sonido.length - 8).equals(largo(v))).toBe(true)
    const h = await escribir(g, { title: 'Un título bastante más largo que el de antes' }) // y otra vez, con el ID3 ya puesto
    expect([readTags(h).title, fs.readFileSync(h).subarray(-sonido.length - 8).equals(largo(v))]).toEqual(['Un título bastante más largo que el de antes', true])
  })
  it('si el encabezado tampoco sabía su largo, queda como estaba; si lo decía, crece lo que creció', async () => {
    const b = forma('WAVE', [fmt, largo(0xffffffff)]); b.writeUInt32LE(0xffffffff, 4)
    expect(fs.readFileSync(await escribir(hacer(b), { title: 'x' })).readUInt32LE(4)).toBe(0xffffffff)
    const g = fs.readFileSync(await escribir(wav(fmt, largo(0)), { title: 'x' })); expect(g.readUInt32LE(4)).toBe(g.length - 8)
  })
  it('un AIFF que promete más sonido', async () => {
    const s = Buffer.from(ssnd); s.writeUInt32BE(ssnd.length + 500, 4)
    const g = await escribir(aiff(comm, s), { title: 'Otro' })
    expect([readTags(g).title, fs.readFileSync(g).subarray(-s.length).equals(s)]).toEqual(['Otro', true])
  })
  it('el control ve si le cambian el largo que prometía', async () => {
    const f = wav(fmt, largo(0)), g = await escribir(f, { title: 'x' }), b = fs.readFileSync(g)
    b.writeUInt32LE(sonido.length + 100, b.length - sonido.length - 4); fs.writeFileSync(g, b)
    await expect(controlarBloques(f, g, ['title'])).rejects.toThrow(/data/)
  })
})

describe('un bloque impar sin su byte de relleno', () => {
  const impar = ck('data', sonido.subarray(1)).subarray(0, -1)
  it('los cues, sus nombres y lo demás quedan enteros, y se encuentran', async () => {
    const g = await escribir(hacer(forma('WAVE', [fmt, impar, ...AJENOS, info({ IART: 'La Renga' })]).subarray(0, -1)), { artist: 'Divididos' }), quiere = bloques(wav(fmt, ...AJENOS))
    expect(bloques(g).filter(([k]) => !/data|id3|INFO/.test(k))).toEqual(quiere)
    expect([dice(g, 'INFO IART'), readTags(g).artist]).toEqual([['Divididos'], 'Divididos'])
  })
  it('el control frena si el ID3 nuevo parte los cues', async () => {
    const f = wav(fmt, impar, ...AJENOS), b = fs.readFileSync(f), en = 12 + fmt.length + impar.length + 1
    const g = Buffer.concat([b.subarray(0, en), ck('id3 ', id3({ TIT2: 'Uno' })), b.subarray(en)]); g.writeUInt32LE(g.length - 8, 4)
    await expect(controlarBloques(f, hacer(g), ['title'])).rejects.toThrow(/No se tocó/)
  })
})

it('un bloque sin nombre en el medio no esconde lo que sigue; los restos del final siguen siendo restos', async () => {
  const f = wav(fmt, data, ck('\0\x01\x02\x03', 'algo raro'), info({ IART: 'La Renga' })), g = await escribir(f, { artist: 'Divididos' })
  expect([dice(g, 'INFO IART'), bloques(g).map(([k]) => k)]).toEqual([['Divididos'], ['fmt ', 'data', '\0\x01\x02\x03', 'INFO IART', 'id3 ']])
  const resto = Buffer.alloc(24), h = await escribir(hacer(Buffer.concat([forma('WAVE', [fmt, data]), resto])), { title: 'x' })
  expect(fs.readFileSync(h).subarray(-24).equals(resto)).toBe(true)
})
it('dos ID3: se escriben los dos, cada uno con lo suyo', async () => {
  const f = wav(fmt, data, ck('id3 ', id3({ TPE1: 'La Renga', TIT2: 'Uno', TCOM: 'Chizzo' })), ck('id3 ', id3({ TPE1: 'La Renga', TSSE: 'otro programa' }))), g = await escribir(f, { artist: 'Divididos' })
  const de = bloques(g).filter(([k]) => k === 'id3 ').map(([, d]) => d.toString('latin1'))
  expect(de.map((s) => ['Divididos', 'La Renga', 'Uno', 'Chizzo', 'otro programa'].filter((x) => s.includes(x)))).toEqual([['Divididos', 'Uno', 'Chizzo'], ['Divididos', 'otro programa']])
  expect(readTags(await escribir(g, { artist: null })).artist).toBeNull()
})
it('un AIFF con el ID3 en minúscula: queda con el nombre que leen todos', async () => {
  const g = await escribir(aiff(comm, ssnd, be('id3 ', id3({ TPE1: 'La Renga', TIT2: 'Uno' }))), { artist: 'Divididos' })
  expect([bloques(g).map(([k]) => k), readTags(g)]).toEqual([['COMM', 'SSND', 'ID3 '], expect.objectContaining({ artist: 'Divididos', title: 'Uno' })])
})

describe('lo que no se pidió pasa entero', () => {
  const I = { INAM: 'Uno', IART: 'La Renga', IPRT: '3/12', ICRD: '1998-05-03', IGNR: 'Rock; Pop' }
  it('al crear el ID3: la pista de cuántas es, y la fecha completa', async () => {
    const d = bloques(await escribir(wav(fmt, info(I), data), { artist: 'Divididos' })).find(([k]) => k === 'id3 ')![1].toString('latin1')
    expect(['3/12', '1998-05-03', 'Rock; Pop'].filter((x) => !d.includes(x))).toEqual([])
  })
  const mp = (o: Record<string, Buffer>, marcas = 0, ver = 4) => {
    const fr = Buffer.concat(Object.entries(o).map(([k, d]) => { const h = Buffer.alloc(10); h.write(k.slice(0, 4), 0, 'latin1'); h[6] = d.length >> 7; h[7] = d.length & 0x7f; if (ver === 3) h.writeUInt32BE(d.length, 4); h[8] = marcas; return Buffer.concat([h, d]) }))
    return Buffer.concat([Buffer.from(`ID3${String.fromCharCode(ver)}\0\0`, 'latin1'), Buffer.from([0, 0, fr.length >> 7, fr.length & 0x7f]), fr])
  }
  const L = (s: string) => Buffer.from(s, 'latin1')
  const CUADROS = {
    TIT2: L('\0Uno'), TPE1: L('\0La Renga'), TDRC: L('\x001998-05-03'), TRCK: L('\x003/12'), TMCL: L('\0guitarra\0Chizzo'), APIC: L('\0image/png\0\x03\0\x89PNG\xff\0\xff\xe0datos'),
    GEOB: L('\0application/octet-stream\0\0Serato Markers2\0\x01\x01cues\0\xff'), COMM: L('\0eng\0hola'), COMMb: L('\0engiTunNORM\0 000A'), PRIV: L('dueno\0\x01\x02\xff'), TXXX: L('\0MI CLAVE\0su valor'), RVAD: L('\0\x10\0\0\0\0'), WOAR: L('http://x'),
  }
  it.each([[4, 0], [3, 0], [4, 0x40], [3, 0x80]])('adentro de un ID3v2.%i (marcas %i): la tapa, los cues, los comentarios y los de otros programas', async (ver, marcas) => {
    const f = wav(fmt, data, ck('id3 ', mp(CUADROS, marcas, ver))), g = await escribir(f, { artist: 'Divididos' })
    expect(readTags(g)).toMatchObject({ title: 'Uno', artist: 'Divididos', track: '3', year: '1998' })
    const de = bloques(g).find(([k]) => k === 'id3 ')![1].toString('latin1')
    for (const [k, d] of Object.entries(CUADROS)) if (k !== 'TPE1') expect([k, de.includes(d.toString('latin1'))]).toEqual([k, true])
  })
  it('el control ve cada cuadro que cambia, falta o sobra', async () => {
    const f = wav(fmt, data, ck('id3 ', mp(CUADROS)))
    const con = async (o: Record<string, Buffer>) => controlarBloques(f, wav(fmt, data, ck('id3 ', mp(o))), ['artist'])
    await expect(con({ ...CUADROS, TPE1: L('\0Divididos') })).resolves.toBeUndefined()
    for (const k of Object.keys(CUADROS)) {
      if (k === 'TPE1') continue
      const { [k]: d, ...sin } = CUADROS as Record<string, Buffer>, x = Buffer.from(d); x[x.length - 1] ^= 1
      await expect(con(sin)).rejects.toThrow(k.slice(0, 4)); await expect(con({ ...CUADROS, [k]: x })).rejects.toThrow(k.slice(0, 4))
    }
    await expect(con({ ...CUADROS, TCOM: L('\0nuevo') })).rejects.toThrow(/TCOM/)
  })
})

// Salieron armando miles de archivos raros al azar (27/12)
describe('un ID3 raro no pierde nada', () => {
  const cuadro = (id: string, d: Buffer | string) => { const h = Buffer.alloc(10); h.write(id); h.writeUInt32BE(d.length, 4); return Buffer.concat([h, Buffer.from(d as string, 'latin1')]) }
  const tag = (marca: number, de: Buffer, dice = de.length) => Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, marca, 0, dice >> 14, (dice >> 7) & 127, dice & 127]), de])
  const adentro = (f: string) => bloques(f).find(([k]) => k === 'id3 ')![1]
  it('un cuadro que la librería no sabe volver a armar sale con sus bytes', async () => {
    const raros = [cuadro('RVAD', '\x03\x10\0\0\x01\xff'), cuadro('UFID', 'http://x\0a\0b\0c')]
    const g = await escribir(wav(fmt, data, ck('id3 ', tag(0, Buffer.concat([cuadro('TIT2', '\0Uno'), ...raros])))), { title: 'Dos' })
    expect(raros.map((r) => adentro(g).includes(r))).toEqual([true, true])
  })
  it('uno «desincronizado» se guarda de la forma que leen todos', async () => {
    const g = await escribir(wav(fmt, data, ck('id3 ', tag(0x80, Buffer.concat([cuadro('TIT2', '\0Uno'), cuadro('TPE1', '\0Rock')])))), { title: 'Dos' })
    expect([adentro(g)[5] & 0x80, readTags(g)]).toMatchObject([0, { title: 'Dos', artist: 'Rock' }])
  })
  it('uno que dice medir más que su bloque se lee y se escribe', async () => {
    const g = await escribir(wav(fmt, data, ck('id3 ', tag(0, cuadro('TPE1', '\0Rock'), 400))), { title: 'Dos' })
    expect(readTags(g)).toMatchObject({ title: 'Dos', artist: 'Rock' })
  })
})
