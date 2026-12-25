// La cuenta de Soulseek en el Llavero de la Mac, con las piezas de verdad de NAPIA (electron/cuenta.ts, correr.ts, segundo-plano.ts) y sin
// abrir ningún programa: bajar y compartir sin ventana la abren y se la pasan a sockseek por el ambiente; si la Mac no deja, no se
// lanza nada y bajar lo dice; y lo que se elige en la pantalla llega al proceso principal por el puente de verdad (preload.ts).
// El sistema es de mentira, así corre también en Windows. Las cuentas son inventadas.
import fs from 'node:fs'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapiaOptions, SockseekInfo } from '@paila/shared/napia'
import type { CuentaNapiaApi } from '@paila/shared/napia-cuenta'
import { CONF, CUENTA, V, deLaCuenta, escenario, pausa, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted(() => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }) as unknown as Datos)
const mac = vi.hoisted(() => ({ deja: true, toques: 0, puente: null as unknown }))
vi.mock('electron', async () => {
  const el = (await import('./napia-cuenta-electron')).electron(datos), s = el.safeStorage
  const pide = <R,>(f: () => Promise<R>): Promise<R> => { mac.toques++; return mac.deja ? f() : Promise.reject(new Error('no')) }
  return {
    ...el, safeStorage: { ...s, encryptStringAsync: (t: string) => pide(() => s.encryptStringAsync(t)), decryptStringAsync: (b: Buffer) => pide(() => s.decryptStringAsync(b)) },
    contextBridge: { exposeInMainWorld: (n: string, api: unknown) => { if (n === 'napia') mac.puente = api } }, webUtils: {}, webFrame: {},
    ipcRenderer: { invoke: async (c: string, ...a: unknown[]) => datos.canales.get(c)!(null, ...a), on: () => {}, send: () => {}, sendSync: () => null },
  }
})
vi.mock('node:child_process', async (original) => (await import('./napia-cuenta-electron')).procesos(datos, await original()))
vi.mock('@paila/core/sockseek/servidor', async (original) => (await import('./napia-cuenta-electron')).servidor(datos, await original()))

const e0 = escenario(datos), deVerdad = process.platform
// los módulos se cargan con el sistema de verdad (en Windows, vitest no los encuentra si el sistema dice ser otro) y después se hace de Mac
const e = { ...e0, sesion: async (...a: Parameters<typeof e0.sesion>) => { Object.defineProperty(process, 'platform', { value: deVerdad }); try { return await e0.sesion(...a) } finally { Object.defineProperty(process, 'platform', { value: 'darwin' }) } } }
const sistema = (p: string) => Object.defineProperty(process, 'platform', { value: p })
const guardada = () => JSON.parse(fs.readFileSync(e.archivo(), 'utf8')) as { clave: string; llavero?: boolean }
const servidores = () => datos.lanzados.filter((x) => x.args[0] === 'daemon')
beforeEach(() => { e.empezar(); sistema('darwin'); mac.deja = true; mac.toques = 0 })
afterEach(() => { sistema(deVerdad); e.terminar() })
afterAll(async () => { await pausa(300); e.limpiar() })

/** NAPIA abierta de nuevo con la cuenta en el Llavero. */
async function conLlavero(deja = true) {
  await e.sesion()
  await datos.canales.get('napia:ponerCuenta')!(null, 'pepita', 'Secreta1', true)
  expect(guardada()).toMatchObject({ llavero: true, clave: expect.stringMatching(/^dpapi:/) })
  const s = await e.sesion()
  await s.cuentaLista()
  Object.assign(mac, { deja, toques: 0 })
  return s
}

describe('bajar y compartir abren el Llavero', () => {
  it('bajar: la abre y sale con la cuenta', async () => {
    const s = await conLlavero()
    await s.correr('sockseek', ['--algo'], [], () => {}, { version: V, motor: s.motorDe('sockseek', null, { version: V }) }).done
    expect(servidores()).toHaveLength(1)
    expect(deLaCuenta(servidores()[0].env)).toEqual(CUENTA)
    await s.servidorSockseek().apagar()
  })

  it('bajar, si la Mac no deja: no se lanza nada y lo dice; una lista tras otra no llena de carteles, y pedirlo de nuevo pregunta otra vez', async () => {
    const s = await conLlavero(false)
    const bajar = async () => { const r = s.correr('sockseek', ['--algo'], [], () => {}, { version: V, motor: s.motorDe('sockseek', null, { version: V }) }); await r.done; return r.progress.problem }
    expect(await bajar()).toMatchObject({ kind: 'noArranco', text: expect.stringContaining('La Mac no dejó abrir tu cuenta de Soulseek') })
    expect(mac.toques).toBe(1)
    await bajar()
    expect(mac.toques).toBe(1)
    s.volverAPreguntar() // «Bajar» de nuevo
    await bajar()
    expect(mac.toques).toBe(2)
    expect(datos.lanzados).toEqual([])
    mac.deja = true
    s.volverAPreguntar()
    expect(await bajar()).toBeNull()
    expect(deLaCuenta(servidores()[0].env)).toEqual(CUENTA)
    await s.servidorSockseek().apagar()
  })

  it.each([true, false])('compartir sin ventana (la Mac deja: %s): pregunta una sola vez, y sin la cuenta no prende nada', async (deja) => {
    const s = await conLlavero(deja)
    const { prenderCompartir } = await import('../apps/napia/electron/segundo-plano')
    const info = () => ({ exe: 'sockseek', config: null, version: V, listenPort: null, ...s.estado() }) as unknown as SockseekInfo, opciones = () => ({}) as NapiaOptions
    expect(await prenderCompartir(info, opciones)).toBe(deja)
    expect(await prenderCompartir(info, opciones)).toBe(deja)
    expect(mac.toques).toBe(1)
    expect(servidores().map((x) => deLaCuenta(x.env))).toEqual(deja ? [CUENTA] : [])
    await s.servidorSockseek().apagar()
  })
})

describe('de la pantalla al proceso principal, por el puente de verdad', () => {
  it('la casilla del Llavero y pasarla de un lado al otro', async () => {
    await e.sesion()
    await import('../apps/napia/electron/preload')
    const napia = mac.puente as CuentaNapiaApi
    await napia.ponerCuenta('pepita', 'Secreta1', false)
    expect(guardada()).toEqual({ usuario: 'pepita', clave: 'texto:Secreta1' })
    expect(mac.toques).toBe(0)
    await napia.ponerCuenta('pepita', 'Secreta1', true)
    expect(guardada().llavero).toBe(true)
    expect(await napia.elegirCuenta('archivo')).toMatchObject({ hecho: true })
    expect(guardada()).toEqual({ usuario: 'pepita', clave: 'texto:Secreta1' })
    expect(await napia.elegirCuenta('llavero')).toMatchObject({ hecho: true })
    expect(guardada()).toMatchObject({ llavero: true, clave: expect.stringMatching(/^dpapi:/) })
  })

  it('con otra cuenta escrita en la config de sockseek: esa no se toca y la pantalla sabe que quedó', async () => {
    e.escribirConf()
    const s = await e.sesion()
    await s.cuentaLista()
    expect(s.estado().cuentaViejaQueda).toBeUndefined()
    await e.poner('otra', 'Nueva2')
    expect(s.estado().cuentaViejaQueda).toBe('queda')
    expect(fs.readFileSync(e.config(), 'utf8')).toBe(CONF)
  })
})
