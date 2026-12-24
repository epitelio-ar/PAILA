// El Chequeo y el puerto de NAPIA (apps/paila/electron/chequeo.ts, `routerDeNapia`): solo se prueba (abre el puerto en el router y lo
// cierra) si se sabe que NAPIA no está bajando. Si está bajando, o Windows no contestó y no se sabe, el router no se toca.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ abierto: false as boolean | null, abrir: 0, cerrar: 0 }))
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => '', isPackaged: false }, shell: {}, ipcMain: { handle: () => {}, on: () => {} } }))
vi.mock('@paila/core/sockseek/run', () => ({ programaAbierto: async () => m.abierto }))
vi.mock('@paila/core/sockseek/router', () => ({ abrirPuerto: async () => { m.abrir++; return { ok: true, mapeo: { dobleNat: false }, cerrar: async () => { m.cerrar++ } } } }))
vi.mock('@paila/core/sockseek/firewall-sistema', () => ({ PANTALLA_WINDOWS: {}, arreglarFirewall: async () => null, leerFirewall: async () => null, routerFalso: () => null }))

import { routerDeNapia } from '../apps/paila/electron/chequeo'

beforeEach(() => { m.abrir = 0; m.cerrar = 0 })

describe('probar el puerto de NAPIA', () => {
  it('con NAPIA quieta lo abre y lo cierra', async () => {
    m.abierto = false
    expect(await routerDeNapia()).toBe('ok')
    expect([m.abrir, m.cerrar]).toEqual([1, 1])
  })
  it('bajando, o sin poder saberlo, no toca el router y lo dice distinto', async () => {
    m.abierto = true
    expect(await routerDeNapia()).toBe('bajando')
    m.abierto = null
    expect(await routerDeNapia()).toBe('noSeSabe')
    expect([m.abrir, m.cerrar]).toEqual([0, 0])
  })
})
