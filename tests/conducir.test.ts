// scripts/conducir.ts y matar.mjs sin abrir la app: un proceso cualquiera hace de app y un puerto de depuración de mentira contesta lo que
// diga cada test. Lo que se cuida: que nada quede abierto si la ventana no aparece, que un cierre se note enseguida (y no a los
// minutos) y que una foto que no vuelve se pida de nuevo.
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { conectarOMatar } from '../scripts/conducir'
import { matarArbol, matarHijos } from '../scripts/matar.mjs'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const vive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }
const muerto = async (pid: number) => { for (let i = 0; i < 100 && vive(pid); i++) await espera(50); return !vive(pid) }
const alFinal: (() => void)[] = []
afterEach(() => { for (const f of alFinal.splice(0)) f() })

/** Un proceso que no hace nada hasta que lo matan. */
function dormido(codigo = 'setInterval(() => {}, 1000)'): ChildProcess {
  const p = spawn(process.execPath, ['-e', codigo], { stdio: ['ignore', 'pipe', 'ignore'] })
  alFinal.push(() => { try { p.kill('SIGKILL') } catch { /* ya no está */ } })
  return p
}

type Pedido = { id: number; method: string; params: { expression?: string } }
/** El puerto de depuración de mentira: `contestar` devuelve el resultado, o undefined para no contestar nunca. */
async function depuracion(contestar: (p: Pedido) => object | undefined) {
  let hilo: Socket | null = null
  const s = http.createServer((_q, r) => { const { port } = s.address() as AddressInfo; r.end(JSON.stringify([{ type: 'page', url: 'file:///index.html', webSocketDebuggerUrl: `ws://127.0.0.1:${port}/x` }])) })
  s.on('upgrade', (q, socket: Socket) => {
    hilo = socket
    socket.on('error', () => { /* se cortó */ })
    const clave = createHash('sha1').update(`${q.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${clave}\r\n\r\n`)
    let junto: Buffer = Buffer.alloc(0)
    socket.on('data', (d: Buffer) => {
      junto = Buffer.concat([junto, d])
      while (junto.length >= 6) {
        let largo = junto[1] & 127, en = 2
        if (largo === 126) { largo = junto.readUInt16BE(2); en = 4 }
        if (junto.length < en + 4 + largo) return
        const mascara = junto.subarray(en, en + 4), datos = Buffer.from(junto.subarray(en + 4, en + 4 + largo).map((b, i) => b ^ mascara[i % 4])), texto = (junto[0] & 15) === 1
        junto = junto.subarray(en + 4 + largo)
        if (!texto) continue
        const p = JSON.parse(datos.toString()) as Pedido, r = contestar(p)
        if (!r) continue
        const m = Buffer.from(JSON.stringify({ id: p.id, result: r })), cab = m.length < 126 ? Buffer.from([129, m.length]) : Buffer.from([129, 126, m.length >> 8, m.length & 255])
        socket.write(Buffer.concat([cab, m]))
      }
    })
  })
  await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r) })
  alFinal.push(() => { hilo?.destroy(); s.close() })
  return { puerto: (s.address() as AddressInfo).port, cortar: () => hilo?.destroy() }
}
const normal = (p: Pedido) => (p.method === 'Runtime.evaluate' ? { result: { value: 'una pantalla con bastante texto' } } : {})

describe('conducir: nada queda abierto ni esperando', () => {
  it('si la ventana no aparece, mata el proceso y falla', async () => {
    const p = dormido(), d = await depuracion(normal)
    d.cortar()
    alFinal.pop()!() // el puerto no contesta
    await expect(conectarOMatar(p, d.puerto, Date.now(), 600)).rejects.toThrow(/No apareció la ventana/)
    expect(await muerto(p.pid!)).toBe(true)
  }, 40_000)

  it('la ventana se cierra con un pedido en marcha: falla ya, y lo que se pide después también', async () => {
    const d = await depuracion((p) => (p.params?.expression === 'colgado' ? undefined : normal(p)))
    const app = await conectarOMatar(dormido(), d.puerto, Date.now()), t0 = Date.now()
    const enMarcha = app.js('colgado')
    setTimeout(d.cortar, 100)
    await expect(enMarcha).rejects.toThrow('La ventana se cerró')
    await expect(app.js('1')).rejects.toThrow('La ventana se cerró')
    await expect(app.captura(path.join(os.tmpdir(), 'no-sale.png'))).rejects.toThrow('La ventana se cerró')
    await expect(app.esperarTexto('nada')).rejects.toThrow(/No apareció/)
    expect(Date.now() - t0).toBeLessThan(5_000)
  }, 20_000)

  it('una foto que no vuelve se pide de nuevo a los 1,5 s', async () => {
    let pedidas = 0
    const d = await depuracion((p) => (p.method === 'Page.captureScreenshot' ? (++pedidas === 1 ? undefined : { data: Buffer.from('foto').toString('base64') }) : normal(p)))
    const app = await conectarOMatar(dormido(), d.puerto, Date.now()), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-conducir-')), t0 = Date.now()
    alFinal.push(() => fs.rmSync(dir, { recursive: true, force: true }))
    await app.captura(path.join(dir, 'a.png'))
    expect(fs.readFileSync(path.join(dir, 'a.png'), 'utf8')).toBe('foto')
    expect(pedidas).toBe(2)
    expect(Date.now() - t0).toBeGreaterThan(1_400)
  }, 20_000)

  it('matar: se lleva lo que abrió el proceso, aunque él ya haya terminado (una NAPIA suelta)', async () => {
    const abre = "const h = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); h.unref(); console.log(h.pid);"
    const nieto = (p: ChildProcess) => new Promise<number>((r) => { p.stdout!.once('data', (x: Buffer) => r(Number(String(x)))) })
    const t0 = Date.now(), vivo = dormido(`${abre} setInterval(() => {}, 1000)`), a = await nieto(vivo)
    matarArbol(vivo, t0)
    expect([await muerto(vivo.pid!), await muerto(a)]).toEqual([true, true])
    if (process.platform !== 'win32') return // en Mac, el huérfano pasa a colgar de otro proceso
    const ido = dormido(abre), b = await nieto(ido)
    expect(await muerto(ido.pid!)).toBe(true)
    expect(vive(b)).toBe(true)
    matarHijos(ido.pid, Date.now() + 60_000) // como si ese número lo hubiera usado antes otro programa: no se toca
    expect(vive(b)).toBe(true)
    matarHijos(ido.pid, t0)
    expect(await muerto(b)).toBe(true)
  }, 60_000)
})
