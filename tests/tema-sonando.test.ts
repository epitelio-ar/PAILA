// «También se clava si está sonando ese tema» (el autor, 23/12): el reproductor dejaba el archivo abierto mientras sonaba, y en Windows
// a un archivo abierto no se le pueden cambiar los tags: PAILA esperaba trabada casi 2 s y el cambio fallaba. Ahora lo que suena se lee
// de a tramos y se suelta (electron/media.ts), y esperar a que otro programa suelte un archivo no traba (core/reemplazar.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { reemplazarEsperando, versionArchivo } from '@paila/core/reemplazar'
import { dePaso } from '@paila/core/de-paso'
import { cargarAudio, recargarAudios } from '../apps/paila/ui/src/audioCambio'
import { audioResponse, audioUrl } from '../apps/paila/electron/media'

let dir: string, donde: string
const MB = 1024 * 1024
const bytes = (n: number) => Buffer.from(Array.from({ length: 4 * MB }, (_, i) => (i * 7 + n) % 251))
const lib = {
  trackPath: () => donde,
  trackFile: () => { const st = fs.statSync(donde, { throwIfNoEntry: false }); return { path: donde, ext: 'mp3', codec: 'mp3', size: st?.size ?? 0, mtime: st?.mtimeMs ?? 0 } },
}
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-sonando-')); donde = path.join(dir, 'tema.mp3'); fs.writeFileSync(donde, bytes(1)) })
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
const pedir = (url: string, avisos: number[] = [], range?: string) => audioResponse(new Request(url, range ? { headers: { range } } : {}), lib, null, dir, new Map(), (id) => avisos.push(id))
const resto = async (r: ReadableStreamDefaultReader<Uint8Array>) => { const xs: Uint8Array[] = []; for (;;) { const x = await r.read(); if (x.done) return Buffer.concat(xs); xs.push(x.value) } }

describe('el tema que está sonando', () => {
  it('manda el archivo entero, o el pedazo pedido, igual que siempre', async () => {
    const r = await pedir(audioUrl(lib, 8))
    expect([r.status, r.headers.get('Content-Length')]).toEqual([200, String(4 * MB)])
    expect(Buffer.from(await r.arrayBuffer()).equals(bytes(1))).toBe(true)
    const p = await pedir(audioUrl(lib, 8), [], 'bytes=700000-1900000')
    expect([p.status, p.headers.get('Content-Range')]).toEqual([206, `bytes 700000-1900000/${4 * MB}`])
    expect(Buffer.from(await p.arrayBuffer()).equals(bytes(1).subarray(700000, 1900001))).toBe(true)
  })

  it('se le pueden cambiar los tags mientras suena; no mezcla lo viejo con lo nuevo y avisa para volver a cargarlo', async () => {
    const avisos: number[] = [], url = audioUrl(lib, 8)
    const lector = (await pedir(url, avisos)).body!.getReader()
    await lector.read()
    await new Promise((r) => setTimeout(r, 100)) // el tramo que se adelanta ya se leyó: nadie tiene el archivo
    const nuevo = path.join(dir, 'nuevo'); fs.writeFileSync(nuevo, Buffer.concat([Buffer.from('tag nuevo'), bytes(1)]))
    fs.renameSync(nuevo, donde) // con el archivo abierto, Windows contesta EPERM
    await expect(resto(lector)).rejects.toThrow()
    expect(avisos).toEqual([8])
    // adelantar con la dirección de antes tampoco mezcla; la nueva anda
    expect((await pedir(url, avisos, 'bytes=100-200')).status).toBe(409)
    expect(audioUrl(lib, 8)).not.toBe(url)
    expect((await pedir(audioUrl(lib, 8))).status).toBe(200)
  })

  it('si cambia de nombre o de carpeta, sigue sonando sin cortarse', async () => {
    const avisos: number[] = [], lector = (await pedir(audioUrl(lib, 8), avisos)).body!.getReader()
    const primero = (await lector.read()).value!
    const otro = path.join(dir, 'otro nombre.mp3')
    fs.renameSync(donde, otro)
    setTimeout(() => { donde = otro }, 150) // la base se entera un instante después que el disco
    expect(Buffer.concat([primero, await resto(lector)]).equals(bytes(1))).toBe(true)
    expect(avisos).toEqual([])
  })
})

