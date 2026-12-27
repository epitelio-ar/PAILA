// Mono, estéreo o «casi mono» como dato medido (shared/canales.ts; E179, paso 2): sale de la medición de los dos canales que ya
// hace el análisis. Sin medición no se inventa: null.
import { describe, expect, it } from 'vitest'
import { claseCanales } from '@paila/shared/canales'

describe('claseCanales', () => {
  it('un archivo de un solo canal es mono sin medir nada', () => {
    expect(claseCanales(1, null)).toBe('mono')
  })
  it('dos canales iguales miden mono (el análisis guarda 1,000 desde 0,9995)', () => {
    expect(claseCanales(2, 1)).toBe('mono')
    expect(claseCanales(2, 0.9995)).toBe('mono')
  })
  it('dos canales casi iguales miden casi mono', () => {
    expect(claseCanales(2, 0.999)).toBe('casi-mono')
    expect(claseCanales(2, 0.99)).toBe('casi-mono')
  })
  it('canales distintos (también con la fase al revés) miden estéreo', () => {
    expect(claseCanales(2, 0.989)).toBe('estereo')
    expect(claseCanales(2, 0.3)).toBe('estereo')
    expect(claseCanales(2, -0.2)).toBe('estereo')
  })
  it('sin medición no se sabe: no se da por estéreo', () => {
    expect(claseCanales(2, null)).toBeNull()
    expect(claseCanales(null, null)).toBeNull()
  })
  it('con más de dos canales la medición de dos no alcanza: no se sabe', () => {
    expect(claseCanales(6, 0.4)).toBeNull()
  })
})
