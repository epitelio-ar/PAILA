// Mover a otro disco (revisión del código del 11/12/2026, etapa 3): antes de sacar el original, la copia se compara con él byte
// a byte (core/safefs.ts, moverSeguro y moverCarpetaSegura). Una copia del mismo tamaño pero mal escrita frena: el original queda
// donde estaba, la copia se saca y el tema va a "fallados" con el motivo. Lo usan el motor (ops/run.ts), los respaldos que van a
// la papelera (ops/backup-trash.ts) y NAPIA al entregar una bajada (sockseek/carpetas.ts). El otro disco se simula: el renombre
// falla con EXDEV, que es lo que contesta el sistema. Y la tapa de una carpeta de la que no se sabe el disco: a la papelera.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { openDb } from '@paila/core/db'
import { mismoContenido, moverCarpetaSegura, moverSeguro } from '@paila/core/safefs'
import { runMoves } from '@paila/core/ops/run'
import type { Step } from '@paila/core/ops/types'
import { entregar } from '@paila/core/sockseek/carpetas'
import { tapaAPapelera } from '@paila/core/restos'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-entre-discos-'))
const db = openDb(path.join(tmp, 'paila.db'))
afterAll(() => { db.close(); fs.rmSync(tmp, { recursive: true, force: true }) })
afterEach(() => vi.restoreAllMocks())

let n = 0
/** Una carpeta nueva con un archivo de 9 MB (más de dos tramos de lectura) adentro. */
const caso = () => {
  const dir = path.join(tmp, `caso-${++n}`), a = path.join(dir, 'C', 'tema.flac'), bytes = crypto.randomBytes(9 * 1024 * 1024 + 123)
  fs.mkdirSync(path.dirname(a), { recursive: true })
  fs.writeFileSync(a, bytes)
  return { dir, a, b: path.join(dir, 'F', 'tema.flac'), bytes }
}
/** Como si el destino estuviera en otro disco: el renombre contesta EXDEV. */
const otroDisco = () => vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw Object.assign(new Error('EXDEV: cross-device link not permitted'), { code: 'EXDEV' }) })
/** Un disco flojo: la copia queda del mismo tamaño pero con un byte cambiado (en el último tramo, o donde diga `en`). */
const copiaRota = (en = -1) => {
  const copiar = fs.copyFileSync.bind(fs)
  return vi.spyOn(fs, 'copyFileSync').mockImplementation((from, to, modo) => {
    copiar(from, to, modo)
    const fd = fs.openSync(to, 'r+'), pos = en < 0 ? fs.fstatSync(fd).size + en : en, uno = Buffer.alloc(1)
    try { fs.readSync(fd, uno, 0, 1, pos); uno[0] ^= 0xff; fs.writeSync(fd, uno, 0, 1, pos) } finally { fs.closeSync(fd) }
  })
}
const ROTA = /no quedó igual al original: se sacó la copia y el original quedó donde estaba/

describe('comparar el contenido', () => {
  it('iguales, distinto tamaño, y un solo byte cambiado al principio, en el medio o al final', () => {
    const { a, b, bytes } = caso()
    fs.mkdirSync(path.dirname(b))
    fs.writeFileSync(b, bytes)
    expect(mismoContenido(a, b)).toBe(true)
    for (const pos of [0, 4 * 1024 * 1024, 4 * 1024 * 1024 + 1, bytes.length - 1]) {
      const mal = Buffer.from(bytes); mal[pos] ^= 1
      fs.writeFileSync(b, mal)
      expect(mismoContenido(a, b)).toBe(false)
    }
    fs.writeFileSync(b, bytes.subarray(0, bytes.length - 1))
    expect(mismoContenido(a, b)).toBe(false)
  })
})

