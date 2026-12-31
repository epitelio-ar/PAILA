// Un tema sin tapa adentro (WAV, AIFF) se muestra con la imagen de su carpeta, solo si la carpeta es de su disco (core/tapa-de-carpeta.ts,
// electron/media.ts `miniatura`). Temas y tapas inventados con ffmpeg.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { openDb } from '@paila/core/db'
import { tapaDeSuCarpeta } from '@paila/core/tapa-de-carpeta'
import { miniatura } from '../apps/paila/electron/media'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
let dir: string, db: ReturnType<typeof openDb>, n = 0
const en = (rel: string) => path.join(dir, ...rel.split('/'))
/** Un tema en la base y en el disco (copia del inventado de su formato). */
const tema = (rel: string, album: string | null, artist = 'Dos Lunas') => {
  const id = ++n, ext = path.extname(rel).slice(1)
  fs.mkdirSync(path.dirname(en(rel)), { recursive: true }); fs.copyFileSync(path.join(dir, `t.${ext}`), en(rel))
  db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, album) VALUES (?, 1, ?, 1, 1, 'musica', ?, ?, ?)").run(id, rel, ext, artist, album)
  return id
}
const tapa = (rel: string) => { fs.mkdirSync(path.dirname(en(rel)), { recursive: true }); fs.copyFileSync(path.join(dir, `tapa${path.extname(rel).toLowerCase()}`), en(rel)) }
const pedir = (id: number, rel: string, soloAdentro = false) => { const f = en(rel), st = fs.statSync(f); return miniatura(ffmpeg, path.join(dir, 'tapas'), db, id, { path: f, ext: path.extname(f).slice(1), codec: null, size: st.size, mtime: st.mtimeMs }, soloAdentro) }
const falla = (code: string) => Object.assign(new Error(code), { code })
afterEach(() => { vi.restoreAllMocks() })

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tapa-'))
  for (const ext of ['wav', 'aiff', 'flac']) ff('-f', 'lavfi', '-i', 'sine=duration=1', path.join(dir, `t.${ext}`))
  for (const ext of ['jpg', 'png']) ff('-f', 'lavfi', '-i', 'testsrc=size=500x400:rate=1:duration=1', '-frames:v', '1', path.join(dir, `tapa.${ext}`))
  db = openDb(':memory:')
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ''); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la tapa de la carpeta, para un tema que no trae una adentro', () => {
  it.each([['wav', 'cover.jpg'], ['aiff', 'Folder.JPG'], ['flac', 'cover.png']])('%s con %s en la carpeta de su disco: se ve', async (ext, imagen) => {
    const rel = `Dos Lunas/Nubes ${ext}/01.${ext}`, id = tema(rel, `Nubes ${ext}`)
    tema(`Dos Lunas/Nubes ${ext}/02.${ext}`, `Nubes ${ext}`)
    expect(await pedir(id, rel)).toBeNull() // todavía no hay imagen: sin tapa
    tapa(`Dos Lunas/Nubes ${ext}/${imagen}`)
    expect(await pedir(id, rel)).toMatch(/^data:image\/jpeg;base64,/) // aparece sin que el tema cambie
  })
  it('solo si la carpeta es del disco: ni la raíz, ni un cajón, ni una con temas de muchos discos', async () => {
    const casos = [tema('suelto.wav', 'Uno'), tema('Descargas/a.wav', 'Uno'), tema('Mezcla/a.wav', 'Uno'), tema('Sin datos/a.wav', null, 'Uno')]
    tema('Mezcla/b.wav', 'Otro'); tema('Sin datos/b.wav', null, 'Otro')
    for (const r of ['cover.jpg', 'Descargas/cover.jpg', 'Mezcla/cover.jpg', 'Sin datos/cover.jpg']) tapa(r)
    expect(await Promise.all(casos.map((id, i) => tapaDeSuCarpeta(db, id, en(['suelto.wav', 'Descargas/a.wav', 'Mezcla/a.wav', 'Sin datos/a.wav'][i]))))).toEqual([null, null, null, null])
  })
  it('sin álbum pero todos del mismo artista, y en un disco doble con la imagen arriba de los CD', async () => {
    const solo = tema('Kilómetro/Demo/01.wav', null, 'Kilómetro'); tema('Kilómetro/Demo/02.wav', null, 'Kilómetro')
    const cd = tema('Doble/CD1/01.wav', 'Doble'); tema('Doble/CD2/01.wav', 'Doble (CD 2)')
    tapa('Kilómetro/Demo/front.jpg'); tapa('Doble/cover.jpg')
    expect([await tapaDeSuCarpeta(db, solo, en('Kilómetro/Demo/01.wav')), await tapaDeSuCarpeta(db, cd, en('Doble/CD1/01.wav'))]).toEqual([en('Kilómetro/Demo/front.jpg'), en('Doble/cover.jpg')])
  })
})

