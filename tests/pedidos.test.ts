// Los pedidos de la pantalla al proceso principal (etapa 7 de docs/pruebas/2026-12-11-revision-codigo.md; bitácora:
// docs/pruebas/2026-12-12-pedidos.md). 1) El envoltorio común (core/pedidos.ts): anota el que falla con su canal y los lentos,
// y a la pantalla le llega lo mismo que antes. 2) El cruce de canales de PAILA y de NAPIA: lo que el puente (preload) pide
// tiene quien lo atienda en el proceso principal, y al revés, con el mismo nombre. 3) Todo pedido se registra con `pedido()`.
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fallasHacia } from '@paila/core/fallas'
import { Cancelado } from '@paila/core/online/ritmo'
import { LENTO_MS, anotarPedidoFallado, anotarPedidoLento, cuidar } from '@paila/core/pedidos'
import type { Medida } from '@paila/core/vigia'

const ROOT = path.join(__dirname, '..')
let notas: [string, string][] = []
const escuchar = () => { notas = []; fallasHacia((donde, msg) => notas.push([donde, msg])) }
afterEach(() => fallasHacia(null))

describe('el envoltorio de los pedidos', () => {
  /** Un reloj de mentira: cada lectura devuelve el próximo número de la lista. */
  const reloj = (...t: number[]) => () => t.shift() ?? 0

  it('un pedido que anda bien devuelve lo mismo y deja su medida', () => {
    const ms: Medida[] = [], fallas: string[] = []
    const f = cuidar('suma', (a: number, b: number) => a + b, { medida: (m) => ms.push(m), falla: (c) => fallas.push(c), reloj: reloj(10, 14) })
    expect(f(2, 3)).toBe(5)
    expect(ms).toEqual([{ canal: 'suma', traba: 4, total: 4 }])
    expect(fallas).toEqual([])
  })

  it('un pedido que tira: el mismo error sale para la pantalla y queda avisado con el canal', () => {
    const error = new Error('Elegí primero una carpeta'), fallas: [string, unknown][] = []
    const f = cuidar('mudanza:traer', () => { throw error }, { falla: (c, e) => fallas.push([c, e]) })
    let salio: unknown = null
    try { f() } catch (e) { salio = e }
    expect(salio).toBe(error) // el mismo objeto, no una copia ni otro mensaje
    expect(fallas).toEqual([['mudanza:traer', error]])
  })

  it('una promesa que se rechaza: la pantalla recibe la misma promesa con el mismo error; lo que no es un Error también', async () => {
    const fallas: [string, unknown][] = [], ms: Medida[] = []
    const promesa = Promise.reject(new Error('no se pudo'))
    const f = cuidar('tags:apply', () => promesa, { falla: (c, e) => fallas.push([c, e]), medida: (m) => ms.push(m), reloj: reloj(0, 2, 900) })
    expect(f()).toBe(promesa)
    await expect(promesa).rejects.toThrow('no se pudo')
    expect(fallas.map(([c, e]) => [c, (e as Error).message])).toEqual([['tags:apply', 'no se pudo']])
    expect(ms).toEqual([{ canal: 'tags:apply', traba: 2, total: 900 }]) // lo que corrió de una y lo que tardó en contestar
    const g = cuidar('x', async () => { throw 'texto suelto' }, { falla: (c, e) => fallas.push([c, e]) })
    await expect(g()).rejects.toBe('texto suelto')
    expect(fallas[1]).toEqual(['x', 'texto suelto'])
  })

  it('si el aviso o la medida fallan, el pedido no se entera', async () => {
    const romper = () => { throw new Error('el registro está roto') }
    expect(cuidar('a', () => 7, { medida: romper, falla: romper })()).toBe(7)
    expect(() => cuidar('b', () => { throw new Error('el de verdad') }, { medida: romper, falla: romper })()).toThrow('el de verdad')
    await expect(cuidar('c', async () => { throw new Error('el de verdad') }, { medida: romper, falla: romper })()).rejects.toThrow('el de verdad')
    await expect(cuidar('d', async () => 8, { medida: romper, falla: romper })()).resolves.toBe(8)
  })

  it('el pedido fallado va al registro de fallas con el nombre del canal; Cancelar y un corte de internet no son fallas', () => {
    escuchar()
    anotarPedidoFallado('history:undo', new TypeError('x is not a function'))
    anotarPedidoFallado('online:test', new Cancelado())
    anotarPedidoFallado('online:test', Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }))
    expect(notas.map(([d, m]) => [d, m.split('\n')[0]])).toEqual([['pedido history:undo', 'x is not a function']])
  })

  it(`solo se anotan los lentos: desde ${LENTO_MS} ms sin soltar el proceso principal, un renglón por escalón y por canal`, () => {
    escuchar()
    anotarPedidoLento({ canal: 'state', traba: 3, total: 3 })
    anotarPedidoLento({ canal: 'pickFolder', traba: 2, total: 45_000 }) // esperó a la persona: no es una traba
    anotarPedidoLento({ canal: 'state', traba: LENTO_MS - 1, total: LENTO_MS - 1 })
    expect(notas).toEqual([])
    for (const traba of [620, 700, 1900, 2400, 2100, 12_000]) anotarPedidoLento({ canal: 'tags:preview', traba, total: traba })
    expect(notas).toEqual([
      ['pedido lento tags:preview', 'dejó la ventana sin respuesta más de 500 ms'],
      ['pedido lento tags:preview', 'dejó la ventana sin respuesta más de 2 s'],
      ['pedido lento tags:preview', 'dejó la ventana sin respuesta más de 10 s'],
    ])
  })
})

