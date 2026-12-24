// Cambiar los límites de Compartir en NAPIA no traba la ventana (E208, 23/12: el autor, «pasa cada vez»; en el registro, 34 clics en la
// flechita de la velocidad que llegaron juntos). Cada paso era un pedido, y cada pedido leía la base de PAILA, el disco compartido y
// el registro, y tocaba el arranque con Windows. Lo de verdad: apps/napia/electron/compartir.ts con Electron, el servidor y la base de
// mentira (como napia-privadas.test.ts), y cómo junta los cambios la pantalla (apps/napia/ui/src/juntarCambios.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Motor } from '@paila/core/sockseek/servidor'
import { ponerIdioma } from '@paila/shared/idioma'
import type { EstadoCompartir } from '@paila/shared/napia'
import { EstadoCambios } from '../apps/napia/ui/src/Compartir'
import { JuntaCambios, numeroListo, QUIETO_MS } from '../apps/napia/ui/src/juntarCambios'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cambios-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const datos = path.join(tmp, 'datos'), musica = path.join(tmp, 'Biblioteca')
fs.mkdirSync(datos); fs.mkdirSync(musica); fs.writeFileSync(path.join(musica, 'Volver.mp3'), 'x')

const m = vi.hoisted(() => ({ canales: new Map<string, (...a: unknown[]) => unknown>(), lecturas: 0 }))
vi.mock('electron', () => ({ app: { getPath: () => datos, isPackaged: false, on: () => {} }, dialog: {}, BrowserWindow: class {} }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: (c: string, fn: (...a: unknown[]) => unknown) => { m.canales.set(c, fn) } }))
vi.mock('@paila/core/sockseek/paila', () => ({ pailaDbCandidates: () => [path.join(datos, 'paila.db')], privadasDePaila: () => { m.lecturas++; return [] } }))
vi.mock('@paila/core/sockseek/servidor', async (orig) => {
  class Falso { estado = 'apagado'; motor: Motor | null = null; get prendido() { return this.motor ? { motor: this.motor, ocupado: false } : null } }
  return { ...await orig<typeof import('@paila/core/sockseek/servidor')>(), ServidorSockseek: Falso }
})
const { motorDe, servidorSockseek } = await import('../apps/napia/electron/correr')
const { registerCompartir, siCambiaCompartir } = await import('../apps/napia/electron/compartir')
const VERSION = '3.1.0-napia.12'
const srv = servidorSockseek() as unknown as { estado: string; motor: Motor | null }
let guardado: Record<string, unknown> = {}, guardadas = 0, segundoPlano = 0
registerCompartir({ win: () => null, load: () => guardado, cambiar: (c) => { guardado = { compartir: { ...guardado.compartir as object, ...c.compartir as object } }; guardadas++ }, version: () => VERSION })
siCambiaCompartir(() => { segundoPlano++ })
const pedir = (canal: string, ...a: unknown[]) => m.canales.get(canal)!({}, ...a) as Promise<EstadoCompartir>

beforeEach(async () => { guardado = { compartir: { carpeta: musica } }; srv.estado = 'apagado'; srv.motor = null; await pedir('napia:compartir'); m.lecturas = 0; guardadas = 0; segundoPlano = 0 })
afterEach(() => { vi.useRealTimers(); ponerIdioma('es') })

describe('un cambio de límites, en el programa', () => {
  it('treinta pasos de la flechita: guarda cada valor, pero no vuelve a leer la base de PAILA ni toca el arranque con Windows', async () => {
    let e: EstadoCompartir | null = null
    for (let v = 550; v <= 2000; v += 50) e = await pedir('napia:ajustarCompartir', { velocidadKib: v })
    expect(m.lecturas).toBe(0)
    expect(segundoPlano).toBe(0)
    expect(guardado).toMatchObject({ compartir: { carpeta: musica, velocidadKib: 2000 } })
    // contesta completo, como siempre: lo nuevo y lo que ya sabía
    expect(e).toMatchObject({ carpeta: musica, velocidadKib: 2000, subidas: 2, temas: 1, existe: true, puede: true })
    expect(await pedir('napia:compartir')).toMatchObject({ velocidadKib: 2000, temas: 1 })
  })
  it('lo mismo otra vez no se guarda de nuevo; «al prender la compu» sí avisa al segundo plano, una vez', async () => {
    await pedir('napia:ajustarCompartir', { subidas: 3 }); await pedir('napia:ajustarCompartir', { subidas: 3 })
    expect(guardadas).toBe(1)
    expect(await pedir('napia:ajustarCompartir', { alPrender: true })).toMatchObject({ alPrender: true, subidas: 3 })
    expect(segundoPlano).toBe(1)
  })
  it('con la conexión ya prendida dice que lo nuevo todavía no vale; con los límites de antes, o sin conexión, no', async () => {
    expect((await pedir('napia:ajustarCompartir', { subidas: 3 })).porAplicar).toBe(false)
    srv.motor = motorDe('sockseek.exe', null, { version: VERSION }); srv.estado = 'listo'
    expect(await pedir('napia:compartir')).toMatchObject({ conectada: true, porAplicar: false })
    expect((await pedir('napia:ajustarCompartir', { subidas: 5 })).porAplicar).toBe(true)
    expect((await pedir('napia:compartir')).porAplicar).toBe(true)
    expect((await pedir('napia:ajustarCompartir', { subidas: 3 })).porAplicar).toBe(false)
  })
})

