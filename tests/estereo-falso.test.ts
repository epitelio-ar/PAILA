// «Estéreo falso» (V24h): los temas con los dos canales iguales tienen su filtro en el Centro de problemas y en la tabla, y el
// mono de verdad (un solo canal) o lo que desapareció no entran.
import { describe, expect, it } from 'vitest'
import { PROBLEM_TESTS } from '@paila/shared/trackinfo'
import { PROBLEMS } from '../apps/paila/ui/src/problems'
import type { Track } from '@paila/shared/types'

describe('estéreo falso', () => {
  it('entra el que tiene la marca, no el mono de verdad ni el desaparecido', () => {
    expect(PROBLEM_TESTS.fake_stereo({ flags: 'clipping,fake_stereo' } as Track)).toBe(true)
    expect(PROBLEM_TESTS.fake_stereo({ flags: 'mono' } as Track)).toBe(false)
    expect(PROBLEM_TESTS.fake_stereo({ flags: 'fake_stereo', missing: true } as unknown as Track)).toBe(false)
  })
  it('tiene su tarjeta con nombre y explicación', () => {
    const p = PROBLEMS.find((x) => x.key === 'fake_stereo')
    expect(p?.label).toBeTruthy()
    expect(p?.help).toMatch(/mono/)
  })
})
