// El proceso principal de la alta fidelidad (electron/bitperfect.ts) cuando algo no sale (E212): que una falla de la salida (el aparato
// que desaparece, mpv que se cierra) no se tome por una del archivo ni al revés; cargar un tema en un lugar y en pausa; cargas una
// atrás de otra; de qué tema es un final que avisa mpv; y los saltos mientras PAILA soltó el archivo o con mpv cerrado. Mpv es de mentira
// (tests/mpv-de-mentira.ts); con el de verdad: tests/bitperfect-mpv.test.ts. Los avisos de siempre: tests/bitperfect-avisos.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitPerfectEvent } from '@paila/shared/types'

vi.mock('electron', () => ({ app: { isPackaged: false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { canales.set(canal, fn) } }))
vi.mock('@paila/core/mpv', async (real) => {
  const m = await import('./mpv-de-mentira')
  return { ...(await real<typeof import('@paila/core/mpv')>()), listDevicesLuego: m.listDevicesLuego, Mpv: m.MpvDeMentira }
})
const canales = new Map<string, (...a: unknown[]) => unknown>()

import { registerBitPerfect } from '../apps/paila/electron/bitperfect'
import { deCero, fin, lento, mpv, pausas, pide, prop, tick } from './mpv-de-mentira'

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers() })
const pasa = (ms: number) => vi.advanceTimersByTime(ms)

