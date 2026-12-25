// El proceso principal de la alta fidelidad (electron/bitperfect.ts) con mpv de verdad, en salida nula: no suena nada ni se toma la
// placa. Lo que con un mpv de mentira (tests/bitperfect-avisos.test.ts) sería suponer: en qué orden avisa él, y cómo queda de verdad
// después de cada pedido. El aparato que desaparece se simula cambiándole la salida por una que no puede abrir (escribir a un archivo
// en una carpeta que no existe): mpv avisa lo mismo que cuando no puede abrir la placa. Sin mpv (apps/paila/recursos/mpv o PAILA_MPV),
// se saltea.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitPerfectEvent } from '@paila/shared/types'

const exe = process.env.PAILA_MPV ?? path.join(__dirname, '..', 'apps', 'paila', 'recursos', 'mpv', 'mpv.exe')
const suyo = vi.hoisted(() => ({ mpv: null as null | { running: boolean; command(...a: unknown[]): Promise<unknown> } }))
const canales = new Map<string, (...a: unknown[]) => unknown>()
vi.mock('electron', () => ({ app: { isPackaged: false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { canales.set(canal, fn) } }))
vi.mock('@paila/core/mpv', async (real) => {
  const r = await real<typeof import('@paila/core/mpv')>()
  // el mpv de verdad, guardado para preguntarle cómo quedó; los aparatos no se miran (eso abre la salida exclusiva)
  return { ...r, listDevicesLuego: async () => [{ id: 'dac', label: 'DAC' }], Mpv: class extends r.Mpv { constructor(...a: ConstructorParameters<typeof r.Mpv>) { super(...a); suyo.mpv = this } } }
})

import { registerBitPerfect } from '../apps/paila/electron/bitperfect'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-bp-mpv-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
/** Un WAV de silencio (44,1 kHz, 16 bits, estéreo), sin ffmpeg. */
function wav(nombre: string, seg: number) {
  const n = Math.round(44100 * seg) * 4, b = Buffer.alloc(44 + n)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(44100 * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40)
  const f = path.join(dir, nombre); fs.writeFileSync(f, b); return f
}
const ARCHIVOS: Record<number, string> = { 1: wav('uno.wav', 30), 2: wav('dos.wav', 30), 3: wav('corto.wav', 0.6), 4: path.join(dir, 'roto.flac'), 5: path.join(dir, 'no-esta.wav') }
fs.writeFileSync(ARCHIVOS[4], 'esto no es música')

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function hasta<T>(que: () => T | Promise<T>, ms = 15_000): Promise<T> {
  for (const t0 = Date.now(); ;) { const x = await que(); if (x || Date.now() - t0 > ms) return x; await espera(20) }
}

describe.skipIf(!fs.existsSync(exe))('alta fidelidad: el proceso principal con mpv de verdad (salida nula)', () => {
  let mandado: BitPerfectEvent[], cerrar: () => Promise<void>
  let ctx: { soltarReproductor?: () => Promise<null | (() => Promise<void>)> }
  const pide = { sender: new EventEmitter() } // la pantalla que pide
  const cargar = (...a: unknown[]) => canales.get('bp:load')!(pide, ...a) as Promise<void>
  const mpv = (prop: string) => suyo.mpv!.command('get_property', prop).catch(() => null)
  const llego = (tipo: BitPerfectEvent['type']) => hasta(() => mandado.some((e) => e.type === tipo))
  const tipos = () => [...new Set(mandado.map((e) => e.type))]
  beforeEach(() => {
    mandado = []; canales.clear(); suyo.mpv = null
    ctx = { win: () => ({ webContents: { send: (_c: string, e: BitPerfectEvent) => mandado.push(e) } }), lib: { trackPath: (id: number) => ARCHIVOS[id] ?? null } } as never
    process.env.PAILA_MPV = exe; process.env.PAILA_MPV_AO = 'null'
    cerrar = registerBitPerfect(ctx as never)
  })
  afterEach(async () => { await cerrar(); delete process.env.PAILA_MPV; delete process.env.PAILA_MPV_AO })
  /** El aparato «desaparece»: mpv ya no puede abrir la salida. */
  const romperLaSalida = async () => { await suyo.mpv!.command('set_property', 'ao-pcm-file', path.join(dir, 'no', 'existe', 'x.wav')); await suyo.mpv!.command('set_property', 'ao', 'pcm') }

  it.each([['sonando', false], ['en pausa', true]])('el aparato desaparece %s: avisa que se perdió la salida, nunca un error del archivo, y mpv se cierra', async (_c, enPausa) => {
    await cargar(1, 'dac', 5, enPausa)
    expect(await llego('playing')).toBe(true)
    mandado = []
    await romperLaSalida()
    expect(await llego('lost')).toBe(true)
    expect(tipos()).not.toContain('error')
    expect(tipos()).not.toContain('ended')
    expect(await hasta(() => !suyo.mpv!.running)).toBe(true)
  }, 60_000)

  it('mpv se cierra solo: avisa que la salida se cortó, y el tema que se pida después lo abre de nuevo y suena', async () => {
    await cargar(1, 'dac')
    expect(await llego('playing')).toBe(true)
    mandado = []
    await suyo.mpv!.command('quit').catch(() => {})
    expect(await llego('lost')).toBe(true)
    expect(tipos()).not.toContain('error')
    mandado = []
    await cargar(2, 'dac')
    expect(await llego('playing')).toBe(true)
  }, 60_000)

  it('el aparato desaparece con mpv esperando y se pide otro tema: lo mismo', async () => {
    await cargar(3, 'dac')
    expect(await llego('ended')).toBe(true)
    await romperLaSalida(); mandado = []
    await cargar(1, 'dac')
    expect(await llego('lost')).toBe(true)
    expect(tipos()).not.toContain('error')
  }, 60_000)

  it('un archivo que no es música es un error del tema, y uno que no está también; la alta fidelidad sigue y el tema siguiente suena', async () => {
    await cargar(4, 'dac')
    expect(await llego('error')).toBe(true)
    mandado = []
    await cargar(5, 'dac')
    expect(mandado.map((e) => e.type)).toEqual(['error'])
    mandado = []
    await cargar(1, 'dac')
    expect(await llego('playing')).toBe(true)
    expect([tipos().includes('lost'), tipos().includes('error'), await mpv('pause')]).toEqual([false, false, false])
  }, 60_000)

  it('carga en un lugar y en pausa: queda ahí, sin avanzar; con play suena desde ahí', async () => {
    await cargar(1, 'dac', 5, true)
    expect(await llego('playing')).toBe(true)
    await espera(400)
    expect([await mpv('pause'), await mpv('core-idle')]).toEqual([true, true])
    expect(await mpv('time-pos')).toBeCloseTo(5, 1)
    await canales.get('bp:pause')!(null, false)
    expect(await hasta(async () => Number(await mpv('time-pos')) > 5.1)).toBe(true)
    expect(Number(await mpv('time-pos'))).toBeLessThan(7)
  }, 60_000)

  it('venía sonando y se carga otro en pausa: el nuevo no arranca', async () => {
    await cargar(1, 'dac'); expect(await llego('playing')).toBe(true)
    mandado = []
    await cargar(2, 'dac', 3, true); expect(await llego('playing')).toBe(true)
    await espera(300)
    expect([await mpv('filename'), await mpv('pause')]).toEqual(['dos.wav', true])
    expect(await mpv('time-pos')).toBeCloseTo(3, 1)
  }, 60_000)

  it('dos temas pedidos uno atrás del otro mientras mpv abre: ninguno falla y suena el último', async () => {
    await Promise.all([cargar(1, 'dac'), cargar(2, 'dac', 4)])
    expect(await llego('playing')).toBe(true)
    expect(await mpv('filename')).toBe('dos.wav')
    expect(tipos()).not.toContain('lost')
  }, 60_000)

  it('pausa pedida mientras mpv abre: el tema queda cargado en pausa', async () => {
    const carga = cargar(1, 'dac', 2)
    await canales.get('bp:pause')!(null, true)
    await carga
    expect(await llego('playing')).toBe(true)
    await espera(300)
    expect(await mpv('pause')).toBe(true)
    expect(await mpv('time-pos')).toBeCloseTo(2, 1)
  }, 60_000)

  it('terminado el tema, mpv lo soltó: no hay nada que soltar para cambiar archivos, y pedirlo de nuevo lo hace sonar', async () => {
    await cargar(3, 'dac')
    expect(await llego('ended')).toBe(true)
    expect(await ctx.soltarReproductor!()).toBeNull()
    mandado = []
    await cargar(3, 'dac')
    expect(await llego('playing')).toBe(true)
    expect(await llego('ended')).toBe(true)
  }, 60_000)

  it('PAILA suelta el archivo para cambiarlo y en el medio se salta: al volver suena desde el salto, y la pausa pedida en el medio vale', async () => {
    await cargar(1, 'dac', 2); expect(await llego('playing')).toBe(true)
    const volver = (await ctx.soltarReproductor!())!
    expect(await hasta(async () => await mpv('idle-active'))).toBe(true) // lo soltó: el archivo se puede renombrar
    canales.get('bp:seek')!(null, 20)
    await canales.get('bp:pause')!(null, true)
    mandado = []
    await volver()
    expect(await llego('playing')).toBe(true)
    await espera(300)
    expect(await mpv('pause')).toBe(true)
    expect(await mpv('time-pos')).toBeCloseTo(20, 1) // antes: 2
  }, 60_000)
})
