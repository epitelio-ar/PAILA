// NAPIA guarda lo que contesta AcoustID al revisar un archivo (E211, 25/12): acá, el camino de la app (apps/napia/electron/huellas.ts,
// `reconocer`) con Electron de mentira y una respuesta inventada en vez de internet: la respuesta llega entera a quien la anota y el sí
// o el no es el de siempre. Lo que se anota y cómo, en tests/napia-cuentas.test.ts.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RespuestaAcoustid } from '@paila/core/sockseek/huella'

const m = vi.hoisted(() => {
  ;(globalThis as { __NAPIA_ACOUSTID__?: string }).__NAPIA_ACOUSTID__ = 'clave-inventada'
  return { pedidos: [] as { url: string; body: string }[], contesta: {} as unknown }
})
vi.mock('electron', () => ({
  app: { getVersion: () => '0.0.0', getPath: () => 'Z:\\no-existe', once: () => {}, whenReady: async () => {}, isPackaged: false },
  safeStorage: { isEncryptionAvailable: () => false }, shell: {}, ipcMain: { handle: () => {}, on: () => {} },
}))

import { reconocer } from '../apps/napia/electron/huellas'

beforeAll(() => {
  // antes del 1/1/2027: con la clave de la app alcanza (acoustid.ts, claveParaBuscar)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T12:00:00Z') })
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => { m.pedidos.push({ url, body: String(init?.body ?? '') }); return { ok: true, status: 200, json: async () => m.contesta, headers: { get: () => null } } })
})
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const grabacion = (id: string, title: string, artista: string) => ({ id, title, duration: 200, artists: [{ name: artista }], releasegroups: [{ title: 'Un disco', type: 'Album' }] })

describe('reconocer (NAPIA) le pasa a quien anota lo que contestó AcoustID', () => {
  it('es el tema: sí, con la respuesta entera', async () => {
    m.contesta = { status: 'ok', results: [{ score: 0.97, recordings: [grabacion('mb-1', 'Uno', 'A'), grabacion('mb-2', 'Uno (Live)', 'A')] }, { score: 0.3, recordings: [grabacion('mb-9', 'Nada que ver', 'Zeta')] }] }
    const notas: RespuestaAcoustid[] = []
    expect(await reconocer('AQAAhuella', 200, { artist: 'A', title: 'Uno' }, (r) => notas.push(r))).toBe(true)
    expect(m.pedidos).toHaveLength(1)
    expect(m.pedidos[0].url).toBe('https://api.acoustid.org/v2/lookup')
    expect(notas).toHaveLength(1)
    expect(notas[0].dijo).toBe(true)
    expect(notas[0].hits!.map((h) => [h.score, h.recordings.map((g) => [g.id, g.title, g.credit.map((c) => c.name), g.length, g.release])])).toEqual([
      [0.97, [['mb-1', 'Uno', ['A'], 200, 'Un disco'], ['mb-2', 'Uno (Live)', ['A'], 200, 'Un disco']]], [0.3, [['mb-9', 'Nada que ver', ['Zeta'], 200, 'Un disco']]]])
  })

  it('es otro tema: no, y queda cuál dijo que era; sin quien anote, contesta igual', async () => {
    m.contesta = { status: 'ok', results: [{ score: 0.92, recordings: [grabacion('mb-5', 'Otra cosa', 'Zeta')] }] }
    const notas: RespuestaAcoustid[] = []
    expect(await reconocer('AQAAhuella', 200, { artist: 'A', title: 'Uno' }, (r) => notas.push(r))).toBe(false)
    expect([notas[0].dijo, notas[0].hits![0].recordings[0].title]).toEqual([false, 'Otra cosa'])
    expect(await reconocer('AQAAhuella', 200, { artist: 'A', title: 'Uno' })).toBe(false)
  })

  it('AcoustID contesta un error: la falla sale como antes y queda anotado que no contestó', async () => {
    m.contesta = { status: 'error', error: { code: 3, message: 'rate limit exceeded' } }
    const notas: RespuestaAcoustid[] = []
    await expect(reconocer('AQAAhuella', 200, { artist: 'A', title: 'Uno' }, (r) => notas.push(r))).rejects.toThrow(/AcoustID/)
    expect(notas).toEqual([{ hits: null, dijo: null, error: 'Error' }])
  })
})
