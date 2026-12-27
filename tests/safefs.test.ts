// Tests de operaciones seguras sobre archivos (core/safefs.ts): mover sin pisar y mandar tandas a la papelera.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { existsExact, mismaEntrada, moveNoClobber, trashBatch } from '@paila/core/safefs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-safefs-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('mover sin pisar', () => {
  it('no pisa un archivo que ya está en el destino (en Windows renameSync lo haría en silencio)', () => {
    const a = path.join(dir, 'tema.mp3'), b = path.join(dir, 'papelera', '1', 'tema.mp3')
    fs.writeFileSync(a, 'nuevo'); fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, 'el que ya estaba en la papelera')
    expect(() => moveNoClobber(a, b)).toThrow(/no lo pisa/)
    expect(fs.readFileSync(a, 'utf8')).toBe('nuevo')
    expect(fs.readFileSync(b, 'utf8')).toBe('el que ya estaba en la papelera')
  })
  it('mueve creando las carpetas que falten, y deja cambiar solo las mayúsculas', () => {
    const a = path.join(dir, 'x.mp3'), b = path.join(dir, 'una/carpeta/nueva/x.mp3')
    fs.writeFileSync(a, 'x')
    moveNoClobber(a, b)
    expect(fs.existsSync(b) && !fs.existsSync(a)).toBe(true)
    const c = path.join(dir, 'una/carpeta/nueva/X.mp3')
    moveNoClobber(b, c)
    expect(fs.readdirSync(path.dirname(c))).toEqual(['X.mp3'])
  })
  it('en un disco que distingue mayúsculas, «Tema» y «tema» son dos archivos: no pisa el otro', () => {
    const a = path.join(dir, 'Tema A.mp3'), b = path.join(dir, 'tema a.mp3')
    fs.writeFileSync(a, 'el que se mueve')
    // como contesta un disco así (en Windows y en una Mac común los dos nombres dan el mismo archivo)
    const existe = vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    const mirar = vi.spyOn(fs, 'lstatSync').mockImplementation(((p: string) => ({ dev: 1n, ino: p === a ? 7n : 8n })) as unknown as typeof fs.lstatSync)
    try {
      expect(mismaEntrada(a, b)).toBe(false)
      expect(() => moveNoClobber(a, b)).toThrow(/no lo pisa/)
    } finally { existe.mockRestore(); mirar.mockRestore() }
  })
  it.each([['no da número', 0n], ['da el mismo a dos archivos', 5n]])('en un disco (de red) que %s lo dice la lista de la carpeta: con un nombre se mueve, con dos no pisa', (_n, ino) => {
    const casos: [string, string][] = [['Tema B.mp3', 'tema b.mp3'], ['Canción B.mp3'.normalize('NFC'), 'Canción B.mp3'.normalize('NFD')]]
    const existe = vi.spyOn(fs, 'existsSync').mockReturnValue(true), mover = vi.spyOn(fs, 'renameSync').mockImplementation(() => {})
    const mirar = vi.spyOn(fs, 'lstatSync').mockImplementation((() => ({ dev: 1n, ino })) as unknown as typeof fs.lstatSync)
    const lista = vi.spyOn(fs, 'readdirSync')
    try {
      for (const [x, y] of casos) {
        const a = path.join(dir, x), b = path.join(dir, y)
        lista.mockReturnValue([x, y, 'otro.mp3'] as never); expect(() => moveNoClobber(a, b)).toThrow(/no lo pisa/); expect(mover).not.toHaveBeenCalled()
        lista.mockReturnValue([x, 'otro.mp3'] as never); moveNoClobber(a, b); expect(mover).toHaveBeenCalledTimes(1); mover.mockClear()
      }
      // no se puede saber (sin permiso para mirar): son dos
      mirar.mockImplementation(() => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }) })
      expect(mismaEntrada(path.join(dir, 'Tema B.mp3'), path.join(dir, 'tema b.mp3'))).toBe(false)
    } finally { for (const m of [existe, mover, mirar, lista]) m.mockRestore() }
  })
  it('«está con ese nombre» distingue mayúsculas; en Mac los acentos separados son el mismo nombre y en Windows otro', () => {
    const lista = vi.spyOn(fs, 'readdirSync').mockReturnValue(['Canción.mp3'.normalize('NFD')] as never), real = process.platform
    try {
      for (const so of ['darwin', 'win32']) {
        Object.defineProperty(process, 'platform', { value: so })
        expect(existsExact(path.join(dir, 'Canción.mp3'.normalize('NFC')))).toBe(so === 'darwin')
        expect(existsExact(path.join(dir, 'Canción.mp3'.normalize('NFD')))).toBe(true)
        expect(existsExact(path.join(dir, 'CANCIÓN.mp3'.normalize('NFD')))).toBe(false)
      }
    } finally { Object.defineProperty(process, 'platform', { value: real }); lista.mockRestore() }
  })
  it('un nombre con los acentos separados (como los guarda un disco de Mac) se puede cambiar por el mismo con los acentos juntos y otras mayúsculas', () => {
    const sub = path.join(dir, 'acentos'); fs.mkdirSync(sub)
    const a = path.join(sub, 'Canción.mp3'.normalize('NFD')), b = path.join(sub, 'CANCIÓN.mp3'.normalize('NFC'))
    fs.writeFileSync(a, 'x')
    moveNoClobber(a, b)
    expect(fs.readdirSync(sub).map((n) => n.normalize('NFC'))).toEqual(['CANCIÓN.mp3'])
  })
  it('cada tanda de la papelera tiene un nombre único aunque se repita el número', () => {
    const names = new Set(Array.from({ length: 50 }, () => trashBatch('tanda-1')))
    expect(names.size).toBe(50)
    expect([...names][0]).toMatch(/^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_tanda-1_[a-z0-9_-]{4}$/)
  })
})
