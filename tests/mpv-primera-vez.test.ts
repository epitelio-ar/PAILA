// Abrir, mirar los aparatos y cerrar mpv (25/12/2026; packages/core/mpv.ts). La primera vez que se abre una copia, macOS tarda en dejarla
// correr (20 s la de Intel en una Mac con procesador de Apple) y su canal de control aparece mucho después: PAILA la espera mientras siga
// viva, y corta apenas se cierra; en Windows, los ~8 s de siempre. Al cerrarlo, en Mac se le pide antes de cortarlo. Sin mpv, con el reloj
// y el sistema de mentira: corre igual en los dos.
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const f = vi.hoisted(() => ({ canalALos: Infinity, desde: 0, proc: null as null | (NodeJS.EventEmitter & { exitCode: number | null; signalCode: string | null }), topes: [] as unknown[], lista: [null, '', ''] as [null | object, string, string], haceCaso: true, cortes: [] as string[] }))
vi.mock('node:child_process', async (original) => ({
  ...await original<typeof import('node:child_process')>(),
  spawn: () => {
    const p = Object.assign(new EventEmitter(), { exitCode: null as number | null, signalCode: null as string | null, stdout: null, stderr: null, kill: (s = 'SIGTERM') => { f.cortes.push(s); p.signalCode = s; p.emit('exit', null); return true } })
    f.desde = Date.now(); f.proc = p
    return p
  },
  execFile: (_e: string, _a: string[], o: { timeout: number }, listo: (...r: typeof f.lista) => void) => { f.topes.push(o.timeout); listo(...f.lista) },
}))
vi.mock('node:net', async (original) => {
  const net = await original<typeof import('node:net')>()
  const connect = () => {
    const s = Object.assign(new EventEmitter(), { setEncoding: () => s, destroy: () => {}, resume: () => s, write: (d: string) => { if (f.haceCaso && d.includes('quit')) setTimeout(() => { f.proc!.exitCode = 0; f.proc!.emit('exit', 0) }, 100); return true } })
    queueMicrotask(() => (Date.now() - f.desde >= f.canalALos ? s.emit('connect') : s.emit('error', new Error('ENOENT'))))
    return s
  }
  return { ...net, default: { ...net, connect } }
})
const { Mpv, listDevicesLuego } = await import('@paila/core/mpv')

const deVerdad = process.platform
const sistema = (p: string) => Object.defineProperty(process, 'platform', { value: p })
beforeEach(() => { vi.useFakeTimers(); Object.assign(f, { canalALos: Infinity, proc: null, topes: [], lista: [null, '', ''], haceCaso: true, cortes: [] }) })
afterEach(() => { sistema(deVerdad); vi.useRealTimers() })

/** Abre mpv en ese sistema y dice cómo terminó y a los cuántos ms. */
async function abrir(donde: string, antes?: () => void) {
  sistema(donde)
  const t0 = Date.now(), m = new Mpv('mpv', () => {}, () => {}), r = { que: 'esperando', ms: 0 }
  const fin = (que: string) => { r.que = que; r.ms = Date.now() - t0 }
  void m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' }).then(() => fin('abrió'), (e: Error) => fin(e.message))
  await vi.advanceTimersByTimeAsync(3000); antes?.(); await vi.advanceTimersByTimeAsync(67_000)
  return { ...r, vivo: !!f.proc && f.proc.exitCode == null && f.proc.signalCode == null }
}

describe('la primera vez que se abre mpv', () => {
  it('en Mac, si el canal tarda 25 s, lo espera', async () => {
    f.canalALos = 25_000
    const r = await abrir('darwin')
    expect(r).toMatchObject({ que: 'abrió', vivo: true })
    expect(r.ms).toBeLessThan(25_200)
  })

  it('en Mac, si está colgado, al minuto se rinde y lo cierra', async () => {
    const r = await abrir('darwin')
    expect(r).toMatchObject({ que: 'mpv no abrió su canal de control', vivo: false })
    expect(r.ms).toBeGreaterThanOrEqual(60_000); expect(r.ms).toBeLessThan(60_200)
  })

  it.each([['con un error', { exitCode: 1 }], ['cortado desde afuera', { signalCode: 'SIGKILL' }]])('en Mac, si mpv se cierra (%s), no espera más', async (_c, como) => {
    const r = await abrir('darwin', () => { Object.assign(f.proc!, como); f.proc!.emit('exit', null) })
    expect(r.que).toMatch(/^mpv no arrancó/)
    expect(r.ms).toBeLessThan(3200)
  })

  it('en Windows, los 100 intentos de siempre', async () => {
    const r = await abrir('win32')
    expect(r).toMatchObject({ que: 'mpv no abrió su canal de control', vivo: false })
    expect(r.ms).toBe(5000)
  })

  it('la lista de aparatos espera lo mismo en Mac, y en Windows lo de siempre', async () => {
    for (const s of ['darwin', 'win32']) { sistema(s); await listDevicesLuego(process.execPath) }
    expect(f.topes).toEqual([60_000, 15_000])
  })
})

