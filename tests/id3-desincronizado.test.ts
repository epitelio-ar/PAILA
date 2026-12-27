// ID3 «desincronizados» (core/id3-desincronizado.ts): lo dice la cabecera, la marca de cada cuadro, las dos o mezclado, en la 2.3 y la 2.4.
// Cambiar un dato no rompe los demás (textos, tapa, GEOB de Serato, letra, comentario), y el control lo ve si pasa (core/id3-control.ts). El
// 27/12 uno que lo avisaba solo en la cabecera quedaba con los datos rotos y decía «Aplicado». Aplicar y deshacer, con ffmpeg.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import type { Id3v2Tag } from 'node-taglib-sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { controlarId3, cuadros, id3De } from '@paila/core/id3-control'
import { resolver } from '@paila/core/id3-desincronizado'
import { probe } from '@paila/core/probe'
import { readTags, writeTags } from '@paila/core/tagio'
import { armar, ffmpeg, ffprobe, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { vi.restoreAllMocks(); b?.cerrar(); b = null })
const siete = (n: number) => Buffer.from([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]), cuatro = (n: number) => { const x = Buffer.alloc(4); x.writeUInt32BE(n); return x }
const conCeros = (x: Buffer) => Buffer.from([...x].flatMap((c, i) => (c === 255 && (i + 1 === x.length || x[i + 1] >= 0xe0 || x[i + 1] === 0) ? [c, 0] : [c])))
const u16 = (s: string) => Buffer.concat([Buffer.from([255, 254]), Buffer.from(s, 'utf16le')]), L = (s: string) => Buffer.from(s, 'latin1')
/** Una tapa con lo que trae un JPEG: marcas ff d8 / ff e0 y muchos «ff 00» que son de la foto. */
const FOTO = Buffer.concat([Buffer.from([255, 0xd8, 255, 0xe0]), Buffer.from(Array.from({ length: 300 }, (_, i) => [255, 0, i & 255]).flat()), Buffer.from([255, 0xd9])])
const TODO: [string, Buffer][] = [
  ['TIT2', Buffer.concat([L('\x01'), u16('Temaÿ')])], ['TPE1', Buffer.concat([L('\x01'), u16('Ñandú')])], ['TCON', L('\0Rap/Hip Hop')],
  ['APIC', Buffer.concat([L('\0image/jpeg\0\x03\0'), FOTO])], ['GEOB', Buffer.concat([L('\0application/octet-stream\0\0Serato Markers2\0'), Buffer.from([1, 255, 0, 255, 255, 0, 7])])],
  ['USLT', Buffer.concat([L('\x01eng'), u16(''), L('\0\0'), u16('La letra ÿĀ')])], ['COMM', Buffer.concat([L('\x01eng'), u16(''), L('\0\0'), u16('un comentario')])], ['PRIV', Buffer.concat([L('de otro\0'), Buffer.from([255, 0, 255, 250])])],
]
interface Forma { v: 3 | 4; cabecera: boolean; marca: (i: number) => boolean; ceros: (i: number) => boolean; junto?: boolean }
const si = () => true, no = () => false, par = (i: number) => i % 2 === 0
function tag(f: Forma, cs = TODO) {
  const c = Buffer.concat(cs.map(([id, d], i) => { const x = f.ceros(i) ? conCeros(d) : d; return Buffer.concat([L(id), f.v === 4 ? siete(x.length) : cuatro(x.length), Buffer.from([0, f.marca(i) ? 2 : 0]), x]) }))
  const d = Buffer.concat([f.junto ? conCeros(c) : c, Buffer.alloc(64)])
  return Buffer.concat([L('ID3'), Buffer.from([f.v, 0, f.cabecera ? 128 : 0]), siete(d.length), d])
}
const FORMAS: [string, Forma][] = [
  ['2.4, solo la cabecera', { v: 4, cabecera: true, marca: no, ceros: si }], ['2.4, solo los cuadros', { v: 4, cabecera: false, marca: si, ceros: si }], ['2.4, las dos cosas', { v: 4, cabecera: true, marca: si, ceros: si }],
  ['2.4, algunos cuadros marcados y la cabecera no', { v: 4, cabecera: false, marca: par, ceros: par }], ['2.4, la cabecera y algunos marcados', { v: 4, cabecera: true, marca: par, ceros: si }],
  ['2.3, todo junto', { v: 3, cabecera: true, marca: no, ceros: no, junto: true }], ['2.3, cuadro por cuadro', { v: 3, cabecera: true, marca: no, ceros: si }],
]
const con = async (t: Buffer) => {
  b = await armar({ temas: [], copias: [], sueltos: [['x.mp3', '']], antes: (d) => {
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=2:a=0.2:seed=3', '-id3v2_version', '0', '-write_xing', '0', `${d}/s.mp3`]); fs.writeFileSync(`${d}/M/x.mp3`, Buffer.concat([t, fs.readFileSync(`${d}/s.mp3`)]))
  } })
  return b.id('x.mp3')
}
/** Lo que trae de verdad el archivo, cuadro por cuadro, sin uno. */
const trae = (x: Buffer, sin: string) => cuadros(x).filter((c) => c.id !== sin).map((c) => [c.id, c.dice])
const LIMPIO = tag({ v: 4, cabecera: false, marca: no, ceros: no })

