// Un archivo que no se pudo mover no deja carpetas nuevas vacías (core/ops/run.ts, core/carpetas-creadas.ts; C10 de la revisión de E208): ni si la carpeta de música
// desapareció justo entre un archivo y el siguiente (PAILA la volvía a crear, vacía, donde estaba), ni si otro programa lo tiene tomado. Y saca
// solo lo que creó ese mover: un enlace a un disco desenchufado parecía «una carpeta que falta», y se iba.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { OpJournal } from '@paila/core/journal'
import { runMovesAsync } from '@paila/core/ops/run'
import { ponerIdioma } from '@paila/shared/idioma'
import type { Step } from '@paila/core/ops/types'

let dir: string, M: string, db: Db
const step = (n: string): Step<null> => ({ kind: 'mover', op: 'organizar', rootId: 1, fileId: null, src: `Suelto/${n}.mp3`, dst: `Biblioteca/Artista/${n}/${n}.mp3`, data: null })
const correr = (ns: string[]) => runMovesAsync(db, ns.map(step), { rootPath: () => M, annotate: () => {} })
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-sin-restos-')); M = path.join(dir, 'M')
  fs.mkdirSync(path.join(M, 'Suelto'), { recursive: true }); for (const n of ['a', 'b']) fs.writeFileSync(path.join(M, 'Suelto', `${n}.mp3`), n)
  db = openDb(path.join(dir, 'paila.db'))
})
afterEach(() => { ponerIdioma('es'); vi.restoreAllMocks(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('lo que no se pudo mover no deja carpetas vacías', () => {
  it('la carpeta de música se fue recién: no la vuelve a crear, y lo dice', async () => {
    const real = OpJournal.prototype.begin
    vi.spyOn(OpJournal.prototype, 'begin').mockImplementationOnce(function (this: OpJournal, ...a) { const id = real.apply(this, a); fs.renameSync(M, `${M}-otro`); return id })
    const r = await correr(['a', 'b'])
    expect(r.done).toEqual([])
    expect(r.failed.map((f) => f.error)[0]).toBe('El disco no está conectado')
    expect(fs.existsSync(M)).toBe(false)
    expect(fs.readdirSync(path.join(`${M}-otro`, 'Suelto')).sort()).toEqual(['a.mp3', 'b.mp3'])
  })
  it('otro programa lo tiene tomado: la carpeta que se había creado para él se va; la que ya tiene algo, no', async () => {
    const real = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (String(a).endsWith('b.mp3')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); real(a, b) })
    const r = await correr(['a', 'b'])
    expect([r.done.length, r.failed.length]).toEqual([1, 1])
    expect(fs.readdirSync(path.join(M, 'Biblioteca', 'Artista'))).toEqual(['a'])
    expect(fs.existsSync(path.join(M, 'Suelto', 'b.mp3'))).toBe(true)
  })
})

describe('y no saca nada que no haya creado ese mismo mover', () => {
  const tomado = () => vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }) })
  const esEnlace = () => fs.lstatSync(path.join(M, 'Biblioteca'), { throwIfNoEntry: false })?.isSymbolicLink()
  /** `Biblioteca` es un enlace de carpeta (junction) a otro disco. */
  const enlazar = () => { const otro = path.join(dir, 'otro-disco'); fs.mkdirSync(otro); fs.symlinkSync(otro, path.join(M, 'Biblioteca'), 'junction'); return otro }

  it('un enlace a un disco desenchufado sigue ahí, y al volver el disco sirve', async () => {
    const otro = enlazar(); fs.rmdirSync(otro)
    const r = await correr(['a'])
    expect([r.done.length, r.failed.map((f) => f.error)]).toEqual([0, ['El disco no está conectado']]) // en palabras, no «ENOENT… mkdir…»
    ponerIdioma('en')
    expect((await correr(['a'])).failed.map((f) => f.error)).toEqual(["The disk isn't connected"])
    ponerIdioma('es')
    expect(esEnlace()).toBe(true)
    expect(fs.existsSync(path.join(M, 'Suelto', 'a.mp3'))).toBe(true)
    fs.mkdirSync(otro)
    expect((await correr(['a'])).done.length).toBe(1)
    expect(fs.existsSync(path.join(otro, 'Artista', 'a', 'a.mp3'))).toBe(true)
  })
  it('lo mismo si además el archivo está tomado; y con el enlace sano, saca solo lo que creó adentro', async () => {
    const otro = enlazar(); fs.rmdirSync(otro); tomado()
    expect((await correr(['a'])).failed.length).toBe(1)
    expect(esEnlace()).toBe(true)
    fs.mkdirSync(otro)
    expect((await correr(['a'])).failed.length).toBe(1)
    expect(esEnlace()).toBe(true)
    expect(fs.readdirSync(otro)).toEqual([])
  })
  it('una carpeta que otro creó justo en el medio queda, aunque esté vacía', async () => {
    tomado()
    const real = fs.mkdirSync, justo = path.join(M, 'Biblioteca')
    vi.spyOn(fs, 'mkdirSync').mockImplementation(((d: string, o?: fs.MakeDirectoryOptions) => { if (!fs.existsSync(justo)) real(justo); return real(d, o) }) as typeof fs.mkdirSync)
    expect((await correr(['a'])).failed.length).toBe(1)
    expect(fs.readdirSync(M).sort()).toEqual(['Biblioteca', 'Suelto'])
    expect(fs.readdirSync(justo)).toEqual([])
  })
})
