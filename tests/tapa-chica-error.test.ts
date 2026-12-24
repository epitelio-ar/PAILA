// Un error pasajero no es «este tema no tiene tapa» (E211): cualquier falla de ffmpeg dejaba el aviso `.sin` y la tapa no se volvía a
// probar hasta que el archivo cambiara. Ahora `.sin` va solo si ffmpeg abrió el archivo y no trae imagen; si falló, se prueba más adelante.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { coverThumb } from '../apps/paila/electron/media'
import { REINTENTO_MS, thumb, thumbYa } from '../apps/paila/ui/src/thumbs'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, tapas: string
const pista = (n: string) => { const p = path.join(dir, n), st = fs.statSync(p); return { path: p, ext: 'mp3', codec: 'mp3', size: st.size, mtime: st.mtimeMs } }
const avisos = () => fs.readdirSync(tapas).filter((n) => n.endsWith('.sin'))
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tapa-chica-')); tapas = path.join(dir, 'tapas')
  const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
  ff('-f', 'lavfi', '-i', 'color=c=red:s=300x300', '-frames:v', '1', path.join(dir, 't.jpg'))
  ff('-f', 'lavfi', '-i', 'sine=duration=1', path.join(dir, 'pelado.mp3'))
  ff('-i', path.join(dir, 'pelado.mp3'), '-i', path.join(dir, 't.jpg'), '-map', '0:a', '-map', '1:v', '-c', 'copy', '-disposition:v', 'attached_pic', path.join(dir, 'trae.mp3'))
}, 60_000)
afterEach(() => { fs.rmSync(tapas, { recursive: true, force: true }); vi.useRealTimers(); vi.unstubAllGlobals() })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('la tapa chica de un tema', () => {
  it('si no trae imagen, se anota y no se vuelve a mirar', async () => {
    expect(await coverThumb(ffmpeg, tapas, 1, pista('pelado.mp3'))).toBeNull()
    expect(avisos()).toHaveLength(1)
    expect(await coverThumb('no-existe.exe', tapas, 1, pista('pelado.mp3'))).toBeNull() // ni se llama a ffmpeg
  })
  it('si ffmpeg no arranca o el archivo no se puede leer, no se anota nada; después sale', async () => {
    const con = pista('trae.mp3')
    expect(await coverThumb(path.join(dir, 'no-existe.exe'), tapas, 2, con)).toBeUndefined()
    expect(await coverThumb(ffmpeg, tapas, 2, { ...con, path: path.join(dir, 'disco-dormido.mp3') })).toBeUndefined()
    expect(avisos()).toEqual([])
    vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(Date.now() + REINTENTO_MS)
    expect(await coverThumb(ffmpeg, tapas, 2, con)).toMatch(/^data:image\/jpeg/)
  })
  it('la que falla siempre se prueba cada vez más espaciada y a la cuarta se deja; si el archivo cambia, se prueba de nuevo', async () => {
    const basura = path.join(dir, 'basura.mp3')
    fs.writeFileSync(basura, Buffer.alloc(5000, 7))
    // cuántas veces se llamó a ffmpeg: la salida temporal pasa por `rm` en cada intento que falla
    const rm = vi.spyOn(fs.promises, 'rm'), intentos = () => rm.mock.calls.filter(([f]) => String(f).includes('.tmp')).length
    vi.useFakeTimers({ toFake: ['Date'] })
    const hechos: number[] = []
    for (let min = 0; min <= 24 * 60; min += 5) { const n = intentos(); expect(await coverThumb(ffmpeg, tapas, 5, pista('basura.mp3'))).toBeUndefined(); if (intentos() > n) hechos.push(min); vi.setSystemTime(Date.now() + REINTENTO_MS) }
    expect(hechos).toEqual([0, 5, 25, 105])
    expect(avisos()).toEqual([])
    fs.writeFileSync(basura, Buffer.alloc(6000, 7))
    const n = intentos()
    await coverThumb(ffmpeg, tapas, 5, pista('basura.mp3'))
    expect(intentos()).toBe(n + 1)
    rm.mockRestore()
  }, 60_000)
  it('un aviso de antes (vacío, no se sabe si era cierto) se mira de nuevo una vez y queda corregido', async () => {
    const [con, sin] = [pista('trae.mp3'), pista('pelado.mp3')], aviso = (id: number, f: typeof con) => path.join(tapas, `${id}-${f.size}-${Math.round(f.mtime)}.jpg.sin`)
    fs.mkdirSync(tapas); fs.writeFileSync(aviso(3, con), ''); fs.writeFileSync(aviso(4, sin), '')
    expect(await coverThumb(ffmpeg, tapas, 3, con)).toMatch(/^data:image\/jpeg/)
    expect(await coverThumb(ffmpeg, tapas, 4, sin)).toBeNull()
    expect(avisos()).toEqual([path.basename(aviso(4, sin))])
    expect(fs.readFileSync(aviso(4, sin), 'utf8')).not.toBe('')
  })
})

describe('la pantalla', () => {
  it('no insiste en cada dibujo con la que falló, y la pide de nuevo pasado un rato; la que no trae tapa, nunca más', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.stubGlobal('Image', class { onload = () => {}; naturalWidth = 1; set src(_: string) { this.onload() } })
    const pedir = vi.fn(async (id: number): Promise<string | null | undefined> => (id === 10 ? undefined : null))
    vi.stubGlobal('window', { paila: { coverThumb: pedir } })
    expect([await thumb(10), await thumb(11), await thumb(10), thumbYa(10)]).toEqual([null, null, null, null])
    expect(pedir).toHaveBeenCalledTimes(2)
    vi.setSystemTime(Date.now() + REINTENTO_MS)
    pedir.mockResolvedValue('data:image/jpeg;base64,x')
    expect(thumbYa(10)).toBeUndefined()
    expect([await thumb(10), await thumb(11)]).toEqual(['data:image/jpeg;base64,x', null])
    expect(pedir).toHaveBeenCalledTimes(3)
  })
})