describe('cambiar solo el género', () => {
  it.each(FORMAS)('%s: lo demás queda igual, ffprobe lo lee, y deshacer lo devuelve byte a byte', async (_n, f) => {
    const id = await con(tag(f)), file = b!.M('x.mp3'), era = fs.readFileSync(file)
    expect(readTags(file)).toMatchObject({ title: 'Temaÿ', artist: 'Ñandú', genre: 'Rap/Hip Hop' })
    b!.changes.stage([id], 'genre' as never, 'Rock'); const r = await b!.aplicar()
    expect(trae(fs.readFileSync(file), 'TCON')).toEqual(trae(LIMPIO, 'TCON'))
    expect(await probe(ffprobe, file)).toMatchObject({ title: 'Temaÿ', artist: 'Ñandú', genre: 'Rock' })
    expect((await b!.hist.undo('aplicar', r.tanda)).failed).toEqual([]); expect(fs.readFileSync(file).equals(era)).toBe(true)
  })
})

describe('mezclado: la cabecera dice «todos» y hay un cuadro que nunca pasó por eso', () => {
  // la foto entera, sin marca: sus «ff 00» son de la foto, pero ffprobe los sacaría igual. No se sabe: la cabecera y ese cuadro quedan como están
  const f: Forma = { v: 4, cabecera: true, marca: (i) => i !== 3, ceros: (i) => i !== 3 }
  it('la foto queda con sus bytes, y los otros se siguen leyendo', async () => {
    const id = await con(tag(f)), file = b!.M('x.mp3'), era = fs.readFileSync(file)
    b!.changes.stage([id], 'artist' as never, 'Otro ÿ'); const r = await b!.aplicar(), x = fs.readFileSync(file)
    expect([x[5] & 128, x.includes(FOTO)]).toEqual([128, true])
    expect(await probe(ffprobe, file)).toMatchObject({ title: 'Temaÿ', artist: 'Otro ÿ', genre: 'Rap/Hip Hop' })
    expect(trae(x, 'TPE1')).toEqual(trae(era, 'TPE1'))
    expect((await b!.hist.undo('aplicar', r.tanda)).failed).toEqual([]); expect(fs.readFileSync(file).equals(era)).toBe(true)
  })
  it('si trae anotado cuánto mide, se sabe: la foto queda entera y la cabecera ya no hace falta', () => {
    const x = Buffer.concat([siete(FOTO.length), FOTO]), d = Buffer.concat([L('APIC'), siete(x.length), Buffer.from([0, 1]), x]), r = resolver(d, 4, false)!
    expect([r.entera, r.datos.includes(FOTO)]).toEqual([true, true])
  })
  it('sin ningún «ff 00» no hay duda', () => {
    const x = Buffer.from([0, 255, 0xd8, 255, 0xe0, 1]), d = Buffer.concat([L('APIC'), siete(x.length), Buffer.from([0, 0]), x])
    expect(resolver(d, 4, false)).toEqual({ entera: true, datos: d })
  })
})