// El proceso principal no espera al disco (puede ser uno de afuera, dormido), no lo lee de nuevo por cada tema y, si no pudo, no afirma nada.
describe('sin trabar y sin releer', () => {
  const disco = (nombre: string) => [1, 2].map((k) => { const rel = `Banda/${nombre}/0${k}.wav`; return { rel, id: tema(rel, nombre, 'Banda') } })
  const leer = (t: { id: number; rel: string }) => tapaDeSuCarpeta(db, t.id, en(t.rel))

  it('no lee carpetas de una (readdirSync, statSync de la carpeta)', async () => {
    const [a] = disco('Quieto'), sync = vi.spyOn(fs, 'readdirSync')
    await pedir(a.id, a.rel)
    expect(sync).not.toHaveBeenCalled()
  })
  it('dos temas de la carpeta: una sola lectura; y se nota cuando aparece o cambia el cover', async () => {
    const [a, b] = disco('Una vez'), lee = vi.spyOn(fs.promises, 'readdir')
    expect(await Promise.all([leer(a), leer(b)])).toEqual([null, null])
    expect(await leer(a)).toBeNull()
    expect(lee).toHaveBeenCalledTimes(1)
    await new Promise((r) => setTimeout(r, 20))
    tapa('Banda/Una vez/cover.jpg')
    expect(await leer(b)).toBe(en('Banda/Una vez/cover.jpg'))
    const antes = await pedir(a.id, a.rel)
    ff('-f', 'lavfi', '-i', 'color=red:size=300x300', '-frames:v', '1', en('Banda/Una vez/cover.jpg'))
    expect(await pedir(a.id, a.rel)).not.toBe(antes)
  })
  it('en un disco que no anota el cambio en la carpeta (FAT), lo guardado vence', async () => {
    const [a] = disco('Vence'), dirAbs = en('Banda/Vence'), vieja = new Date(2000, 0, 1)
    fs.utimesSync(dirAbs, vieja, vieja)
    expect(await leer(a)).toBeNull()
    tapa('Banda/Vence/cover.jpg'); fs.utimesSync(dirAbs, vieja, vieja)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000)
    expect(await leer(a)).toBe(en('Banda/Vence/cover.jpg'))
  })
  it('si cambian los temas de la carpeta, se vuelve a decidir', async () => {
    const [a] = disco('Mudanza'); tapa('Banda/Mudanza/cover.jpg')
    expect(await leer(a)).not.toBeNull()
    for (const k of [3, 4, 5]) tema(`Banda/Mudanza/0${k}.wav`, 'Otro disco', 'Banda')
    expect(await leer(a)).toBeNull()
  })
  it('si no se pudo leer la carpeta o la imagen: undefined (no se sabe todavía), y después anda', async () => {
    const [a] = disco('Dormido'); tapa('Banda/Dormido/cover.jpg')
    vi.spyOn(fs.promises, 'readdir').mockRejectedValueOnce(falla('EBUSY'))
    expect(await pedir(a.id, a.rel)).toBeUndefined()
    const lee = fs.promises.readFile.bind(fs.promises)
    const roto = vi.spyOn(fs.promises, 'readFile').mockImplementation(((p: string, o?: never) => (String(p).endsWith('cover.jpg') ? Promise.reject(falla('EIO')) : lee(p, o))) as never)
    expect(await pedir(a.id, a.rel)).toBeUndefined()
    roto.mockRestore()
    expect(await pedir(a.id, a.rel)).toMatch(/^data:image/)
  })
  it('una imagen que no es una imagen: sin tapa (null)', async () => {
    const [a] = disco('Rota'); fs.writeFileSync(en('Banda/Rota/cover.jpg'), 'esto no es una imagen')
    expect(await pedir(a.id, a.rel)).toBeNull()
  })
  it('pedida solo la de adentro (para decir «sin tapa»), la de la carpeta no cuenta', async () => {
    const [a] = disco('Adentro'); tapa('Banda/Adentro/cover.jpg')
    expect(await pedir(a.id, a.rel)).toMatch(/^data:image/)
    expect(await pedir(a.id, a.rel, true)).toBeNull()
  })
})
