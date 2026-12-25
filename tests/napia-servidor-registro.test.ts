// El registro del servidor de sockseek (core/sockseek/servidor.ts) no se puede escribir: disco lleno, carpeta que ya no está. NAPIA sigue
// andando igual; el error suelto la cerraba (25/12/2026). Con un servidor de mentira, sin procesos ni red.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { expect, it } from 'vitest'
import { ServidorSockseek } from '@paila/core/sockseek/servidor'

it('si el registro no se puede escribir, el servidor anda igual y no queda ningún error suelto', async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-registro-')), sueltos: unknown[] = [], anotar = (e: unknown) => { sueltos.push(e) }
  fs.mkdirSync(path.join(carpeta, 'sockseek-servidor.log')) // ahí hay una carpeta: no se puede escribir
  const hijo = Object.assign(new EventEmitter(), { pid: 1001, stdout: new PassThrough(), stderr: new PassThrough() })
  const spawn = (() => hijo) as never, fetch = (async (_url: string, o?: { headers?: Record<string, string> }) => ({ ok: !!o?.headers?.['X-Sockseek-Key'], json: async () => ({}) })) as never
  process.on('uncaughtException', anotar)
  try {
    const s = new ServidorSockseek({ carpeta, spawn, fetch, matar: () => { setImmediate(() => hijo.emit('close', 1)) }, esSockseek: () => true, avisar: () => {}, esperaArranque: 500 })
    expect(await s.url({ exe: 'sockseek', listenPort: 50000, descargas: 2, busquedas: 2 })).toMatch(/^http:\/\/127\.0\.0\.1:/)
    hijo.stdout.write('un renglón\n')
    await new Promise((r) => setTimeout(r, 100))
    expect(s.estado).toBe('listo')
    await s.apagar()
    expect(sueltos).toEqual([])
  } finally { process.off('uncaughtException', anotar); fs.rmSync(carpeta, { recursive: true, force: true }) }
})
