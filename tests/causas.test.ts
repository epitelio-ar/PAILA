// Por qué falló algo con un archivo (core/causas.ts): qué se arregla solo y qué no, con una frase simple en los dos idiomas y nunca el error
// crudo. Los de Windows salen de Windows: un nombre que no acepta dice «no existe», y pisar un archivo abierto dice «sin permiso».
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { causaDe, causaDelTar, ConCausa, esPasajera, fraseDe, type Causa } from '@paila/core/causas'
import { Senal } from '@paila/core/reintento'
import { pruebaMover } from '@paila/core/safefs'
import { SinAvance } from '@paila/core/sinavance'
import { ponerIdioma } from '@paila/shared/idioma'

let dir: string
const p = (n: string) => path.join(dir, n)
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-causas-')); fs.writeFileSync(p('a.mp3'), 'x') })
afterAll(() => { ponerIdioma('es'); fs.rmSync(dir, { recursive: true, force: true }) })
const error = (code: string, mas: object = {}) => Object.assign(new Error(`${code}: raw english message, rename 'C:\\x'`), { code, syscall: 'rename', ...mas })
const falla = (f: () => unknown) => { try { f() } catch (e) { return e } throw new Error('no falló') }

const CASOS: [string, unknown, Causa, boolean][] = [
  ['tomado', error('EBUSY'), 'tomado', true],
  ['disco lleno', error('ENOSPC'), 'sin-lugar', true],
  ['base llena', Object.assign(new Error('database or disk is full'), { errcode: 13 }), 'sin-lugar', true],
  ['base ocupada', Object.assign(new Error('database is locked'), { errcode: 5 }), 'base', true],
  ['no responde', new SinAvance(), 'sin-respuesta', true],
  ['sin permiso', error('EPERM'), 'sin-permiso', false],
  ['sector dañado', error('EIO'), 'danado', false],
  ['no está', error('ENOENT', { path: 'C:\\no\\esta.mp3' }), 'no-esta', false],
  ['disco protegido', error('EROFS'), 'solo-lectura', false],
  ['envuelto en otro', new Error('No se pudo', { cause: error('EBUSY') }), 'tomado', true],
  ['uno desconocido', error('EXYZ'), 'otra', false],
]

describe('por qué falló', () => {
  it.each(CASOS)('%s', (_n, e, causa, pasa) => {
    expect([causaDe(e), esPasajera(causaDe(e))]).toEqual([causa, pasa])
    for (const i of ['es', 'en'] as const) {
      ponerIdioma(i)
      expect(fraseDe(e)).not.toMatch(/raw english|rename|syscall|C:/)
      expect(fraseDe(e).length).toBeGreaterThan(8)
    }
    ponerIdioma('es')
  })

  it.skipIf(process.platform !== 'win32')('un nombre que Windows no acepta no es «el archivo no está»', () => {
    for (const n of ['b<.mp3', `${'b'.repeat(260)}.mp3`]) expect(causaDe(falla(() => fs.renameSync(p('a.mp3'), p(n))))).toBe('nombre')
    expect(causaDe(falla(() => fs.renameSync(p('no.mp3'), p('b.mp3'))))).toBe('no-esta')
  })

  it.skipIf(process.platform !== 'win32')('abierto de verdad por otro (la base abierta no se deja mover): tomado, también si iba a pisarlo; probarlo no le cambia la fecha', () => {
    const antes = fs.statSync(p('a.mp3')).mtimeMs
    expect(pruebaMover(p('a.mp3'))).toBe('libre')
    expect(fs.statSync(p('a.mp3')).mtimeMs).toBe(antes)
    const db = new DatabaseSync(p('abierta.db')); db.exec('CREATE TABLE t (x)')
    const mover = falla(() => fs.renameSync(p('abierta.db'), p('otra.db'))), pisar = falla(() => fs.renameSync(p('a.mp3'), p('abierta.db')))
    expect([causaDe(mover), causaDe(pisar)]).toEqual(['tomado', 'tomado'])
    const senal = new Senal('tomado', mover, [])
    expect(senal.llego()).toBe(false)
    db.close()
    expect([senal.llego(), senal.llego()]).toEqual([true, false]) // una sola vez
  })

  it('probar si se deja mover no le cambia el nombre: ni las mayúsculas de un archivo ni las de una carpeta', () => {
    const d = fs.mkdtempSync(path.join(dir, 'nombres-'))
    fs.mkdirSync(path.join(d, 'disco')); fs.writeFileSync(path.join(d, 'tema uno.mp3'), 'x')
    const otro = path.join(d, 'Tema Uno.MP3'), carpeta = path.join(d, 'DISCO')
    pruebaMover(otro); causaDe(error('EPERM', { path: otro, dest: carpeta }))
    for (const x of [otro, carpeta]) new Senal('tomado', error('EBUSY', { path: x }), []).llego()
    expect(fs.readdirSync(d).sort()).toEqual(['disco', 'tema uno.mp3'])
  })

  it.skipIf(process.platform !== 'win32')('una carpeta con algo abierto adentro: avisa cuando se suelta; un enlace no se prueba', () => {
    const d = fs.mkdtempSync(path.join(dir, 'carpeta-')), disco = path.join(d, 'disco')
    fs.mkdirSync(disco)
    const db = new DatabaseSync(path.join(disco, 'abierta.db')); db.exec('CREATE TABLE t (x)')
    const e = falla(() => fs.renameSync(disco, path.join(d, 'otro')))
    expect(causaDe(e)).toBe('tomado')
    const senal = new Senal('tomado', e, [])
    expect(senal.llego()).toBe(false)
    db.close()
    expect(senal.llego()).toBe(true)
    fs.symlinkSync(disco, path.join(d, 'enlace'), 'junction')
    expect(pruebaMover(path.join(d, 'enlace'))).toBe('no')
    expect(fs.readdirSync(d).sort()).toEqual(['disco', 'enlace'])
  })

  it('la señal: si ya estaba suelto cuando falló, no dice nada; lo que no se puede saber, tampoco', () => {
    expect(new Senal('tomado', error('EBUSY', { path: p('a.mp3') }), []).llego()).toBe(false)
    expect(new Senal('sin-respuesta', new SinAvance(), [dir]).llego()).toBe(false)
  })

  it('la señal de lugar: vale lo que se hizo de más, no unos bytes', () => {
    let libres = 0
    vi.spyOn(fs, 'statfsSync').mockImplementation(() => ({ bavail: libres, bsize: 1024 * 1024 }) as unknown as fs.StatsFs)
    const s = new Senal('sin-lugar', error('ENOSPC'), [dir, null])
    const r = [1, 19, 30, 30].map((n) => { libres = n; return s.llego() })
    vi.restoreAllMocks()
    expect(r).toEqual([false, false, true, false])
  })

  it('lo que cuenta el tar de un ZIP', () => {
    expect([
      "tar.exe: Couldn't read passphrase: No such file or directory", 'tar.exe: Error opening archive: Unrecognized archive format',
      '2.mp3: ZIP decompression failed (-5): Unknown error\ntar.exe: Error exit delayed from previous errors', '1.mp3: ZIP bad CRC: 0x9938f61e should be 0x209e15d2',
      '1.mp3: Unsupported ZIP compression method (9: deflation-64-bit)\ntar.exe: Error exit delayed', '1.mp3: Write failed: No space left on device', 'algo raro',
    ].map(causaDelTar)).toEqual(['clave', 'roto', 'roto', 'roto', 'formato', 'sin-lugar', 'otra'])
    expect(fraseDe(new ConCausa('otra'))).toMatch(/no conoce/)
  })
})
