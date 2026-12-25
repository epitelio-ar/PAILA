// Un ZIP de la Bandeja que no se abre entero (roto, o su disco dejó de responder) no se toma por completo: antes quedaba la carpeta con
// los temas que habían salido, y la vuelta siguiente la daba por buena. Y no frena a los demás archivos de la carpeta (E211).
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { Inbox, ListaIncompleta, TAR } from '@paila/core/inbox'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { openDb } from '@paila/core/db'
import { ponerIdioma } from '@paila/shared/idioma'
import { archivoLento } from './archivo-colgado'

let dir: string, ban: string, inbox: Inbox, db: ReturnType<typeof openDb>
const B = (n: string) => path.join(ban, n)
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-zip-')); ban = path.join(dir, 'Bandeja')
  fs.mkdirSync(ban); fs.mkdirSync(path.join(dir, 'pack'))
  for (const n of ['1.mp3', '2.mp3']) fs.writeFileSync(path.join(dir, 'pack', n), crypto.randomBytes(300_000))
  execFileSync(TAR, ['-a', '-c', '-f', path.join(dir, 'sano.zip'), '-C', path.join(dir, 'pack'), '1.mp3', '2.mp3'])
  fs.writeFileSync(B('pack.zip'), fs.readFileSync(path.join(dir, 'sano.zip')).subarray(0, 400_000)) // el primero entero y el segundo por la mitad
  fs.writeFileSync(B('suelto.mp3'), 'x')
  db = openDb(path.join(dir, 'paila.db'))
  inbox = new Inbox(db, 'ffprobe', path.join(dir, 'zips'), 'ffmpeg')
})
afterAll(() => { vi.restoreAllMocks(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const abrir = () => inbox.expand([ban]).then((a) => a.map((f) => path.basename(f)), (e: unknown) => (e instanceof ListaIncompleta ? { archivos: e.archivos.map((f) => path.basename(f)), zips: e.zips.map((z) => path.basename(z.ruta)) } : e))

it('roto: ni la primera vez ni la segunda se dan por buenos los temas que salieron, y lo demás se toma igual', async () => {
  const esperado = { archivos: ['suelto.mp3'], zips: ['pack.zip'] }
  expect(await abrir()).toEqual(esperado)
  expect(await abrir()).toEqual(esperado)
  expect(fs.readdirSync(path.join(dir, 'zips'))).toEqual([])
})

it.skipIf(process.platform !== 'win32')('si el ZIP deja de responder, se corta y dice que no se pudo leer a tiempo', async () => {
  vi.stubEnv('PAILA_SIN_AVANCE_MS', '2000')
  const zip = await archivoLento(fs.readFileSync(path.join(dir, 'sano.zip')), { hasta: 400_000 }), dest = path.join(dir, 'zips', 'colgado')
  const abre = (inbox as unknown as { abrirZip: (z: string, d: string) => Promise<void> }).abrirZip(zip.ruta, dest).then(() => 'bien', (e: Error) => e.message)
  try { expect(await Promise.race([abre, new Promise((r) => setTimeout(() => r('colgado'), 20_000))])).toMatch(/a tiempo/) } finally { vi.unstubAllEnvs(); await zip.cerrar() }
  expect(fs.readdirSync(path.join(dir, 'zips'))).toEqual([])
})

it('la Bandeja revisa lo demás y dice cuál no se pudo abrir', async () => {
  const vistos: string[] = []
  const w = new InboxWatcher({ handle: async (f) => { vistos.push(path.basename(f)) }, list: (p) => inbox.expand(p), canWork: () => true })
  try {
    w.start(ban)
    await vi.waitFor(() => expect(vistos).toEqual(['suelto.mp3']), { timeout: 20_000, interval: 200 })
    expect(w.error).toMatch(/^pack\.zip: /)
  } finally { w.stop() }
})

it('cuando termina de llegar se abre entero; pedido dos veces a la vez, se abre una', async () => {
  fs.copyFileSync(path.join(dir, 'sano.zip'), B('pack.zip'))
  const [a, b] = await Promise.all([abrir(), abrir()])
  expect(a).toEqual(['1.mp3', '2.mp3', 'suelto.mp3'])
  expect(b).toEqual(a)
})

it('uno que no se abre nunca: se prueba tres veces, se dice que ya no, y «Revisar ahora» lo prueba de nuevo', async () => {
  fs.writeFileSync(B('otro.zip'), fs.readFileSync(path.join(dir, 'sano.zip')).subarray(0, 350_000))
  const abrirlo = vi.spyOn(inbox as unknown as { abrirZip: (z: string, d: string) => Promise<void> }, 'abrirZip'), reloj = vi.spyOn(Date, 'now')
  const w = new InboxWatcher({ handle: async () => {}, list: (p) => inbox.expand(p), canWork: () => true })
  const real = Date.now()
  try {
    // cada tres minutos mira la carpeta, un día entero
    ;(w as unknown as { folder: string; watcher: object }).folder = ban; (w as unknown as { watcher: object }).watcher = { close() {} }
    for (let min = 0; min < 24 * 60; min += 31) { reloj.mockReturnValue(real + min * 60_000); await w.rescan() }
    expect(abrirlo).toHaveBeenCalledTimes(3)
    expect([w.error, w.dejado]).toEqual([expect.stringMatching(/^otro\.zip: .*roto o no terminó de bajar.*Bajalo de nuevo.*ya no prueba cada rato/), true])
    inbox.probarZipsDeNuevo()
    await w.rescan()
    expect(abrirlo).toHaveBeenCalledTimes(4)
    expect([w.error, w.dejado]).toEqual([expect.not.stringMatching(/ya no prueba/), false])
    // cambió (terminó de llegar): se abre sin que nadie lo pida
    fs.copyFileSync(path.join(dir, 'sano.zip'), B('otro.zip'))
    await w.rescan()
    expect([w.error, w.dejado]).toEqual([null, false])
  } finally { w.stop(); vi.restoreAllMocks(); fs.rmSync(B('otro.zip'), { force: true }) }
})

it.skipIf(process.platform !== 'win32')('tomado por otro programa se prueba muchas veces más que uno roto', async () => {
  fs.copyFileSync(path.join(dir, 'sano.zip'), B('tomado.zip'))
  const reloj = vi.spyOn(Date, 'now'), real = Date.now(), abrirFs = fs.openSync
  let tomado = true
  vi.spyOn(fs, 'openSync').mockImplementation((p, ...r) => { if (tomado && String(p).endsWith('tomado.zip')) throw Object.assign(new Error('EBUSY: resource busy or locked, open'), { code: 'EBUSY', syscall: 'open' }); return abrirFs(p, ...r) })
  try {
    for (let i = 0; i < 6; i++) { reloj.mockReturnValue(real + i * 31 * 60_000); expect(await abrir()).toMatchObject({ zips: ['tomado.zip'] }) }
    tomado = false; reloj.mockReturnValue(real + 6 * 31 * 60_000)
    expect(await abrir()).toEqual(expect.arrayContaining(['1.mp3', '2.mp3', 'suelto.mp3']))
  } finally { vi.restoreAllMocks(); fs.rmSync(B('tomado.zip'), { force: true }) }
})

it.skipIf(process.platform !== 'win32')('tomado hasta que dejó de probarse: apenas lo sueltan se abre, sin esperar ni reabrir PAILA', async () => {
  fs.copyFileSync(path.join(dir, 'sano.zip'), B('largo.zip'))
  const reloj = vi.spyOn(Date, 'now'), real = Date.now(), abrirFs = fs.openSync
  let tomado = true, min = 0
  vi.spyOn(fs, 'openSync').mockImplementation((p, ...r) => { if (tomado && String(p).endsWith('largo.zip')) throw Object.assign(new Error('EBUSY: resource busy or locked, open'), { code: 'EBUSY', syscall: 'open', path: String(p) }); return abrirFs(p, ...r) })
  const abrirlo = vi.spyOn(inbox as unknown as { abrirZip: (z: string, d: string) => Promise<void> }, 'abrirZip')
  const w = new InboxWatcher({ handle: async () => {}, list: (p) => inbox.expand(p), canWork: () => true })
  try {
    ;(w as unknown as { folder: string; watcher: object }).folder = ban; (w as unknown as { watcher: object }).watcher = { close() {} }
    for (; min < 24 * 60; min += 3) { reloj.mockReturnValue(real + min * 60_000); await w.rescan() }
    expect(abrirlo).toHaveBeenCalledTimes(16)
    expect([w.error, w.dejado]).toEqual([expect.stringMatching(/lo tiene abierto otro programa\. Cerrá ese programa/), true])
    expect(w.error).not.toMatch(/EBUSY|bajalo/i)
    tomado = false
    await w.rescan()
    expect([abrirlo.mock.calls.length, w.error]).toEqual([17, null])
  } finally { w.stop(); vi.restoreAllMocks(); fs.rmSync(B('largo.zip'), { force: true }) }
})

it('con contraseña: se dice, se prueba una sola vez, y no manda a bajarlo de nuevo', async () => {
  // el mismo ZIP con la marca de «cifrado» en cada tema: el tar pide la contraseña
  const z = fs.readFileSync(path.join(dir, 'sano.zip'))
  for (const [firma, en] of [[0x04034b50, 6], [0x02014b50, 8]]) for (let i = 0; i < z.length - 4; i++) if (z.readUInt32LE(i) === firma) z[i + en] |= 1
  fs.writeFileSync(B('clave.zip'), z)
  const motivo = () => inbox.expand([B('clave.zip')]).then(() => 'abrió', (e: ListaIncompleta) => e.message)
  try {
    expect(await motivo()).toMatch(/tiene contraseña\. Abrilo con otro programa/)
    expect(await motivo()).not.toMatch(/bajalo|tar|passphrase/i)
    ponerIdioma('en')
    expect(await motivo()).toMatch(/it has a password\. Open it with another program/)
  } finally { ponerIdioma('es'); fs.rmSync(B('clave.zip'), { force: true }) }
})
