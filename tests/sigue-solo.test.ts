// Cuándo el reproductor pasa solo al tema que sigue porque el puesto no se pudo reproducir (ui/src/sigueSolo.ts, E213): solo si tenía
// que estar sonando. En pausa se avisa y nada más: un tema quieto nunca hace arrancar otro. Sin página: React es de mentira.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), ...(await import('./react-de-mentira')).ganchos }))

import { ESPERA_MS, useSigueSolo } from '../apps/paila/ui/src/sigueSolo'
import { desmontar, pasada } from './react-de-mentira'

let pasos: boolean[], alDia: number
const seguir = (manual: boolean) => { pasos.push(manual) }
/** Un render del reproductor: `fallo`, si el tema puesto no se pudo reproducir. */
const reproductor = (fallo: boolean) => pasada(() => useSigueSolo(fallo, seguir, () => { alDia++ }))
beforeEach(() => { vi.useFakeTimers(); pasos = []; alDia = 0 })
afterEach(() => { desmontar(); vi.useRealTimers() })

describe('un tema que no se pudo reproducir', () => {
  it('tenía que estar sonando: lo dice y, después de mostrar el cartel, pasa al que sigue (una sola vez)', () => {
    reproductor(false).cargado(false)
    expect(reproductor(true).pasa).toBe(true)
    vi.advanceTimersByTime(ESPERA_MS - 1)
    expect(pasos).toEqual([])
    vi.advanceTimersByTime(1)
    reproductor(true) // un render de más no lo hace pasar de nuevo
    vi.advanceTimersByTime(ESPERA_MS * 3)
    expect(pasos).toEqual([true])
  })
  it('cargado en pausa («Ver la grilla en grande»): se queda donde está, no arranca el que sigue', () => {
    reproductor(false).cargado(true)
    expect(reproductor(true).pasa).toBe(false)
    vi.advanceTimersByTime(ESPERA_MS * 3)
    expect(pasos).toEqual([])
  })
  it('vale lo último que se pidió: en pausa después de sonar, no pasa; con play después de cargarlo en pausa, pasa', () => {
    const r = reproductor(false)
    r.cargado(false); r.sono(false)
    expect(reproductor(true).pasa).toBe(false)
    r.cargado(true); r.sono(true)
    expect(reproductor(true).pasa).toBe(true)
    expect(alDia).toBe(2) // cada play o pausa pone el botón al día
  })
  it('la pausa que avisa el <audio> que falló no es un pedido de pausa (Chromium lo pausa solo): el tema que sonaba pasa igual', () => {
    const r = reproductor(false)
    r.cargado(false); r.pausaDelAudio({ error: { code: 4 } as MediaError })
    expect([reproductor(true).pasa, alDia]).toEqual([true, 1])
  })
  it('la pausa de un <audio> sano sí: después no pasa', () => {
    const r = reproductor(false)
    r.cargado(false); r.pausaDelAudio({ error: null })
    expect([reproductor(true).pasa, alDia]).toEqual([false, 1])
  })
  it('si antes de pasar se pone otro tema (ya no hay falla), no pasa de largo ese', () => {
    reproductor(false).cargado(false)
    reproductor(true)
    vi.advanceTimersByTime(ESPERA_MS / 2)
    reproductor(false)
    vi.advanceTimersByTime(ESPERA_MS * 3)
    expect(pasos).toEqual([])
  })
})