describe('un tema que ya no está, y los pedidos sin versión', () => {
  it('lo borran o mueven desde afuera mientras suena: se corta, y se avisa para que el reproductor no quede mudo pidiendo sin fin', async () => {
    const avisos: number[] = [], url = audioUrl(lib, 8), lector = (await pedir(url, avisos)).body!.getReader()
    await lector.read()
    await new Promise((r) => setTimeout(r, 100))
    fs.rmSync(donde)
    await expect(resto(lector)).rejects.toThrow()
    expect(avisos).toEqual([8])
    expect((await pedir(url, avisos, 'bytes=2000000-')).status).toBe(404)
    expect(avisos).toEqual([8, 8])
    // la dirección que se pide después no lleva versión: da un error común y ya no avisa (si no, sería un ida y vuelta sin fin)
    expect(audioUrl(lib, 8)).toBe('paila://audio/8')
    expect([(await pedir(audioUrl(lib, 8), avisos)).status, avisos.length]).toEqual([404, 2])
  })
  it('otro programa lo saca y lo vuelve a poner al guardarlo: se lo espera', async () => {
    const url = audioUrl(lib, 8), st = fs.statSync(donde), aparte = path.join(dir, 'aparte')
    fs.renameSync(donde, aparte)
    setTimeout(() => { fs.renameSync(aparte, donde); fs.utimesSync(donde, st.atime, st.mtime) }, 300)
    expect((await pedir(url)).status).toBe(200)
  })
  it('sin versión no se contesta: ningún reproductor puede mezclar el archivo de antes con el nuevo', async () => {
    const avisos: number[] = []
    expect([(await pedir('paila://audio/8', avisos, 'bytes=2000000-')).status, avisos]).toEqual([409, [8]])
  })
  it('lo de afuera (la Bandeja, la copia para comparar) lleva versión igual', async () => {
    const afuera = new Map([[-1, path.join(dir, 'otro.mp3')]])
    fs.writeFileSync(afuera.get(-1)!, 'uno')
    const url = audioUrl(lib, -1, afuera), avisos: number[] = [], va = () => audioResponse(new Request(url), lib, null, dir, afuera, (id) => avisos.push(id))
    const r = await va()
    expect([r.status, await r.text()]).toEqual([200, 'uno'])
    fs.writeFileSync(afuera.get(-1)!, 'otra cosa')
    expect([(await va()).status, avisos]).toEqual([409, [-1]])
  })
  it('un archivo de 0 bytes da un error limpio, no un audio cortado', async () => {
    fs.writeFileSync(donde, '')
    expect((await pedir(audioUrl(lib, 8))).status).toBe(422)
  })
  it('renombrado en el disco y todavía no en la base (nombre y tags juntos): lo encuentra', async () => {
    const avisos: number[] = [], lector = (await pedir(audioUrl(lib, 8), avisos)).body!.getReader(), primero = (await lector.read()).value!
    const nuevo = path.join(dir, 'nuevo nombre.mp3')
    fs.renameSync(donde, nuevo); dePaso.set(8, nuevo)
    try {
      expect(Buffer.concat([primero, await resto(lector)]).equals(bytes(1))).toBe(true)
      expect([(await pedir(audioUrl(lib, 8), avisos)).status, avisos]).toEqual([200, []])
    } finally { dePaso.clear() }
  })
})