describe('mover un archivo a otro disco', () => {
  it('copia, compara y recién ahí saca el original; llega igual y con su fecha', () => {
    const { a, b, bytes } = caso()
    fs.utimesSync(a, new Date('2020-05-05T10:00:00Z'), new Date('2020-05-05T10:00:00Z'))
    otroDisco()
    moverSeguro(a, b)
    expect(fs.existsSync(a)).toBe(false)
    expect(fs.readFileSync(b).equals(bytes)).toBe(true)
    expect(Math.abs(fs.statSync(b).mtimeMs - Date.parse('2020-05-05T10:00:00Z'))).toBeLessThan(2000)
  })
  it('una copia del mismo tamaño pero con un byte cambiado frena: el original queda y la copia se saca', () => {
    for (const en of [0, 5 * 1024 * 1024, -1]) {
      const { a, b, bytes } = caso()
      otroDisco(); copiaRota(en)
      expect(() => moverSeguro(a, b)).toThrow(ROTA)
      expect(fs.readFileSync(a).equals(bytes)).toBe(true)
      expect(fs.existsSync(b)).toBe(false)
      vi.restoreAllMocks()
    }
  })
  it('no pisa lo que ya hay en el destino', () => {
    const { a, b, bytes } = caso()
    fs.mkdirSync(path.dirname(b)); fs.writeFileSync(b, 'otro tema')
    otroDisco()
    expect(() => moverSeguro(a, b)).toThrow(/PAILA no lo pisa/)
    expect(fs.readFileSync(a).equals(bytes)).toBe(true)
    expect(fs.readFileSync(b, 'utf8')).toBe('otro tema')
  })
  it('si el original no se deja sacar, no quedan dos: se saca la copia', () => {
    const { a, b, bytes } = caso()
    otroDisco()
    const rm = fs.rmSync.bind(fs)
    vi.spyOn(fs, 'rmSync').mockImplementation((f, o) => { if (f === a) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); rm(f, o) })
    expect(() => moverSeguro(a, b)).toThrow('EBUSY')
    expect(fs.readFileSync(a).equals(bytes)).toBe(true)
    expect(fs.existsSync(b)).toBe(false)
  })
})