describe('los cambios seguidos se juntan en uno', () => {
  type C = { subidas: number; velocidadKib: number }
  /** Un programa lento: cada pedido contesta cuando el test lo dice. */
  const armar = () => {
    const pedidos: { c: Partial<C>; ok: () => void; mal: () => void }[] = [], llegaron: Partial<C>[] = []
    const j = new JuntaCambios<C, Partial<C>>((c) => new Promise((r, x) => pedidos.push({ c, ok: () => r(c), mal: () => x(new Error('no')) })), (r) => llegaron.push(r), () => {})
    return { j, pedidos, llegaron }
  }
  const seguir = () => vi.advanceTimersByTimeAsync(0)

  it('34 clics seguidos: un solo pedido con lo último; mientras tanto se ve lo elegido', async () => {
    vi.useFakeTimers()
    const { j, pedidos, llegaron } = armar()
    expect(j.fase).toBe('quieto')
    for (let i = 1; i <= 34; i++) { j.pedir({ velocidadKib: 500 + i * 50 }); vi.advanceTimersByTime(100) }
    expect(pedidos).toHaveLength(0)
    expect([j.fase, j.borrador]).toEqual(['guardando', { velocidadKib: 2200 }])
    vi.advanceTimersByTime(QUIETO_MS)
    expect(pedidos.map((p) => p.c)).toEqual([{ velocidadKib: 2200 }])
    pedidos[0].ok(); await seguir()
    expect([j.fase, j.borrador, llegaron]).toEqual(['guardado', {}, [{ velocidadKib: 2200 }]])
  })
  it('lo que tocás mientras guarda no lo pisa la respuesta vieja, sale después y nunca hay dos pedidos a la vez', async () => {
    vi.useFakeTimers()
    const { j, pedidos } = armar()
    j.pedir({ velocidadKib: 600 }); vi.advanceTimersByTime(QUIETO_MS)
    j.pedir({ velocidadKib: 700 }); j.pedir({ subidas: 4 }); vi.advanceTimersByTime(QUIETO_MS * 3)
    expect(pedidos).toHaveLength(1)
    pedidos[0].ok(); await seguir()
    expect(j.borrador).toEqual({ velocidadKib: 700, subidas: 4 })
    expect(j.fase).toBe('guardando')
    expect(pedidos.map((p) => p.c)).toEqual([{ velocidadKib: 600 }, { velocidadKib: 700, subidas: 4 }])
    pedidos[1].mal(); await seguir()
    expect([j.fase, j.borrador]).toEqual(['fallo', {}])
  })
  it('salir de la pantalla guarda ya lo último', () => {
    vi.useFakeTimers()
    const { j, pedidos } = armar()
    j.pedir({ subidas: 7 }); j.ya()
    expect(pedidos.map((p) => p.c)).toEqual([{ subidas: 7 }])
    vi.advanceTimersByTime(QUIETO_MS * 2); j.ya()
    expect(pedidos).toHaveLength(1)
  })
  it('la ventana se cierra: sale en el momento, también con otro pedido en viaje', () => {
    vi.useFakeTimers()
    const { j, pedidos } = armar()
    j.pedir({ velocidadKib: 600 }); j.soltar()
    expect(pedidos.map((p) => p.c)).toEqual([{ velocidadKib: 600 }])
    j.pedir({ subidas: 1 }); j.ya(); j.pedir({ subidas: 2 }); j.soltar(); j.soltar()
    vi.advanceTimersByTime(QUIETO_MS * 2)
    expect(pedidos.map((p) => p.c)).toEqual([{ velocidadKib: 600 }, { subidas: 1 }, { subidas: 2 }])
  })
  it('un número a medio escribir no se guarda (antes, al borrar para escribir otro, la casilla saltaba a 50)', () => {
    expect(['', '1', '15', '150', '1500', 'x', '200000'].map((t) => numeroListo(t, 50, 100_000))).toEqual([null, null, null, 150, 1500, null, null])
  })
})

it('la pantalla dice que está guardando, que guardó y cuándo empieza a valer, en los dos idiomas', () => {
  const dice = (fase: Parameters<typeof EstadoCambios>[0]['fase'], porAplicar = false) => renderToStaticMarkup(<EstadoCambios fase={fase} porAplicar={porAplicar} />).replace(/<[^>]+>/g, '')
  expect([dice('quieto'), dice('guardando', true), dice('guardado')]).toEqual(['', 'Guardando…', 'Guardado.'])
  expect(dice('guardado', true)).toBe('Guardado. Empieza a valer cuando NAPIA se vuelva a conectar: en la próxima bajada o al cerrar la ventana.')
  ponerIdioma('en')
  expect(dice('guardado', true)).toBe('Saved. It takes effect when NAPIA reconnects: on the next download or when you close the window.')
})
