// Lo que el proceso principal (electron/bitperfect.ts) le avisa a la pantalla de lo que suena por mpv, y en qué orden le pide las cosas a
// mpv: pocos avisos y con la hora, si está en pausa, y que ningún salto se pierda ni llegue tarde. Mpv es de mentira. Lo que hace la
// pantalla con esos avisos: tests/reloj-mpv.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitPerfectEvent } from '@paila/shared/types'
import type { MpvEvent } from '@paila/core/mpv'

const mpv = vi.hoisted(() => ({ aviso: null as null | ((e: MpvEvent) => void), pedidos: [] as unknown[][] }))
vi.mock('electron', () => ({ app: { isPackaged: false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { canales.set(canal, fn) } }))
vi.mock('@paila/core/mpv', async (real) => ({
  ...(await real<typeof import('@paila/core/mpv')>()),
  listDevicesLuego: async () => [{ id: 'dac', label: 'DAC' }, { id: 'otro-dac', label: 'Otro' }],
  Mpv: class { running = false; constructor(_e: string, f: (e: MpvEvent) => void) { mpv.aviso = f } async start() { this.running = true } async stop() { this.running = false } async command(...a: unknown[]) { mpv.pedidos.push(a) } },
}))
const canales = new Map<string, (...a: unknown[]) => unknown>()

import { registerBitPerfect } from '../apps/paila/electron/bitperfect'

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] }) })
afterEach(() => { vi.useRealTimers() })
const pasa = (ms: number) => vi.advanceTimersByTime(ms)