/** Los canales de un programa, leídos del código: lo que pide el puente y lo que atiende el proceso principal. */
function canales(app: 'paila' | 'napia') {
  const dir = path.join(ROOT, 'apps', app, 'electron')
  const archivos = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.ts')).map((f) => f.split(path.sep).join('/'))
  const esPuente = (f: string) => /(^|\/)preload[^/]*\.ts$/.test(f)
  const leer = (fs_: string[]) => fs_.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
  const puente = leer(archivos.filter(esPuente)), principal = leer(archivos.filter((f) => !esPuente(f)))
  const todos = (texto: string, re: RegExp) => [...texto.matchAll(re)].map((m) => m[1])
  const unicos = (l: string[]) => [...new Set(l)].sort()
  return {
    puente, principal,
    /** La pantalla pide y espera respuesta (`invoke`) ↔ `pedido('canal', …)`. */
    pide: unicos(todos(puente, /\.invoke\(\s*'([^']+)'/g)), atiende: todos(principal, /\bpedido\(\s*'([^']+)'/g).sort(),
    /** La pantalla avisa sin esperar (`send`, `sendSync`) ↔ `ipcMain.on` / `once`. */
    avisa: unicos(todos(puente, /\.send(?:Sync)?\(\s*'([^']+)'/g)), escucha: unicos(todos(principal, /ipcMain\.(?:on|once)\(\s*'([^']+)'/g)),
    /** El proceso principal le avisa a la pantalla (`…send('canal', …)`, `sendUi`) ↔ `ipcRenderer.on`. */
    oye: unicos(todos(puente, /\.on\(\s*'([^']+)'/g)), manda: unicos(todos(principal, /\b(?:send|sendUi)\(\s*'([^']+)'/g)),
  }
}

describe.each(['paila', 'napia'] as const)('los canales de %s, de los dos lados', (app) => {
  const c = canales(app)

  it('hay canales para cruzar (si el código cambia de forma, este test no queda mirando nada)', () => {
    expect(c.pide.length).toBeGreaterThan(40)
    expect(c.oye.length).toBeGreaterThan(3)
    // y ninguno con el nombre armado en el momento: no se podría cruzar
    expect([...c.puente.matchAll(/\.(?:invoke|send|sendSync|on)\(\s*[^'\s)]/g)].map((m) => m[0])).toEqual([])
    expect([...c.principal.matchAll(/\bpedido\(\s*[^'\s)]\w*/g)].map((m) => m[0]).filter((x) => x !== 'pedido(canal')).toEqual([])
  })

  it('todo lo que la pantalla pide tiene quien lo atienda, y todo lo que se atiende se puede pedir (mismo nombre)', () => {
    expect(c.pide.filter((x) => !c.atiende.includes(x))).toEqual([]) // la pantalla lo pide y nadie contesta
    expect(c.atiende.filter((x) => !c.pide.includes(x))).toEqual([]) // se atiende y la pantalla no tiene cómo pedirlo
  })

  it('ningún canal se registra dos veces (Electron tira al arrancar)', () => {
    expect(c.atiende.filter((x, i) => c.atiende.indexOf(x) !== i)).toEqual([])
  })

  it('los avisos sin respuesta también coinciden, para los dos lados', () => {
    expect(c.avisa).toEqual(c.escucha)
    expect(c.oye.filter((x) => !c.manda.includes(x))).toEqual([]) // la pantalla espera un aviso que nadie manda
    expect(c.manda.filter((x) => !c.oye.includes(x))).toEqual([]) // se manda un aviso que la pantalla no escucha
  })
})

describe('todos los pedidos pasan por el envoltorio', () => {
  it('nadie registra con ipcMain.handle a mano: va con pedido() de electron/pedidos.ts', () => {
    // prueba.ts no registra: con PAILA_PRUEBA envuelve `ipcMain.handle` para anotar en el registro de la prueba con personas
    const PERMITIDOS = ['apps/paila/electron/pedidos.ts', 'apps/napia/electron/pedidos.ts', 'apps/paila/electron/prueba.ts']
    const archivos = ['apps/paila/electron', 'apps/napia/electron'].flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
      .filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f.split(path.sep).join('/')}`))
    expect(archivos.filter((f) => !PERMITIDOS.includes(f) && /ipcMain\s*\.\s*handle\b/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')))).toEqual([])
  })
})
