// Tests del presupuesto de búsquedas de NAPIA entre corridas de sockseek (core/sockseek/presupuesto.ts): Soulseek castiga 30 minutos
// a quien hace más de 34 búsquedas en 220 s, y cada sockseek nuevo cuenta desde cero. NAPIA le da a cada uno solo lo que queda.
import { describe, expect, it } from 'vitest'
import { LIMITE, Presupuesto, contador } from '@paila/core/sockseek/presupuesto'

describe('presupuesto de búsquedas', () => {
  it('de fábrica, lo de sockseek: 34 cada 220 s', () => {
    expect(LIMITE).toEqual({ busquedas: 34, ventana: 220_000, minimo: 17 })
    expect(new Presupuesto().paraCorrida(0)).toEqual({ busquedas: 34, espera: 0 })
  })

  it('a la corrida nueva le da lo que queda en la ventana: entre las dos nunca pasan de 34', () => {
    const p = new Presupuesto()
    p.anotar(1000, 10)
    expect(p.usadas(2000)).toBe(10)
    expect(p.paraCorrida(2000)).toEqual({ busquedas: 24, espera: 0 })
    // las de hace más de 220 s ya no cuentan
    expect(p.paraCorrida(1000 + 220_000)).toEqual({ busquedas: 34, espera: 0 })
  })

  it('con poco disponible espera a que salgan las más viejas, hasta tener la mitad', () => {
    const p = new Presupuesto()
    for (let i = 0; i < 30; i++) p.anotar(i * 1000) // 30 búsquedas, una por segundo
    const r = p.paraCorrida(40_000)
    // quedan 4: hacen falta 13 más, la 13.ª más vieja (a los 12 s) sale a los 232 s
    expect(r.busquedas).toBe(17)
    expect(r.espera).toBe(12_000 + 220_000 - 40_000 + 1)
    expect(p.disponibles(40_000 + r.espera)).toBeGreaterThanOrEqual(17)
  })

  it('el contador pasa al presupuesto solo los avisos nuevos de cada corrida', () => {
    const p = new Presupuesto()
    const c = contador(p)
    c(3, 100); c(3, 200); c(5, 300)
    expect(p.usadas(400)).toBe(5)
    // con --desperate cada tema hace varias búsquedas
    const q = new Presupuesto(); contador(q, 4)(2, 0)
    expect(q.usadas(1)).toBe(8)
  })
  it('una corrida chica (una vuelta de un tema) espera solo las búsquedas que va a necesitar, no la mitad del cupo', () => {
    const p = new Presupuesto()
    p.anotar(0, 32)
    expect(p.paraCorrida(1000).espera).toBeGreaterThan(200_000)
    expect(p.paraCorrida(1000, 2)).toEqual({ busquedas: 2, espera: 0 })
    // si ni eso queda, espera lo justo para esas
    p.anotar(500, 2)
    expect(p.paraCorrida(1000, 2)).toEqual({ busquedas: 2, espera: 220_001 - 1000 })
  })
})