describe('el motor (la Bandeja en otro disco)', () => {
  const paso = (a: string, b: string): Step<null> => ({ kind: 'sacar', op: 'bandeja', rootId: null, fileId: null, src: a, dst: b, data: null })
  const abiertas = () => (db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n
  it('el que llega mal queda en fallados con el motivo, sin tocar el original ni dejar nada anotado; los demás pasan', () => {
    const bueno = caso(), malo = caso()
    otroDisco()
    const copiar = fs.copyFileSync.bind(fs)
    vi.spyOn(fs, 'copyFileSync').mockImplementation((from, to, modo) => {
      copiar(from, to, modo)
      if (from === malo.a) { const fd = fs.openSync(to, 'r+'); try { fs.writeSync(fd, Buffer.from([0]), 0, 1, 77) } finally { fs.closeSync(fd) } }
    })
    malo.bytes[77] = 1; fs.writeFileSync(malo.a, malo.bytes)
    const anotados: string[] = []
    const r = runMoves(db, [paso(bueno.a, bueno.b), paso(malo.a, malo.b)], { rootPath: () => null, annotate: (s) => anotados.push(s.src) })
    expect(r.done.map((s) => s.src)).toEqual([bueno.a])
    expect(r.failed.map((f) => [f.step.src, f.error])).toEqual([[malo.a, expect.stringMatching(ROTA)]])
    expect(anotados).toEqual([bueno.a])
    expect(fs.readFileSync(bueno.b).equals(bueno.bytes)).toBe(true)
    expect(fs.existsSync(bueno.a)).toBe(false)
    expect(fs.readFileSync(malo.a).equals(malo.bytes)).toBe(true)
    expect(fs.existsSync(malo.b)).toBe(false)
    expect(abiertas()).toBe(0)
  })
})

describe('una carpeta entera a otro disco (los respaldos que van a la papelera)', () => {
  const carpeta = () => {
    const dir = path.join(tmp, `carpeta-${++n}`), de = path.join(dir, 'C', 'tags-20261212-101010'), a = path.join(dir, 'F', 'papelera', 'tags-20261212-101010')
    fs.mkdirSync(path.join(de, 'Rock', 'Sumo'), { recursive: true })
    fs.writeFileSync(path.join(de, 'uno.bin'), crypto.randomBytes(5000))
    fs.writeFileSync(path.join(de, 'Rock', 'Sumo', 'dos.bin'), crypto.randomBytes(7000))
    const huella = (d: string) => (fs.readdirSync(d, { recursive: true }) as string[]).sort().map((f) => {
      const p = path.join(d, f)
      return fs.statSync(p).isFile() ? `${f}:${crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')}` : f
    }).join('\n')
    return { de, a, antes: huella(de), huella }
  }
  it('llega entera y recién ahí se saca de donde estaba', () => {
    const c = carpeta()
    otroDisco()
    moverCarpetaSegura(c.de, c.a)
    expect(fs.existsSync(c.de)).toBe(false)
    expect(c.huella(c.a)).toBe(c.antes)
  })
  it('un archivo de la copia con un byte cambiado frena: la carpeta queda donde estaba y la copia se saca', () => {
    const c = carpeta()
    otroDisco()
    const cp = fs.cpSync.bind(fs)
    vi.spyOn(fs, 'cpSync').mockImplementation((from, to, o) => {
      cp(from, to, o)
      const f = path.join(String(to), 'Rock', 'Sumo', 'dos.bin'), mal = fs.readFileSync(f); mal[6999] ^= 1
      fs.writeFileSync(f, mal)
    })
    expect(() => moverCarpetaSegura(c.de, c.a)).toThrow(ROTA)
    expect(c.huella(c.de)).toBe(c.antes)
    expect(fs.existsSync(c.a)).toBe(false)
  })
})

describe('NAPIA: pasar una bajada a otro disco', () => {
  it('llega igual a la carpeta de la lista; si la copia sale mal, la bajada queda en la carpeta de trabajo', () => {
    const uno = caso(), lista = path.join(uno.dir, 'F', 'Lista')
    otroDisco()
    expect(entregar(uno.a, lista)).toBe(path.join(lista, 'tema.flac'))
    expect(fs.existsSync(uno.a)).toBe(false)
    expect(fs.readFileSync(path.join(lista, 'tema.flac')).equals(uno.bytes)).toBe(true)
    const dos = caso(), lista2 = path.join(dos.dir, 'F', 'Lista')
    copiaRota()
    expect(() => entregar(dos.a, lista2)).toThrow(ROTA)
    expect(fs.readFileSync(dos.a).equals(dos.bytes)).toBe(true)
    expect(fs.readdirSync(lista2)).toEqual([])
  })
})

describe('la tapa de una carpeta de la que no se sabe el disco', () => {
  const tapa = (base: string) => {
    const cover = path.join(base, 'Rock', 'Sumo', 'cover.jpg')
    fs.mkdirSync(path.dirname(cover), { recursive: true })
    fs.writeFileSync(cover, 'tapa')
    return cover
  }
  it('no se borra: va a la papelera más cercana (la carpeta que ya tiene su _PAILA), y dos de la misma tanda no se pisan', () => {
    const base = path.join(tmp, 'sin-disco')
    fs.mkdirSync(path.join(base, '_PAILA'), { recursive: true })
    const cover = tapa(base), quitar = tapaAPapelera(db, 'tapas-cambiadas')(999_999, path.join(base, 'Rock', 'Sumo', 'tema.mp3'))
    const uno = quitar(cover)
    expect(fs.existsSync(cover)).toBe(false)
    expect(path.relative(base, uno).split(path.sep)).toEqual(['_PAILA', 'papelera', expect.stringContaining('_tapas-cambiadas_'), 'Rock', 'Sumo', 'cover.jpg'])
    expect(fs.readFileSync(uno, 'utf8')).toBe('tapa')
    tapa(base)
    expect(path.basename(quitar(cover))).toBe('cover (2).jpg')
  })
  it('y si no hay ninguna papelera a la vista, no la toca y lo dice', () => {
    const cover = tapa(path.join(tmp, 'sin-papelera'))
    expect(() => tapaAPapelera(db)(999_999, '')(cover)).toThrow(/no tiene papelera donde dejarla: no la tocó/)
    expect(fs.readFileSync(cover, 'utf8')).toBe('tapa')
  })
})