describe('lo que manda el proceso principal', () => {
  const prop = (name: string, data: unknown) => mpv.aviso!({ event: 'property-change', name, data })
  const tick = () => Promise.resolve()
  let mandado: BitPerfectEvent[]
  let ctx: { soltarReproductor?: () => Promise<unknown> }
  const lugares = () => mandado.flatMap((e) => (e.type === 'time' ? [e.time] : []))
  beforeEach(async () => {
    mandado = []; mpv.pedidos = []; canales.clear()
    ctx = { win: () => ({ webContents: { send: (_c: string, e: BitPerfectEvent) => mandado.push(e) } }), lib: { trackPath: () => __filename } } as never
    process.env.PAILA_MPV = __filename
    registerBitPerfect(ctx as never)
    await canales.get('bp:load')!(null, 1, 'dac')
    prop('time-pos', 0); mpv.aviso!({ event: 'playback-restart' }); prop('core-idle', false)
  })
  afterEach(() => { delete process.env.PAILA_MPV })

  it('le pide a mpv que avise si está sonando de verdad (sin eso el reloj no arranca nunca)', async () => {
    await canales.get('bp:load')!(null, 1, 'otro-dac')
    expect(mpv.pedidos.filter((p) => p[0] === 'observe_property').map((p) => p[2])).toEqual(expect.arrayContaining(['time-pos', 'pause', 'core-idle']))
  })
  it('no manda más avisos que antes mientras suena, y cada uno dice a qué hora salió', async () => {
    await tick(); mandado = []
    for (let i = 1; i <= 100; i++) { prop('time-pos', i * 0.05); await tick() } // 5 s de avisos de mpv
    expect(lugares().length).toBeLessThanOrEqual(26)
    expect(mandado.every((e) => e.type === 'time' && e.at === Date.now())).toBe(true)
  })
  it('dice cuándo deja de sonar y, al seguir, avisa el lugar apenas lo sabe', async () => {
    prop('time-pos', 1); await tick(); mandado = []
    prop('pause', true); prop('core-idle', true); await tick()
    expect(mandado).toEqual([{ type: 'pause', paused: true }, { type: 'running', running: false, at: Date.now() }])
    prop('pause', false); prop('core-idle', false); mandado = []
    prop('time-pos', 1.05); await tick()
    expect(lugares()).toEqual([1.05])
  })
  it('si se juntaron varios avisos manda solo el último', async () => {
    await tick(); mandado = []
    for (const s of [0.3, 0.6, 0.9, 1.2]) prop('time-pos', s)
    await tick()
    expect(lugares()).toEqual([1.2])
  })
  it('soltar un tema recién cargado lo retoma desde donde se cargó, no desde el lugar del anterior', async () => {
    prop('time-pos', 80); await tick()
    await canales.get('bp:load')!(null, 2, 'dac', 7); mpv.pedidos = []
    await (await ctx.soltarReproductor!() as () => Promise<void>)()
    expect(mpv.pedidos.find((p) => p[0] === 'loadfile')?.[4]).toBe('start=7')
  })
  it('después de un salto corto para adelante no espera 0,2 s para avisar', async () => {
    prop('time-pos', 1); await tick(); mandado = []
    prop('time-pos', 1.1); mpv.aviso!({ event: 'playback-restart' }); await tick(); prop('time-pos', 1.15); await tick()
    expect(lugares()).toEqual([1.1, 1.15])
  })
  it('un salto pedido mientras mpv arranca espera a que el tema cargue (antes se perdía y la onda mostraba un lugar que no sonaba)', async () => {
    const carga = canales.get('bp:load')!(null, 2, 'otro-dac') as Promise<void>
    canales.get('bp:seek')!(null, 40); mpv.pedidos = []
    await carga
    pasa(500); expect(mpv.pedidos.some((p) => p[0] === 'seek')).toBe(false)
    mpv.aviso!({ event: 'file-loaded' }); pasa(500)
    expect(mpv.pedidos.filter((p) => p[0] === 'seek')).toEqual([['seek', 40, 'absolute']])
  })
  it('al terminar un salto dice si está en pausa', () => {
    prop('pause', true); mandado = []
    mpv.aviso!({ event: 'playback-restart' })
    expect(mandado[0]).toEqual({ type: 'playing', paused: true })
    prop('pause', false); mandado = []
    mpv.aviso!({ event: 'playback-restart' })
    expect(mandado[0]).toEqual({ type: 'playing', paused: false })
  })
  it('saltar en pausa y seguir enseguida: primero el salto (si no, se oía un instante del lugar viejo); pausar no lo apura', () => {
    canales.get('bp:pause')!(null, true); mpv.pedidos = []
    canales.get('bp:seek')!(null, 40); canales.get('bp:pause')!(null, true)
    expect(mpv.pedidos).toEqual([['set_property', 'pause', true]])
    mpv.pedidos = []; canales.get('bp:pause')!(null, false)
    expect(mpv.pedidos).toEqual([['seek', 40, 'absolute'], ['set_property', 'pause', false]])
    pasa(500)
    expect(mpv.pedidos.length).toBe(2) // el salto sale una sola vez
  })
  it('soltar el archivo para escribirlo y volver a ponerlo sigue desde lo último que dijo mpv (antes, hasta 0,2 s antes)', async () => {
    prop('time-pos', 3); await tick(); prop('time-pos', 3.19)
    const volver = await ctx.soltarReproductor!() as () => Promise<void>
    await volver()
    expect(mpv.pedidos.find((p) => p[0] === 'loadfile' && p.length > 3)?.[4]).toBe('start=3.19')
  })
  it.each([
    ['sonando', false, null, false], ['en pausa', true, null, true],
    ['frenado con la mano en la onda, que suelta en el medio', true, false, false], ['sonando, y en el medio lo pausan', false, true, true],
  ])('PAILA cambia archivos con el tema %s: al terminar queda como corresponde', async (_que, alEmpezar, enElMedio, alFinal) => {
    canales.get('bp:pause')!(null, alEmpezar); prop('pause', alEmpezar)
    const volver = await ctx.soltarReproductor!() as () => Promise<void>
    if (enElMedio != null) { canales.get('bp:pause')!(null, enElMedio); prop('pause', enElMedio) }
    await volver()
    expect(mpv.pedidos.filter((p) => p[0] === 'loadfile').length).toBe(2) // se cargó y se retomó
    // cómo queda mpv: la última pausa que le pidieron (la conserva al soltar y cargar: tests/mpv.test.ts)
    expect(mpv.pedidos.filter((p) => p[0] === 'set_property' && p[1] === 'pause').at(-1)![2]).toBe(alFinal)
  })
  it('PAILA cambia archivos y en el medio ponen otro tema: suena el nuevo, el de antes no vuelve', async () => {
    canales.get('bp:pause')!(null, true); prop('pause', true)
    const volver = await ctx.soltarReproductor!() as () => Promise<void>
    await canales.get('bp:load')!(null, 2, 'dac')
    const antes = mpv.pedidos.length
    await volver()
    expect(mpv.pedidos.length).toBe(antes)
    expect(mpv.pedidos.at(-1)).toEqual(['set_property', 'pause', false])
  })
})