describe('rarezas del 27/12: lo que se leía corrido, o se negaba de más', () => {
  const T: [string, Buffer][] = [['TIT2', L('\0Uno')], ['TPE1', L('\0Ana')]], u4 = cuatro
  const cuadro = (id: string, d: Buffer, mide = d.length) => (id.length === 3 ? Buffer.concat([L(id), u4(mide).subarray(1), d]) : Buffer.concat([L(id), u4(mide), Buffer.alloc(2), d]))
  const armado = (v: number, marca: number, ...c: Buffer[]) => { const d = Buffer.concat(c); return Buffer.concat([L('ID3'), Buffer.from([v, 0, marca]), siete(d.length), d]) }
  const T3 = T.map(([k, d]) => cuadro(k, d)), T2 = [cuadro('TT2', L('\0Uno')), cuadro('TP1', L('\0Ana'))], relleno = Buffer.alloc(40), dato = Buffer.from([1, 2, 255, 0, 255, 0xe1, 9])
  const rock = async (t: Buffer) => { const id = await con(t), file = b!.M('x.mp3'), era = fs.readFileSync(file); b!.changes.stage([id], 'genre' as never, 'Rock'); return { file, era, r: await b!.changes.apply() } }
  it('2.3 cuadro por cuadro con muchos ceros agregados: el título y el artista no desaparecen', async () => {
    const { file, r } = await rock(armado(3, 128, cuadro('PRIV', Buffer.concat(Array.from({ length: 4 }, () => Buffer.from([255, 0, 0xe0])))), ...T3, relleno))
    expect(r.failed).toEqual([]); expect(await probe(ffprobe, file)).toMatchObject({ title: 'Uno', artist: 'Ana', genre: 'Rock' })
    expect(cuadros(fs.readFileSync(file)).map((c) => c.id)).toEqual(['PRIV', 'TIT2', 'TPE1', 'TCON'])
  })
  it('desincronizado y no cierra: no se escribe, y se dice', async () => {
    const { file, era, r } = await rock(armado(3, 128, ...T3, Buffer.alloc(9), L('restos')))
    expect(JSON.stringify(r)).toMatch(/dañados/); expect(fs.readFileSync(file).equals(era)).toBe(true)
  })
  it.each<[string, Buffer, string]>([
    ['uno vacío en el medio', armado(3, 0, T3[0], cuadro('TCOM', Buffer.alloc(0)), T3[1], cuadro('TSSE', L('\0x')), relleno), 'TIT2 TPE1 TSSE TCON'],
    ['el último dice medir de más', armado(3, 0, ...T3, cuadro('PRIV', dato, 500)), 'TIT2 TPE1 PRIV TCON'],
    ['el último, grande, dice medir de más: no se lleva sonido', armado(3, 0, ...T3, cuadro('PRIV', Buffer.alloc(3000, 7), 3500)), 'TIT2 TPE1 PRIV TCON'],
    ['el último de una 2.2', armado(2, 0, ...T2, cuadro('PIC', Buffer.concat([L('\0PNG\x03\0'), dato]), 500)), 'TT2 TP1 PIC TCO'],
  ])('%s: se escribe, y lo demás queda', async (_n, t, ids) => {
    const { file, era, r } = await rock(t), x = fs.readFileSync(file)
    expect(r.failed).toEqual([]); expect(cuadros(x).map((c) => c.id).join(' ')).toBe(ids)
    expect(trae(x, ids.slice(-4).trim())).toEqual(trae(era, '')); expect(await probe(ffprobe, file)).toMatchObject({ title: 'Uno', artist: 'Ana', genre: 'Rock' })
  })
  it('un género con barra se lee igual con un cuadro vacío antes', async () => {
    await con(armado(3, 0, T3[0], cuadro('TCOM', Buffer.alloc(0)), cuadro('TCON', L('\0Rap/Hip Hop')), relleno)); expect(readTags(b!.M('x.mp3')).genre).toBe('Rap/Hip Hop')
  })
  it.each<[string, Buffer]>([
    ['PIC', L('\0WEB\x03la tapa\0')], ['GEO', Buffer.concat([L('\x01application/x\0'), u16('arch'), L('\0\0'), u16('dñā'), L('\0\0')])],
  ])('en la 2.2, %s queda byte a byte, y el control mira también el principio', async (id, h) => {
    const d = Buffer.concat([h, dato]), { file, r } = await rock(armado(2, 0, ...T2, cuadro(id, d), relleno))
    expect(r.failed).toEqual([]); expect(fs.readFileSync(file).includes(cuadro(id, d))).toBe(true)
    const otro = Buffer.from(d); otro[2] ^= 1; const g = `${b!.dir}/g.mp3`; fs.writeFileSync(g, armado(2, 0, ...T2, cuadro(id, otro), relleno))
    expect(() => controlarId3(armado(2, 0, ...T2, cuadro(id, d), relleno), g, ['genre'])).toThrow(id)
  })
})

