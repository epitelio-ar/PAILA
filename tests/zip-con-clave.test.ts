// Un ZIP con contraseña se reconoce por la marca de cifrado de sus archivos, no por lo que conteste el tar. En la Mac el tar recibe una
// contraseña inventada (si no, la pide y se queda esperando) y el control del cifrado común es de un solo byte: 1 de cada 256 ZIP la
// daba por buena, fallaba más adelante, y PAILA decía «está roto… bajalo de nuevo» (prueba en la Mac, 26/12). Acá sin azar: los dos bytes.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { zipPideClave } from '@paila/core/archive/zipread'
import { Inbox, TAR, type ListaIncompleta } from '@paila/core/inbox'
import { openDb } from '@paila/core/db'
import { armarZip, type EnZip } from './zip-inventado'

const FALSA = 'PAILA no abre los que tienen' // la que le pasa core/inbox.ts al tar de la Mac
const datos = Buffer.from(Array.from({ length: 60_000 }, (_, i) => (i * i * 31 + i) % 251))
const tema = (n: number, mas: Partial<EnZip> = {}): EnZip => ({ nombre: `${n}.mp3`, datos, ...mas })
const comun = (pasa: boolean) => ({ cifrado: { falsa: FALSA, pasa } })
const cortar = (z: Buffer, parte: number) => z.subarray(0, Math.floor(z.length * parte))

let dir: string, inbox: Inbox, db: ReturnType<typeof openDb>, k = 0
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-clave-')); db = openDb(path.join(dir, 'paila.db')); inbox = new Inbox(db, 'ffprobe', path.join(dir, 'zips'), 'ffmpeg') })
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const guardar = (z: Buffer) => { const f = path.join(dir, `${++k}.zip`); fs.writeFileSync(f, z); return f }
const dice = (z: Buffer) => inbox.expand([guardar(z)]).then((a) => `abrió ${a.length}`, (e: ListaIncompleta) => (/tiene contraseña/.test(e.message) ? 'clave' : /roto o no terminó de bajar/.test(e.message) ? 'roto' : e.message))

const CON_CLAVE: [string, () => Buffer][] = [false, true].flatMap((pasa) => ([8, 0] as const).flatMap((metodo) => {
  const q = `${metodo ? 'comprimido' : 'tal cual'}, ${pasa ? 'el byte que da por buena la inventada' : 'un byte cualquiera'}`
  return [
    [`todo cifrado (${q})`, () => armarZip([tema(1, { metodo, ...comun(pasa) }), tema(2, { metodo, ...comun(pasa) })])],
    [`uno sí y otro no (${q})`, () => armarZip([tema(1, { metodo }), tema(2, { metodo, ...comun(pasa) })])],
    [`cifrado y cortado (${q})`, () => cortar(armarZip([tema(1, { metodo, ...comun(pasa) }), tema(2, { metodo, ...comun(pasa) })]), 0.7)],
    [`uno sí y otro no, cortado en el cifrado (${q})`, () => cortar(armarZip([tema(1, { metodo }), tema(2, { metodo, ...comun(pasa) })]), 0.8)],
    [`lo mismo, con el largo anotado después de los datos (${q})`, () => cortar(armarZip([tema(1, { metodo, alFinal: true }), tema(2, { metodo, alFinal: true, ...comun(pasa) })]), 0.8)],
  ] as [string, () => Buffer][]
}))
CON_CLAVE.push(
  ['AES', () => armarZip([tema(1, { aes: true })])],
  ['AES, uno sí y otro no', () => armarZip([tema(1), tema(2, { aes: true })])],
  ['AES cortado', () => cortar(armarZip([tema(1, { aes: true }), tema(2, { aes: true })]), 0.7)],
)
const ROTOS: [string, () => Buffer][] = [
  ['cortado', () => cortar(armarZip([tema(1), tema(2)]), 0.7)],
  ['cortado, con el largo anotado después', () => cortar(armarZip([tema(1, { alFinal: true }), tema(2, { alFinal: true })]), 0.8)],
  ['cortado antes de llegar al cifrado', () => cortar(armarZip([tema(1), tema(2, comun(true))]), 0.3)],
  ['no es un ZIP', () => Buffer.from('esto no es un ZIP '.repeat(500))],
]

describe('la marca de cifrado', () => {
  it.each(CON_CLAVE)('%s', async (_q, z) => { expect(await zipPideClave(guardar(z()))).toBe(true) })
  it.each(ROTOS)('sin contraseña: %s', async (_q, z) => { expect(await zipPideClave(guardar(z()))).toBe(false) })

  it('la firma de un encabezado que aparece por azar adentro de la música no cuenta, y el que sigue se encuentra igual (también en 64 bits y entre dos lecturas)', async () => {
    const trampa = Buffer.concat([datos, Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 1, 0, 8, 0]), Buffer.alloc(40), datos]) // diría «cifrado»
    expect(await zipPideClave(guardar(cortar(armarZip([tema(1, { datos: trampa, metodo: 0, alFinal: true }), tema(2, { alFinal: true })]), 0.99)))).toBe(false)
    for (const alFinal of [true, 64] as const) for (const resto of [0, 1, 2, 3, 4]) {
      // el encabezado del segundo cae justo donde termina una lectura (1 MB desde el principio de los datos)
      const largo = Buffer.alloc((1 << 20) - (alFinal === 64 ? 24 : 16) - resto, 7), z = armarZip([tema(1, { datos: largo, metodo: 0, alFinal }), tema(2, { metodo: 0, ...comun(true) })])
      expect(await zipPideClave(guardar(z.subarray(0, z.length - 40_000)))).toBe(true)
    }
  })
})

describe.skipIf(process.platform !== 'darwin')('la Bandeja en la Mac', () => {
  it('el tar solo no alcanza: con uno de los dos bytes contesta que está roto', () => {
    const motivo = (pasa: boolean) => { const o = fs.mkdtempSync(path.join(dir, 'o-')); try { execFileSync(TAR, ['--passphrase', FALSA, '-xf', guardar(armarZip([tema(1, comun(pasa))])), '-C', o], { stdio: 'pipe' }); return 'abrió' } catch (e) { return String((e as { stderr: Buffer }).stderr) } }
    expect(motivo(false)).toMatch(/passphrase/i)
    expect(motivo(true)).toMatch(/decompression failed/i)
    expect(motivo(true)).not.toMatch(/passphrase/i)
  })
  it.each(CON_CLAVE)('dice que tiene contraseña: %s', async (_q, z) => { expect(await dice(z())).toBe('clave') })
  it.each(ROTOS)('dice que está roto: %s', async (_q, z) => { expect(await dice(z())).toBe('roto') })
  it('uno sano se abre', async () => { expect(await dice(armarZip([tema(1), tema(2, { metodo: 0 })]))).toBe('abrió 2') })
})
