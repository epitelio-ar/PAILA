// El proceso principal de la alta fidelidad (electron/bitperfect.ts): lo que tiene que pasar en orden. Cargar, soltar el archivo para
// cambiarlo y volver a ponerlo van de a uno, y cada final que avisa mpv se lee sabiendo de qué pedido era lo puesto. Y los carteles de
// la salida que falla: todos dicen qué pasó y cómo sigue. Al final, la carga de punta a punta: de la pantalla (`MpvMotor`) por el puente
// (preload-llevar.ts) hasta mpv, con su lugar y su pausa. Mpv es de mentira (tests/mpv-de-mentira.ts). Vecinos:
// tests/bitperfect-fallas.test.ts y tests/bitperfect-avisos.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcRenderer } from 'electron'
import type { BitPerfectEvent } from '@paila/shared/types'

vi.mock('electron', () => ({ app: { isPackaged: false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { canales.set(canal, fn) } }))
vi.mock('@paila/core/mpv', async (real) => {
  const m = await import('./mpv-de-mentira')
  return { ...(await real<typeof import('@paila/core/mpv')>()), listDevicesLuego: m.listDevicesLuego, Mpv: m.MpvDeMentira }
})
const canales = new Map<string, (...a: unknown[]) => unknown>()

import { registerBitPerfect } from '../apps/paila/electron/bitperfect'
import { llevarPreload } from '../apps/paila/electron/preload-llevar'
import { MpvMotor } from '../apps/paila/ui/src/bitperfect'
import { deCero, fin, lento, mpv, pausas, pide, prop, tick } from './mpv-de-mentira'

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const pasa = (ms: number) => vi.advanceTimersByTime(ms)
/** Que corra todo lo que quedó esperando su turno. */
const asentar = async () => { for (let i = 0; i < 30; i++) await tick() }

let mandado: BitPerfectEvent[]
let ctx: { soltarReproductor?: () => Promise<unknown> }
const cargar = (...a: unknown[]) => canales.get('bp:load')!(pide, ...a) as Promise<void>
const soltar = () => ctx.soltarReproductor!() as Promise<null | (() => Promise<void>)>
const cargas = () => mpv.pedidos.filter((p) => p[0] === 'loadfile')
const existe = new Map<number, string>()
// PAILA recién abierta, con el tema 1 sonando por el aparato «dac»
beforeEach(async () => {
  mandado = []; canales.clear(); deCero(); existe.clear()
  ctx = { win: () => ({ webContents: { send: (_c: string, e: BitPerfectEvent) => mandado.push(e) } }), lib: { trackPath: (id: number) => existe.get(id) ?? __filename } } as never
  process.env.PAILA_MPV = __filename
  registerBitPerfect(ctx as never)
  await cargar(1, 'dac')
  mpv.aviso!({ event: 'file-loaded' }); prop('time-pos', 3); mpv.aviso!({ event: 'playback-restart' }); prop('core-idle', false); await tick()
  mandado = []; mpv.pedidos = []
})
afterEach(() => { delete process.env.PAILA_MPV })

describe('de a uno y en orden', () => {
  it('mientras mpv contesta una carga se pide otro tema: lo puesto es del pedido viejo, y si falla no se avisa (la pantalla ya está en el otro)', async () => {
    // mpv contesta la carga del tema 2 y, en el mismo paquete, avisa que no lo pudo leer; justo ahí la persona pide el tema 3
    mpv.alCargar = () => { mpv.alCargar = null; mpv.aviso!({ event: 'end-file', reason: 'error', file_error: 'loading failed', playlist_entry_id: mpv.entrada }); void cargar(3, 'dac') }
    await cargar(2, 'dac'); await asentar()
    expect(mandado.filter((e) => e.type === 'error')).toEqual([]) // antes: «error», y el reproductor pasaba de largo el tema 3
    expect(cargas().length).toBe(2)
    mandado = []
    await fin('error', 'loading failed') // el que falla ahora es el 3, que es lo que la pantalla tiene puesto
    expect(mandado).toEqual([{ type: 'error', message: 'loading failed' }])
  })
  it('mpv no pudo abrir con otro aparato y se vuelve al de antes: lo abre de nuevo, no da por abierto el que ya no corre', async () => {
    mpv.abre = Promise.reject(new Error('no abrió')); mpv.abre.catch(() => {})
    await cargar(2, 'otro-dac').catch(() => {}) // cambiar de aparato cierra el mpv que había, y el nuevo no llega a abrir
    mpv.abre = null; mpv.pedidos = []
    await cargar(3, 'dac')
    expect([mpv.corre, cargas().length]).toEqual([true, 1])
  })
  it('mpv está abriendo para un tema y se pide otro: el primero no llega a ponerse', async () => {
    await canales.get('bp:stop')!(null); mpv.pedidos = []
    const abrir = lento(), uno = cargar(2, 'dac')
    await asentar() // el tema 2 ya espera a mpv
    const dos = cargar(3, 'dac')
    abrir(); await uno; await dos
    expect(cargas().length).toBe(1)
    expect(mpv.aperturas).toBe(2)
  })
  it('un tema que mpv no pudo leer ya no está puesto: al cambiar archivos no hay nada que soltar, ni se lo vuelve a cargar a espaldas de la pantalla', async () => {
    await fin('error', 'loading failed'); mpv.pedidos = []
    expect(await soltar()).toBeNull()
    expect(mpv.pedidos).toEqual([])
  })
  it('un salto pedido con el archivo suelto no se le manda a mpv, que no tiene nada cargado (lo rechazaría y se perdería): espera, y el tema vuelve ahí', async () => {
    const volver = (await soltar())!
    mpv.pedidos = []
    canales.get('bp:seek')!(null, 40); pasa(2000); await asentar()
    expect(mpv.pedidos).toEqual([])
    await volver()
    expect(mpv.pedidos).toEqual([['loadfile', __filename, 'replace', -1, 'start=40']])
  })
  it('soltar el archivo espera a la carga que está en curso: suelta el tema que se estaba poniendo (si no, mpv lo dejaba tomado y no se podía cambiar)', async () => {
    await canales.get('bp:stop')!(null); mpv.pedidos = []
    const abrir = lento(), carga = cargar(2, 'dac')
    await asentar()
    const suelta = soltar() // llega con mpv todavía abriendo
    abrir(); await carga
    expect(await suelta).not.toBeNull()
    expect(mpv.pedidos.filter((p) => p[0] === 'loadfile' || p[0] === 'stop').map((p) => p[0])).toEqual(['loadfile', 'stop'])
  })
  it('apagada la alta fidelidad no queda ningún tema puesto: prendida de nuevo, mientras nada haya cargado no hay nada que soltar', async () => {
    await canales.get('bp:stop')!(null); mpv.pedidos = []
    const abrir = lento(), uno = cargar(2, 'dac')
    await asentar()
    const suelta = soltar(), dos = cargar(3, 'dac') // el tema 3 deja viejo al 2, que no llega a ponerse; soltar tiene su turno entre los dos
    abrir(); await uno
    expect(await suelta).toBeNull() // mpv ya abrió, pero el tema de antes de apagar no está puesto
    await dos
    expect(mpv.pedidos.filter((p) => p[0] === 'stop')).toEqual([])
  })
  it('volver a poner el archivo espera su turno: si en el medio se pidió otro tema, ya no se pone el viejo', async () => {
    const volver = (await soltar())!
    mpv.pedidos = []
    const carga = cargar(3, 'dac'), vuelve = volver() // los dos casi juntos: primero la carga
    await carga; await vuelve
    expect(cargas().length).toBe(1) // antes de la fila: dos, el tema viejo primero
  })
  it('el tema que se volvió a poner después de cambiarle el archivo termina: avisa su final (es otra entrada para mpv)', async () => {
    const volver = (await soltar())!
    await fin('stop'); await volver()
    mandado = []
    await fin('eof')
    expect(mandado).toEqual([{ type: 'ended' }]) // sin anotar la entrada nueva, ese final no era de nadie y la lista se quedaba ahí
  })
})

describe('los carteles de la salida que falla dicen qué pasó y cómo sigue', () => {
  const COMO_SIGUE = /Quedó apagada por ahora y PAILA sigue por la salida normal\. Se prende de nuevo en «Salida de audio», y al abrir PAILA otra vez vuelve sola\.$/
  const falla = async (p: Promise<unknown>) => (await p.then(() => null, (e: Error) => e.message)) ?? 'no falló'
  it('el aparato no se pudo usar, o mpv se cerró solo', async () => {
    await fin('error', 'audio output initialization failed')
    mpv.corre = false; mpv.salio!(1); await tick()
    expect(mandado.map((e) => e.type)).toEqual(['lost', 'lost'])
    for (const e of mandado) expect((e as { message: string }).message).toMatch(COMO_SIGUE)
    expect((mandado[0] as { message: string }).message).toMatch(/^La alta fidelidad no pudo usar el aparato \(¿se desconectó o lo usa otro programa\?\)\. /)
    expect((mandado[1] as { message: string }).message).toMatch(/^La alta fidelidad se cortó \(¿se desconectó el aparato\?\)\. /)
  })
  it('el aparato elegido no está conectado', async () => {
    await canales.get('bp:stop')!(null)
    const m = await falla(cargar(2, 'un-dac-que-no-esta'))
    expect(m).toMatch(/^El aparato elegido para la alta fidelidad no está conectado\. /)
    expect(m).toMatch(COMO_SIGUE)
  })
  it('mpv no pudo mirar los aparatos: dice que no anduvo y por qué, no que el aparato está desconectado', async () => {
    await canales.get('bp:stop')!(null)
    mpv.noMira = 'mpv no contestó'
    const m = await falla(cargar(2, 'dac'))
    expect(m).toMatch(/^La alta fidelidad no anduvo \(mpv no contestó\)\. /)
    expect(m).toMatch(COMO_SIGUE)
  })
  it('la lista para la pantalla: si mpv no pudo mirar, falla (no dice que no hay aparatos) y la próxima vez prueba de nuevo; dos pedidos juntos miran una vez', async () => {
    const info = () => canales.get('bp:info')!(null) as Promise<{ devices: { id: string }[] }>
    mpv.noMira = 'mpv no contestó'
    await expect(info()).rejects.toThrow('mpv no contestó')
    mpv.noMira = null; mpv.miradas = 0
    const [a, b] = await Promise.all([info(), info()])
    expect([a.devices.map((d) => d.id), b.devices.length, mpv.miradas]).toEqual([['dac', 'otro-dac'], 2, 1])
  })
  it('cualquier otra cosa que impida cargar (mpv no contesta): lo mismo, con lo que dijo mpv', async () => {
    mpv.alCargar = () => { throw new Error('mpv no contestó') }
    const m = await falla(cargar(2, 'dac'))
    expect(m).toMatch(/^La alta fidelidad no anduvo \(mpv no contestó\)\. /)
    expect(m).toMatch(COMO_SIGUE)
  })
  it('falta mpv: no promete una casilla que sin mpv no está', async () => {
    await canales.get('bp:stop')!(null)
    process.env.PAILA_MPV = `${__filename}.no-esta`
    registerBitPerfect(ctx as never)
    const m = await falla(cargar(2, 'dac'))
    expect(m).toBe('Falta mpv (esta copia de PAILA no lo trae): la alta fidelidad no puede andar y PAILA sigue por la salida normal.')
  })
})

describe('la pantalla que cargó el tema se va (mpv suena para ella: la que viene arranca de cero, sin tema)', () => {
  for (const [que, aviso] of [['se recarga (cambiar el idioma) o pasa a otra página', 'did-navigate'], ['se cae', 'render-process-gone']] as const) {
    it(`${que}: mpv se para (antes seguía sonando sin nadie que lo maneje), lo que avise tarde no cuenta, y la pantalla nueva carga como siempre`, async () => {
      pide.sender.emit(aviso); await asentar()
      expect([mpv.corre, mpv.cierres]).toEqual([false, 1])
      await fin('eof') // el final del tema que sonaba, avisado tarde: no hay a quién decirle «pasá al que sigue»
      expect(mandado).toEqual([])
      await cargar(2, 'dac')
      expect([mpv.corre, cargas().length]).toEqual([true, 1])
    })
  }
  it('una carga que esperaba a mpv cuando la pantalla se fue no llega a sonar', async () => {
    await canales.get('bp:stop')!(null); mpv.pedidos = []
    const abrir = lento(), carga = cargar(2, 'dac')
    await asentar()
    pide.sender.emit('did-navigate'); abrir(); await carga.catch(() => {}); await asentar()
    expect(cargas()).toEqual([])
  })
  it('se vigila a la pantalla desde su primera carga y una sola vez; abrir PAILA no pasa por acá (nadie cargó nada: no hay nada que parar)', async () => {
    await cargar(2, 'dac'); await cargar(3, 'dac')
    expect([pide.sender.listenerCount('did-navigate'), pide.sender.listenerCount('render-process-gone')]).toEqual([1, 1])
    deCero(); canales.clear(); registerBitPerfect(ctx as never) // PAILA recién abierta: su pantalla carga la página y todavía no pidió nada
    expect(pide.sender.eventNames()).toEqual([])
    expect(mpv.cierres).toBe(0)
  })
})

describe('de la pantalla a mpv, de punta a punta', () => {
  it('«Ver la grilla en grande»: el tema llega a mpv en su lugar y en pausa (el puente pasa los cuatro datos)', async () => {
    const ipc = { invoke: async (canal: string, ...a: unknown[]) => canales.get(canal)!(pide, ...a), on: () => {}, removeListener: () => {} }
    vi.stubGlobal('window', { paila: llevarPreload(ipc as unknown as IpcRenderer) })
    new MpvMotor().load(7, 'dac', 1.5, true)
    await asentar()
    expect(cargas()).toEqual([['loadfile', __filename, 'replace', -1, 'start=1.5']])
    expect(pausas()).toEqual([true, true]) // antes de cargarlo y al final: no llega a sonar
  })
  it('sin lugar ni pausa: desde el principio y sonando', async () => {
    const ipc = { invoke: async (canal: string, ...a: unknown[]) => canales.get(canal)!(pide, ...a), on: () => {}, removeListener: () => {} }
    vi.stubGlobal('window', { paila: llevarPreload(ipc as unknown as IpcRenderer) })
    new MpvMotor().load(7, 'dac')
    await asentar()
    expect([cargas(), pausas()]).toEqual([[['loadfile', __filename, 'replace']], [false]])
  })
})