describe('el control de los MP3', () => {
  it('ve un cuadro que cambió, que falta o que sobra; lo pedido no', async () => {
    await con(LIMPIO); const f = b!.M('x.mp3'), g = `${b!.dir}/g.mp3`, son = fs.readFileSync(f).subarray(LIMPIO.length)
    const nuevo = (cs: [string, Buffer][]) => { fs.writeFileSync(g, Buffer.concat([tag({ v: 4, cabecera: false, marca: no, ceros: no }, cs), son])); return () => controlarId3(id3De(f), g, ['title']) }
    expect(nuevo(TODO.map(([k, d]) => [k, k === 'TIT2' ? L('\0Otro') : d]))).not.toThrow()
    for (const k of ['TPE1', 'APIC', 'GEOB', 'USLT', 'COMM', 'PRIV']) {
      expect(nuevo(TODO.filter(([c]) => c !== k))).toThrow(k); expect(nuevo(TODO.map(([c, d]) => [c, c === k ? conCeros(d) : d]))).toThrow(k)
    }
    expect(nuevo([...TODO, ['TCOM', L('\0nuevo')]])).toThrow('TCOM')
  })
  it('si no cierra, no se escribe y se dice', async () => {
    const id = await con(LIMPIO), file = b!.M('x.mp3'), era = fs.readFileSync(file), tagio = await import('node-taglib-sharp')
    const arma = tagio.Id3v2Tag.prototype.render; vi.spyOn(tagio.Id3v2Tag.prototype, 'render').mockImplementation(function (this: Id3v2Tag) { this.removeFrames(tagio.Id3v2FrameIdentifiers.PRIV); return arma.call(this) })
    b!.changes.stage([id], 'title' as never, 'Otro'); const r = await b!.changes.apply()
    expect(JSON.stringify(r)).toContain('ID3 PRIV'); expect(fs.readFileSync(file).equals(era)).toBe(true)
  })
  it('un MP3 sin ID3 se escribe como siempre', async () => {
    await con(Buffer.alloc(0)); const f = b!.M('x.mp3'), g = `${b!.dir}/g.mp3`; fs.copyFileSync(f, g); writeTags(g, { title: 'Uno' })
    expect(() => controlarId3(id3De(f), g, ['title'])).not.toThrow()
  })
})