describe('los aparatos que ve mpv', () => {
  const uno = "  'coreaudio/dac' (DAC)\n"
  it('contestó y no hay ninguno: vacío', async () => {
    f.lista = [null, 'List of detected audio devices:\n', '']
    expect(await listDevicesLuego(process.execPath)).toEqual([])
  })
  it.each([
    ['se cumplió el tope', { killed: true, signal: 'SIGTERM' }, '', 'mpv no contestó'],
    ['se cumplió el tope con la lista a medias', { killed: true, signal: 'SIGTERM' }, uno, 'mpv no contestó'],
    ['se cerró con un error', { code: 1 }, 'falta una biblioteca\n', 'mpv no pudo mirar los aparatos de sonido: falta una biblioteca'],
    ['lo cortaron desde afuera', { killed: false, signal: 'SIGKILL' }, uno, 'mpv no pudo mirar los aparatos de sonido: '],
    ['no se pudo abrir', { code: 'EACCES' }, '', 'mpv no pudo mirar los aparatos de sonido: EACCES'],
  ])('%s: falla con el motivo, no dice que no hay aparatos', async (_c, e, dijo, motivo) => {
    f.lista = [e, dijo, '']
    await expect(listDevicesLuego(process.execPath)).rejects.toThrow(motivo)
  })
  it('con la lista entera, el código con que se cierra no importa', async () => {
    f.lista = [{ code: 1 }, uno, '']
    expect(await listDevicesLuego(process.execPath)).toEqual([{ id: 'coreaudio_exclusive/dac', label: 'DAC' }])
  })
})

describe('cerrar mpv', () => {
  /** Lo abre, lo cierra y dice cuánto tardó y cómo se fue. `hacer` corre apenas se pidió el cierre. */
  const cerrar = async (donde: string, hacer?: (m: InstanceType<typeof Mpv>) => void) => {
    sistema(donde); f.canalALos = 0
    const m = new Mpv('mpv', () => {}, () => {}), abre = m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' })
    await vi.advanceTimersByTimeAsync(60); await abre
    const t0 = Date.now(); let ms = -1
    void m.stop().then(() => { ms = Date.now() - t0 }); hacer?.(m)
    await vi.advanceTimersByTimeAsync(5000)
    return { ms, cortes: f.cortes }
  }
  it('en Mac se le pide y no se lo corta (así devuelve la frecuencia que tenía el aparato)', async () => {
    expect(await cerrar('darwin')).toEqual({ ms: 100, cortes: [] })
  })
  it('en Mac, si no hace caso, a los 1,5 s se lo corta', async () => {
    f.haceCaso = false
    expect(await cerrar('darwin')).toEqual({ ms: 1500, cortes: ['SIGKILL'] })
  })
  it('en Mac, si PAILA termina mientras tanto, lo corta antes de irse: no queda suelto', async () => {
    f.haceCaso = false
    const antes = process.listeners('exit')
    const r = await cerrar('darwin', () => { for (const g of process.listeners('exit')) if (!antes.includes(g)) (g as () => void)() })
    expect(r).toEqual({ ms: 0, cortes: ['SIGKILL'] })
    expect(process.listeners('exit')).toEqual(antes)
  })
  it('en Mac, el que sigue no se abre hasta que el anterior se fue', async () => {
    let otro: unknown
    await cerrar('darwin', (m) => { const viejo = f.proc!; void m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' }); setTimeout(() => { otro = f.proc === viejo ? 'esperó' : 'se abrió encima' }, 99) })
    expect(otro).toBe('esperó')
    expect(f.proc!.exitCode).toBeNull()
  })
  it('todavía abriendo (sin canal): se lo corta y termina', async () => {
    sistema('darwin')
    const m = new Mpv('mpv', () => {}, () => {}), abre = m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' }).catch((e: Error) => e.message)
    await vi.advanceTimersByTimeAsync(500)
    await m.stop(); await vi.advanceTimersByTimeAsync(100)
    expect([f.cortes, await abre]).toEqual([['SIGTERM'], expect.stringMatching(/^mpv no arrancó/)])
  })
  it('si lo cierran justo mientras se conecta, no queda un canal de un mpv que ya no está: abrir falla y el pedido siguiente no espera', async () => {
    for (const donde of ['darwin', 'win32']) {
      sistema(donde); f.canalALos = 0
      const m = new Mpv('mpv', () => {}, () => {}), abre = m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' }).catch((e: Error) => e.message)
      while (!f.proc || f.proc.signalCode) await Promise.resolve() // recién abierto, con la conexión en camino
      const cierra = m.stop()
      await vi.advanceTimersByTimeAsync(100); await cierra
      expect(await abre).toMatch(/^mpv no arrancó/)
      await expect(m.command('loadfile', 'x')).rejects.toThrow('mpv no está corriendo')
      f.proc = null
    }
  })
  it('si no abrió nunca su canal, su cierre no se avisa además como un corte', async () => {
    sistema('win32')
    let avisos = 0
    const m = new Mpv('mpv', () => {}, () => { avisos++ }), abre = m.start('auto', { ao: 'null', pipe: 'canal-de-prueba' }).catch((e: Error) => e.message)
    await vi.advanceTimersByTimeAsync(7000)
    expect([await abre, avisos, f.cortes]).toEqual(['mpv no abrió su canal de control', 0, ['SIGTERM']])
  })
  it('en Windows se lo corta como siempre', async () => {
    expect(await cerrar('win32')).toEqual({ ms: 0, cortes: ['SIGTERM'] })
  })
})
