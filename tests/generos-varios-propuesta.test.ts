// Varios géneros por tema (decisión del 13/11): en Géneros se pueden sumar al propuesto los otros que trajo internet. El
// propuesto queda primero (es el principal: el de la lista, las carpetas y los programas de DJ) y solo se suman géneros de esa
// propuesta, sin repetir.
import { describe, expect, it } from 'vitest'
import { conOtrosGeneros } from '@paila/core/genres-find'
import { generoPrincipal, generos } from '@paila/shared/generos'

describe('sumar los otros géneros a la propuesta', () => {
  const p = { genre: 'Deep House', others: ['Tech House', 'Minimal'] }
  it('sin elegir otros, queda el propuesto solo', () => {
    expect(conOtrosGeneros(p)).toBe('Deep House')
    expect(conOtrosGeneros(p, [])).toBe('Deep House')
  })
  it('los elegidos van después del propuesto, que sigue siendo el principal', () => {
    const v = conOtrosGeneros(p, ['Minimal', 'Tech House'])
    expect(v).toBe('Deep House; Minimal; Tech House')
    expect(generoPrincipal(v)).toBe('Deep House')
    expect(generos(v)).toEqual(['Deep House', 'Minimal', 'Tech House'])
  })
  it('lo que no es de esa propuesta (lo manda la pantalla) no entra, ni se repite el propuesto', () => {
    expect(conOtrosGeneros(p, ['Reggaeton', 'deep house', 'Tech House', 'Tech House'])).toBe('Deep House; Tech House')
  })
})

describe('géneros en otras letras', () => {
  it('"Электроника" es un género (antes se tomaba como puros signos)', () => {
    expect(generos('Электроника; Techno')).toEqual(['Электроника', 'Techno'])
    expect(generos('J-Pop; ポップ')).toEqual(['J-Pop', 'ポップ'])
    expect(generos('____; --')).toEqual([])
  })
})