describe('alta fidelidad: fallas, cargas y finales', () => {
  let mandado: BitPerfectEvent[]
  let ctx: { soltarReproductor?: () => Promise<unknown> }
  const cargar = (...a: unknown[]) => canales.get('bp:load')!(pide, ...a) as Promise<void>
  const soltar = async () => await ctx.soltarReproductor!() as null | (() => Promise<void>)
  const faltan = new Set<number>()
  // PAILA recién abierta, con el tema 1 sonando por el aparato «dac»
  beforeEach(async () => {
    mandado = []; canales.clear(); faltan.clear(); deCero()
    ctx = { win: () => ({ webContents: { send: (_c: string, e: BitPerfectEvent) => mandado.push(e) } }), lib: { trackPath: (id: number) => (faltan.has(id) ? null : __filename) } } as never
    process.env.PAILA_MPV = __filename
    registerBitPerfect(ctx as never)
    await cargar(1, 'dac')
    prop('time-pos', 0); mpv.aviso!({ event: 'playback-restart' }); prop('core-idle', false)
  })
  afterEach(() => { delete process.env.PAILA_MPV })

  it('el aparato desaparece (mpv no se cierra: corta el tema con un error de la salida): no es culpa del archivo. Avisa que se perdió la salida, cierra mpv y la carga que sigue lo abre de nuevo', async () => {
    mandado = []
    await fin('error', 'audio output initialization failed')
    expect(mandado).toEqual([{ type: 'lost', message: expect.stringContaining('no pudo usar el aparato') }]) // antes: «error», y pasaba al tema siguiente, que fallaba igual
    await tick()
    expect(mpv.corre).toBe(false)
    await cargar(1, 'dac')
    expect(mpv.aperturas).toBe(2)
  })
  it('un archivo que mpv no puede leer sí es una falla del tema: se avisa como error y la alta fidelidad sigue', async () => {
    mandado = []
    await fin('error', 'unrecognized file format')
    expect(mandado).toEqual([{ type: 'error', message: 'unrecognized file format' }])
    expect(mpv.corre).toBe(true)
  })
  it('el archivo no está: es una falla del tema (antes apagaba la alta fidelidad); lo que sonaba se corta y mpv queda sin nada', async () => {
    mandado = []; mpv.pedidos = []; faltan.add(2)
    await cargar(2, 'dac')
    expect(mandado).toEqual([{ type: 'error', message: expect.stringContaining('El archivo no está') }])
    expect(mpv.pedidos).toEqual([['stop']])
    expect(await soltar()).toBeNull()
  })
  it('carga en un lugar y en pausa («Ver la grilla en grande»): primero la pausa, para que no se oiga el arranque', async () => {
    mpv.pedidos = []
    await cargar(2, 'dac', 1.5, true)
    expect(mpv.pedidos).toEqual([['set_property', 'pause', true], ['loadfile', __filename, 'replace', -1, 'start=1.5'], ['set_property', 'pause', true]])
  })
  it('la pausa pedida mientras mpv abre vale: el tema queda cargado en pausa (antes se perdía y arrancaba igual)', async () => {
    const abrir = lento(), carga = cargar(2, 'otro-dac')
    await tick(); await tick()
    canales.get('bp:pause')!(null, true)
    abrir(); await carga
    expect(pausas().at(-1)).toBe(true)
  })
  it('dos cargas seguidas mientras mpv abre: mpv abre una sola vez, suena solo la última y ninguna falla', async () => {
    const abrir = lento(); mpv.pedidos = []
    const a = cargar(1, 'otro-dac', 10), b = cargar(2, 'otro-dac', 20)
    abrir(); await Promise.all([a, b])
    expect(mpv.pedidos.filter((p) => p[0] === 'loadfile').map((p) => p[4])).toEqual(['start=20'])
    expect(mpv.aperturas).toBe(2) // la del principio y esta
  })
  it('apagar la alta fidelidad mientras un tema carga no avisa ninguna falla', async () => {
    const abrir = lento(), carga = cargar(2, 'otro-dac')
    await tick(); await tick(); mandado = []
    await canales.get('bp:stop')!(null)
    abrir()
    await expect(carga).resolves.toBeUndefined()
    expect(mandado).toEqual([])
  })
  it('el tema anterior termina justo cuando se pide otro: ese final no cuenta (pasaba de largo el nuevo)', async () => {
    const abrir = lento(), carga = cargar(2, 'otro-dac'); mandado = []
    await fin('eof'); abrir(); await carga
    expect(mandado.some((e) => e.type === 'ended')).toBe(false)
    await fin('eof')
    expect(mandado.at(-1)).toEqual({ type: 'ended' })
  })
  it('el final del tema anterior llega cuando el nuevo ya está cargado: tampoco cuenta (mpv dice de cuál habla)', async () => {
    await cargar(2, 'dac'); mandado = []
    await fin('eof', undefined, 1)
    expect(mandado).toEqual([])
  })
  it('mpv se cierra solo (se colgó, o lo cerraron desde afuera): avisa que la alta fidelidad se cortó, y la carga que sigue lo abre de nuevo', async () => {
    mandado = []
    mpv.corre = false; mpv.salio!(1); await tick()
    expect(mandado).toEqual([{ type: 'lost', message: expect.stringContaining('se cortó') }])
    await cargar(1, 'dac')
    expect(mpv.aperturas).toBe(2)
  })
  it('se pide un tema que no está y enseguida otro: la falla del primero no se avisa (la pantalla ya está en el otro) ni corta nada', async () => {
    mandado = []; mpv.pedidos = []; faltan.add(2)
    await Promise.all([cargar(2, 'dac'), cargar(1, 'dac', 7)])
    expect(mandado.filter((e) => e.type === 'error')).toEqual([])
    expect(mpv.pedidos.map((p) => p[0])).toEqual(['loadfile', 'set_property'])
  })
  it('se pide un tema que no está justo cuando termina el anterior: se avisa la falla del pedido y ese final no cuenta (pasaba de largo dos temas)', async () => {
    mandado = []; faltan.add(2)
    const carga = cargar(2, 'dac')
    await fin('eof'); await carga; await tick(); await tick()
    expect(mandado.map((e) => e.type)).toEqual(['error'])
  })
  it.each([
    ['no se pudo leer', 'unrecognized file format', { type: 'error', message: 'unrecognized file format' }],
    ['no pudo abrir el aparato', 'audio output initialization failed', { type: 'lost', message: expect.stringContaining('no pudo usar el aparato') }],
  ])('mpv contesta la carga y en el mismo paquete avisa que %s: el aviso no se pierde (con PAILA ocupada se juntan)', async (_que, file_error, aviso) => {
    mandado = []
    mpv.alCargar = () => mpv.aviso!({ event: 'end-file', reason: 'error', file_error, playlist_entry_id: mpv.entrada })
    await cargar(2, 'dac'); await tick(); await tick()
    expect(mandado).toEqual([aviso])
  })
  it('terminado el tema, mpv ya lo soltó: al cambiar archivos no hay nada que soltar ni que volver a cargar', async () => {
    await fin('eof'); mpv.pedidos = []
    expect(await soltar()).toBeNull()
    expect(mpv.pedidos).toEqual([])
  })
  it('un salto pedido mientras PAILA cambia archivos no se pierde: el tema vuelve en ese lugar, sin sonar antes en el viejo', async () => {
    mpv.aviso!({ event: 'file-loaded' }); prop('time-pos', 3); await tick()
    const volver = (await soltar())!
    await fin('stop'); canales.get('bp:seek')!(null, 40); pasa(500); mpv.pedidos = []
    await volver()
    expect(mpv.pedidos).toEqual([['loadfile', __filename, 'replace', -1, 'start=40']]) // antes: start=3
    mpv.aviso!({ event: 'file-loaded' }); pasa(500)
    expect(mpv.pedidos.length).toBe(1) // y no hace falta saltar de nuevo
  })
  it('un salto que mpv ya aceptó es el lugar del tema, aunque todavía no lo haya avisado', async () => {
    mpv.aviso!({ event: 'file-loaded' }); prop('time-pos', 3); await tick()
    canales.get('bp:seek')!(null, 40); pasa(100); await tick()
    expect(mpv.pedidos.at(-1)).toEqual(['seek', 40, 'absolute'])
    const volver = (await soltar())!
    mpv.pedidos = []; await volver()
    expect(mpv.pedidos[0][4]).toBe('start=40')
  })
  it('mpv se cerró solo y todavía no avisó: un salto pedido en ese instante no se le manda (lo rechazaría, dos veces) ni mueve el lugar', async () => {
    mpv.aviso!({ event: 'file-loaded' }); prop('time-pos', 3); await tick()
    mpv.corre = false
    canales.get('bp:seek')!(null, 40); pasa(100); await tick(); pasa(500); await tick()
    expect(mpv.rechazados).toEqual([])
    expect(await soltar()).toBeNull() // cerrado no hay nada que soltar
  })
})
