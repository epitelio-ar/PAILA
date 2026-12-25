// Cuando algo falla y su archivo a medio hacer no se deja borrar (otro programa lo tiene tomado), el motivo que llega a la persona es el de la
// falla, no «EBUSY» de un archivo que ni conoce (core/safefs.ts, `sacarTemporal`). Pasaba al recortar silencios y en otros catorce lugares.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { applyTrim } from '@paila/core/trim'
import { writeFolderCover } from '@paila/core/foldercover'
import { moverSeguro } from '@paila/core/safefs'
import { spectrogram } from '../apps/paila/electron/media'

let dir: string
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-temporales-')) })
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })
/** Lo que se llame así está tomado: Windows no lo deja borrar. */
function tomar(que: RegExp) {
  const real = fs.rmSync
  vi.spyOn(fs, 'rmSync').mockImplementation((p, o) => { if (que.test(String(p))) throw Object.assign(new Error('EBUSY: resource busy or locked, rm'), { code: 'EBUSY', syscall: 'rm' }); return real(p, o) })
}

it('recortar silencios: dice por qué no se pudo', async () => {
  const src = path.join(dir, 'a.mp3'); fs.writeFileSync(src, 'x')
  const st = fs.statSync(src)
  const db = { prepare: () => ({ get: () => ({ rel: 'a.mp3', ext: 'mp3', size: st.size, mtime: st.mtimeMs, kind: 'musica' }) }) }
  tomar(/recorte-1/)
  const v = JSON.stringify({ from: 0, to: 5, cutStart: false, cutEnd: true, duration: 9, size: st.size, mtime: st.mtimeMs })
  await expect(applyTrim(db as never, null as never, () => src, path.join(dir, 'no-hay-ffmpeg.exe'), path.join(dir, 'trabajo'), 1, v, 'x')).rejects.toThrow(/No se encontraron pedazos del MP3/)
})

it('mover a otro disco: si el original no se deja sacar, eso es lo que se dice', () => {
  const a = path.join(dir, 'a.mp3'), b = path.join(dir, 'otro', 'a.mp3')
  fs.writeFileSync(a, 'x')
  vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' }) })
  vi.spyOn(fs, 'rmSync').mockImplementation((p) => { throw new Error(p === a ? 'el original está tomado' : 'la copia está tomada') })
  expect(() => moverSeguro(a, b)).toThrow('el original está tomado')
})

it('la tapa de una carpeta: si la nueva no entra, la de antes vuelve a su lugar aunque el temporal quede tomado', async () => {
  const cover = path.join(dir, 'cover.jpg'), papelera = path.join(dir, 'papelera.jpg'), real = fs.renameSync
  fs.writeFileSync(cover, 'la de antes')
  tomar(/\.cover\.jpg\.paila-/)
  vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (String(a).includes('.paila-')) throw Object.assign(new Error('sin lugar en el disco'), { code: 'ENOSPC' }); real(a, b) })
  const store = { refValue: () => '{}', bytesOf: () => Buffer.from('la nueva') }
  await expect(writeFolderCover(path.join(dir, 'a.mp3'), JSON.stringify({ data: '' }), store as never, (f) => { fs.renameSync(f, papelera); return papelera })).rejects.toThrow('sin lugar en el disco')
  expect(fs.readFileSync(cover, 'utf8')).toBe('la de antes')
})

it('el espectrograma: si no se pudo hacer y lo a medio hacer queda tomado, dice por qué no se pudo', async () => {
  fs.writeFileSync(path.join(dir, 'a.mp3'), 'x')
  vi.spyOn(fs.promises, 'rm').mockRejectedValue(Object.assign(new Error('EBUSY: resource busy or locked, rm'), { code: 'EBUSY' }))
  await expect(spectrogram(path.join(dir, 'no-hay-ffmpeg.exe'), path.join(dir, 'cache'), 1, { path: path.join(dir, 'a.mp3'), size: 1, mtime: 1 } as never, true, 10)).rejects.toThrow(/no-hay-ffmpeg|ENOENT/)
  expect(fs.promises.rm).toHaveBeenCalled()
})

it('nadie borra un temporal al fallar sin pasar por sacarTemporal', () => {
  const archivos = ['packages/core', 'apps/paila/electron', 'apps/napia/electron'].flatMap((d) => (fs.readdirSync(d, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => path.join(d, f)))
  const malos = archivos.flatMap((f) => (fs.readFileSync(f, 'utf8').match(/finally \{[^{}]*?(?:rmSync|unlinkSync)\(|(?:rmSync|unlinkSync)\([^\n{}]*(?:\{[^{}]*\})?\);?\s+throw /g) ?? []).map((m) => `${f}: ${m.slice(0, 80)}`))
  expect(malos).toEqual([])
})
