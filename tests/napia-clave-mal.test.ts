// Con la conexión única (core/sockseek/servidor.ts), si Soulseek no acepta la contraseña, la lista lo dice. Antes el servidor se
// apagaba y el cliente `--remote` moría con «Connection refused»: NAPIA no decía por qué (la Mac, 25/12). Con procesos de verdad y
// un sockseek de mentira que hace de servidor y de cliente; Electron, de mentira.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { hechoDe } from '@paila/core/sockseek/servidor'

const x = vi.hoisted(() => ({ carpeta: '', falso: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => x.carpeta, setPath: () => {}, getName: () => 'NAPIA', on: () => {}, once: () => {}, whenReady: () => Promise.resolve(), isPackaged: true },
  safeStorage: {}, ipcMain: { handle: () => {}, on: () => {} }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {},
}))
vi.mock('node:child_process', async (original) => {
  const real = await original<typeof import('node:child_process')>()
  const spawn = (c: string, a: string[], o: object) => (c === 'sockseek-de-mentira' ? real.spawn(process.execPath, [x.falso, ...a], o) : real.spawn(c, a, o))
  return { ...real, default: { ...real, spawn }, spawn }
})

/** El renglón de verdad (sin la cuenta), y el de cuando no se llega a Soulseek. */
const FALLO = '2026-12-25 06:24:09 [error] [daemon] Engine instance failed, restarting supervisor loop: Sockseek.Core.Services.SoulseekConnectionUnavailableException: Soulseek login failed: '
const CLAVE_MAL = `${FALLO}The server rejected login attempt: INVALIDPASS`
const SIN_RED = `${FALLO}Network is unreachable`

/** `daemon`: contesta con la clave y, cuando llega un trabajo, escribe el renglón. `--remote`: manda el trabajo y espera hasta que se cae. */
const FALSO = `
const http = require('http'), a = process.argv.slice(2)
if (a[0] === 'daemon') http.createServer((q, r) => {
  if (q.headers['x-sockseek-key'] !== process.env.SOCKSEEK_DAEMON_API_KEY) { r.statusCode = 401; return r.end('{}') }
  if (q.url === '/trabajo') console.log(process.env.RENGLON)
  r.end('{}')
}).listen(Number(a[2]), '127.0.0.1')
else {
  const pedir = (ruta) => http.get(a[1] + ruta, { headers: { 'X-Sockseek-Key': process.env.SOCKSEEK_REMOTE_API_KEY } }, (r) => { r.resume(); setTimeout(() => pedir('/'), 50) })
    .on('error', () => { console.error('[critical] [cli] Unhandled remote CLI error: Connection refused'); process.exit(1) })
  pedir('/trabajo')
}`

const carpetas: string[] = []
beforeEach(() => {
  vi.resetModules()
  x.carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-clave-mal-')); carpetas.push(x.carpeta)
  x.falso = path.join(x.carpeta, 'falso.cjs')
  fs.writeFileSync(x.falso, FALSO)
})
afterAll(() => { for (const c of carpetas) fs.rmSync(c, { recursive: true, force: true, maxRetries: 5 }) })

async function bajar(renglon: string) {
  vi.stubEnv('RENGLON', renglon); vi.stubEnv('NAPIA_USER_DATA', x.carpeta)
  try {
    const { correr, motorDe, servidorSockseek } = await import('../apps/napia/electron/correr')
    const { registerCuenta } = await import('../apps/napia/electron/cuenta')
    const version = '3.1.0-napia.13'
    registerCuenta({ config: () => null, version: () => version, auto: { leer: () => false, poner: () => {} }, info: () => ({}) as never })
    const r = correr('sockseek-de-mentira', [], [], () => {}, { version, motor: motorDe('sockseek-de-mentira', null) })
    await r.done
    return { problema: r.progress.problem, estado: servidorSockseek().estado }
  } finally { vi.unstubAllEnvs() }
}

it('la contraseña mal: la lista dice que Soulseek no la aceptó', async () => {
  expect(hechoDe(CLAVE_MAL)).toBe('motor')
  const { problema, estado } = await bajar(CLAVE_MAL)
  expect(estado).toBe('roto')
  expect(problema?.kind).toBe('claveMal')
  expect(problema?.text).toContain('puede ser de otra persona')
})

it('si no se pudo entrar por otra cosa, no le echa la culpa a la contraseña', async () => {
  expect((await bajar(SIN_RED)).problema?.kind).toBe('login')
})

it('un motor que se cae sin decir nada de la cuenta no inventa un motivo', async () => {
  expect((await bajar('[error] [daemon] Engine instance failed, restarting supervisor loop')).problema).toBeNull()
})

it('si la echaron porque la cuenta está abierta en otro lado, sigue diciendo eso', async () => {
  const { problema, estado } = await bajar('[error] [soulseek] Soulseek server kicked this client, probably because the same account logged in elsewhere. Stopping this run.')
  expect(estado).toBe('echado')
  expect(problema?.kind).toBe('echado')
})
