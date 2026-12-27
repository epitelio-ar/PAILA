// NAPIA se cierra del todo justo cuando estaba parando una lista, con el proceso principal entero (napia-entera.ts): la que cortaste o
// salteaste no revive (E211, 24/12), y una lista que manda PAILA en ese momento queda guardada. Las cuentas: napia-cortar-cerrar.test.ts.
import { describe, expect, it } from 'vitest'
import { abrir, bajados, guion, hasta, lista } from './napia-entera'

describe('NAPIA se cierra del todo justo cuando estaba parando una lista', () => {
  /** Baja «Larga» (tres temas, de a uno), con «Otra» esperando, y se corta apenas llegó el primero. */
  let alCortar = 0 // cuántos de «Larga» habían llegado al cortar: con la PC cargada, el segundo a veces alcanza a bajar antes del corte (25/12)
  async function cortar(saltear: boolean) {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '1500' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres')); a.pide('sumarATanda', lista('Otra', 'Cuatro')); a.pide('start')
    await hasta(() => a.estado().counts.bajado === 1)
    const cortando = a.pide<Promise<unknown>>('cancel', saltear)
    await a.napia.cancel(); await cortando
    alCortar = bajados('Larga').length; expect(alCortar).toBeLessThan(3)
    guion.env = {}
    return abrir()
  }
  it('la que cortaste no revive, y las que esperaban no arrancan', async () => {
    const b = await cortar(false), antes = guion.corridas
    await new Promise((r) => setTimeout(r, 4500))
    expect([b.como(), b.tanda().frenada?.motivo, guion.corridas]).toEqual([['Otra: espera'], 'Paraste la bajada.', antes])
    await b.napia.cancel()
  }, 40_000)
  it('la que salteaste tampoco, y las que esperaban siguen', async () => {
    const b = await cortar(true)
    await hasta(() => b.como().join() === 'Otra: terminada')
    expect(bajados('Larga')).toHaveLength(alCortar)
    await b.napia.cancel()
  }, 40_000)
  it.each([['bajando otra', true], ['sin nada en marcha', false]])('una lista que manda PAILA en ese momento queda guardada y baja la próxima vez (%s)', async (_n, bajando) => {
    const a = await abrir()
    guion.env = { FALSO_PAUSA: '700' }
    a.pide('sumarATanda', lista('Larga', 'Uno', 'Dos', 'Tres'))
    if (bajando) { a.pide('start'); await hasta(() => a.estado().counts.bajado === 1) }
    const cerrando = a.napia.cancel()
    a.napia.desdePaila(lista('De PAILA', 'Cuatro'))
    await cerrando; a.napia.killNow()
    guion.env = {}
    const b = await abrir()
    expect(b.como().sort()).toEqual(['De PAILA: espera', 'Larga: espera'])
    await hasta(() => b.como().every((x) => x.endsWith('terminada')))
    expect([bajados('Larga').length, bajados('De PAILA').length]).toEqual([3, 1])
    await b.napia.cancel()
  }, 40_000)
})
