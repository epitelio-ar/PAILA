// ¿Un MP4/M4A viene partido en pedazos? (core/mp4-partido.ts) Se reconoce por su estructura, mirando solo los encabezados de sus
// cajas. Con archivos de unos bytes armados a mano (tests/mp4-cajas.ts): sin ffmpeg, y sin leer nunca el sonido.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { esMp4Partido } from '@paila/core/mp4-partido'
import { caja, comun, partido } from './mp4-cajas'

let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-cajas-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const es = (nombre: string, b: Buffer) => { const f = path.join(dir, nombre); fs.writeFileSync(f, b); return esMp4Partido(f) }
const ftyp = caja('ftyp', Buffer.from('M4A \0\0\0\0isomiso2'))
const moov = (...hijas: Buffer[]) => caja('moov', [caja('mvhd', Buffer.alloc(100)), ...hijas])

describe('un MP4 partido en pedazos se reconoce por lo que es', () => {
  it('el común no; el que avisa en su índice que sigue en pedazos (`mvex`), sí', async () => {
    expect(await es('comun.m4a', comun())).toBe(false)
    expect(await es('partido.m4a', partido())).toBe(true)
    // aunque todavía no traiga ningún pedazo (así queda uno que se cortó al bajar)
    expect(await es('sin-pedazos.m4a', partido(0))).toBe(true)
  })
  it('con el índice al final, después de un sonido que no se lee (y de más de 4 GB en los papeles)', async () => {
    const sonido = caja('mdat', Buffer.alloc(5000, 7), true)
    expect(await es('al-final.m4a', Buffer.concat([ftyp, sonido, moov(caja('trak', Buffer.alloc(50)))]))).toBe(false)
    expect(await es('al-final-partido.m4a', Buffer.concat([ftyp, sonido, moov(caja('mvex'))]))).toBe(true)
  })
  it('un pedazo o un índice de pedazos antes de cualquier índice general, también', async () => {
    expect(await es('sidx.m4a', Buffer.concat([ftyp, caja('sidx', Buffer.alloc(40)), moov(), caja('mdat', Buffer.alloc(10))]))).toBe(true)
    expect(await es('moof.m4a', Buffer.concat([caja('styp', Buffer.from('msdh')), caja('moof', Buffer.alloc(40)), caja('mdat', Buffer.alloc(10))]))).toBe(true)
  })
  it('`mvex` cuenta solo como hija del índice, no si esas letras aparecen en otro lado', async () => {
    expect(await es('letras.m4a', Buffer.concat([ftyp, moov(caja('trak', Buffer.from('....mvex....moof....sidx'))), caja('mdat', Buffer.from('moofmvexsidx'))]))).toBe(false)
    expect(await es('nieta.m4a', Buffer.concat([ftyp, moov(caja('udta', caja('mvex'))), caja('mdat', Buffer.alloc(10))]))).toBe(false)
  })
  it('lo que no es un MP4, o está roto, no: y no se queda dando vueltas', async () => {
    expect(await es('vacio.m4a', Buffer.alloc(0))).toBe(false)
    expect(await es('corto.m4a', Buffer.from('abc'))).toBe(false)
    expect(await es('mp3.m4a', Buffer.concat([Buffer.from('ID3\x03\0\0\0\0\0\0'), Buffer.alloc(4000, 0xff)]))).toBe(false)
    // una caja que dice medir menos que su propio encabezado (ahí un lector ingenuo no avanza nunca), y una que se pasa del archivo
    const cero = Buffer.concat([ftyp, Buffer.from([0, 0, 0, 4]), Buffer.from('free'), Buffer.alloc(64)])
    expect(await es('largo-chico.m4a', cero)).toBe(false)
    const pasado = caja('moov', Buffer.alloc(20)); pasado.writeUInt32BE(0x7fffffff, 0)
    expect(await es('largo-enorme.m4a', Buffer.concat([ftyp, pasado]))).toBe(false)
    expect(await es('miles.m4a', Buffer.concat([ftyp, ...Array.from({ length: 6000 }, () => caja('free')), moov(caja('mvex'))]))).toBe(false)
  })
  it('si el archivo no se puede abrir, falla con el error de Windows (quien llama decide: no es «no está partido»)', async () => {
    await expect(esMp4Partido(path.join(dir, 'no-esta.m4a'))).rejects.toThrow(/ENOENT/)
  })
})
