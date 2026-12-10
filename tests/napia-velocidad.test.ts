// Tests de la velocidad de fábrica de NAPIA (packages/shared/napia-velocidad.ts). Búsquedas a la vez: 5 desde el 10/12, medido en
// docs/pruebas/2026-12-10-napia-ritmo-busquedas.md (de a 5, casi el doble de rápido que de a 2, sin que aparezca un freno).
import { describe, expect, it } from 'vitest'
import { LIMITES_VELOCIDAD, VELOCIDAD, velocidadDe } from '@paila/shared/napia-velocidad'

describe('velocidad de NAPIA', () => {
  it('busca de a 5 de fábrica, dentro de su límite', () => {
    expect(VELOCIDAD.busquedas).toBe(5)
    expect(velocidadDe(undefined).busquedas).toBe(5)
    expect(VELOCIDAD.busquedas).toBeLessThanOrEqual(LIMITES_VELOCIDAD.busquedas[1])
  })

  it('respeta lo que eligió cada uno y lo lleva al borde si se pasa', () => {
    expect(velocidadDe({ busquedas: 2 }).busquedas).toBe(2)
    expect(velocidadDe({ busquedas: 9 }).busquedas).toBe(5)
    expect(velocidadDe({ busquedas: 0 }).busquedas).toBe(1)
  })
})
