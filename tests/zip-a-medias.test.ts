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