describe('la pantalla: un solo lugar para todos los reproductores', () => {
  const audio = (src: string, paused: boolean, currentTime: number) => ({ src_: src, paused, currentTime, getAttribute() { return this.src_ }, set src(v: string) { this.src_ = v; this.currentTime = 0; this.paused = true }, async play() { this.paused = false } })
  it('carga de nuevo a los que tienen ese tema, donde iban, en marcha o en pausa; a los demás no los toca', () => {
    const [a, b, c, d] = [audio('paila://audio/8?v=1', false, 61), audio('paila://audio/8?v=1', true, 7), audio('paila://audio/88?v=1', false, 5), audio('paila://audio/8?v=2', false, 9)]
    expect(recargarAudios([a, b, c, d] as never, 8, 'paila://audio/8?v=2')).toBe(2)
    expect([a, b, c, d].map((x) => [x.src_, x.currentTime, x.paused])).toEqual([['paila://audio/8?v=2', 61, false], ['paila://audio/8?v=2', 7, true], ['paila://audio/88?v=1', 5, false], ['paila://audio/8?v=2', 9, false]])
  })
  it('si ya no está, no le deja al tema que sigue el segundo por donde iba', () => {
    const a = audio('paila://audio/8?v=1', false, 450)
    expect([recargarAudios([a] as never, 8, 'paila://audio/8'), a.currentTime]).toEqual([1, 0])
  })
  it('si lo que suena queda vacío, el tema que sigue arranca del principio (o donde se pidió), no por donde iba', () => {
    // como Chromium: el segundo pedido antes de que cargue queda guardado, aunque esa carga falle, y cambiar de tema no lo borra
    const a = { ...audio('paila://audio/8?v=1', false, 303) }
    Object.defineProperty(a, 'src', { set(v: string) { this.src_ = v } })
    recargarAudios([a] as never, 8, 'paila://audio/8?v=0-2')
    expect(a.currentTime).toBe(303)
    cargarAudio(a as never, 'paila://audio/9?v=1')
    expect([a.src_, a.currentTime]).toEqual(['paila://audio/9?v=1', 0])
    cargarAudio(a as never, 'paila://audio/10?v=1', 12)
    expect(a.currentTime).toBe(12)
    // el reproductor de abajo carga siempre por ahí
    expect(fs.readFileSync(path.resolve('apps/paila/ui/src/Player.tsx'), 'utf8')).not.toMatch(/\ba\.src = /)
  })
  it('ninguna pantalla arma la dirección a mano ni suena por fuera de la página', () => {
    const archivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []))
    const de = (carpeta: string) => archivos(path.resolve('apps/paila', carpeta)).map((f) => ({ f: path.basename(f), t: fs.readFileSync(f, 'utf8') }))
    expect(de('ui/src').filter(({ t }) => /['"`]paila:\/\/audio\//.test(t) || (/new Audio\(/.test(t) && /audioUrl/.test(t))).map((x) => x.f)).toEqual([])
    expect(de('electron').filter(({ f, t }) => f !== 'media.ts' && /['"`]paila:\/\/audio\//.test(t)).map((x) => x.f)).toEqual([])
  })
})

describe.skipIf(process.platform !== 'win32')('un archivo que tiene abierto otro programa', () => {
  /** El hueco más largo sin que el programa pueda atender otra cosa, mientras corre `f`. */
  const traba = async (f: () => Promise<unknown>) => {
    let ult = performance.now(), max = 0
    const t = setInterval(() => { const x = performance.now(); max = Math.max(max, x - ult); ult = x }, 10)
    try { await f() } finally { clearInterval(t) }
    return Math.max(max, performance.now() - ult)
  }
  it('espera sin trabar la ventana, y lo cambia cuando lo sueltan', async () => {
    const tmp = path.join(dir, 'tmp'), fd = fs.openSync(donde, 'r')
    fs.writeFileSync(tmp, 'nuevo')
    setTimeout(() => fs.closeSync(fd), 700)
    expect(await traba(() => reemplazarEsperando(tmp, donde, versionArchivo(donde)))).toBeLessThan(400)
    expect(fs.readFileSync(donde, 'utf8')).toBe('nuevo')
  })
  it('si no lo sueltan, termina con el error y el archivo queda como estaba', async () => {
    const tmp = path.join(dir, 'tmp'), fd = fs.openSync(donde, 'r')
    fs.writeFileSync(tmp, 'nuevo')
    try { await expect(reemplazarEsperando(tmp, donde, versionArchivo(donde), 4)).rejects.toMatchObject({ code: 'EPERM' }) } finally { fs.closeSync(fd) }
    expect(fs.readFileSync(donde).equals(bytes(1))).toBe(true)
  })
  it('si en la espera el otro programa lo guardó, no se lo pisa', async () => {
    const tmp = path.join(dir, 'tmp'), fd = fs.openSync(donde, 'r+')
    fs.writeFileSync(tmp, 'nuevo')
    setTimeout(() => { fs.writeSync(fd, 'guardado por otro', 4 * MB); fs.closeSync(fd) }, 120)
    await expect(reemplazarEsperando(tmp, donde, versionArchivo(donde))).rejects.toThrow(/Otro programa guardó/)
    expect(fs.statSync(donde).size).toBeGreaterThan(4 * MB)
  })
})
