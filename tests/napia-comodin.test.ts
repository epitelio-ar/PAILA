// Búsquedas que el servidor de Soulseek descarta (prueba del 10/12/2026, docs/pruebas/2026-12-10-napia-ritmo-busquedas.md).
// "Prince Purple Rain" y "Gorillaz Feel Good Inc." daban 0 siempre: el servidor descarta sin avisar las búsquedas con algunas
// palabras. sockseek 3.1.0-napia.2 las repite con un comodín en cada palabra (--wildcard-retry): acá, que NAPIA se lo pase solo a
// ese sockseek, y que lea la lista de frases que manda el servidor (aviso excluded_phrases) y la muestre donde sirve.
import { describe, expect, it } from 'vitest'
import { buildArgs } from '@paila/core/sockseek/args'
import { aceptaComodin, tieneFreno } from '@paila/core/sockseek/config'
import { fraseEn, Progress } from '@paila/core/sockseek/progress'

const args = (comodin?: boolean) => buildArgs({ csvPath: 'lista.csv', outputDir: null, options: { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: false }, freno: true, comodin })

describe('NAPIA: lo que el servidor de Soulseek descarta', () => {
  it('solo el sockseek 3.1.0-napia.2 (o más nuevo) entiende --wildcard-retry; los demás no arrancarían con esa opción', () => {
    expect(aceptaComodin('3.1.0-napia.2')).toBe(true)
    expect(aceptaComodin('3.1.0-napia.3')).toBe(true)
    expect(aceptaComodin('3.1.1-napia.1')).toBe(true)
    expect(aceptaComodin('3.1.0-napia.1')).toBe(false) // el de PAILA 1.0.6
    expect(aceptaComodin('3.0.6-napia.2')).toBe(false)
    expect(aceptaComodin('3.1.0')).toBe(false) // el oficial
    expect(aceptaComodin('4.0.0-beta.7-napia.1')).toBe(false) // la 4.0 con freno todavía no lo tiene
    expect(aceptaComodin(null)).toBe(false)
    expect(tieneFreno('3.1.0-napia.2')).toBe(true)
  })

  it('con ese sockseek, NAPIA le pide repetir con comodines lo que vuelve sin ni un archivo; con otro, no', () => {
    expect(args(true)).toContain('--wildcard-retry')
    expect(args(false)).not.toContain('--wildcard-retry')
    expect(args()).not.toContain('--wildcard-retry')
  })

  it('lee la lista de frases del servidor y la anota en el registro, sin que cambie nada en pantalla', () => {
    const p = new Progress([{ artist: 'Bryan Adams', title: 'Summer Of 69' }])
    const cambio = p.stdout(JSON.stringify({ type: 'excluded_phrases', data: { count: 3, phrases: ['bryan adams', ' ', 'village people'] } }))
    expect(cambio).toBe(false)
    expect(p.frasesBloqueadas).toEqual(['bryan adams', 'village people'])
    expect(p.log.at(-1)).toMatch(/2 (frases|phrases): bryan adams, village people/)
  })

  it('el tema que no se consiguió y tiene una de esas frases lo dice; los demás, no', () => {
    const p = new Progress([{ artist: 'Bryan Adams', title: 'Summer Of 69' }, { artist: 'Queen', title: 'Bohemian Rhapsody' }])
    p.stdout(JSON.stringify({ type: 'excluded_phrases', data: { phrases: ['bryan adams'] } }))
    for (const [artist, title] of [['Bryan Adams', 'Summer Of 69'], ['Queen', 'Bohemian Rhapsody']])
      p.stdout(JSON.stringify({ type: 'track_state', data: { artist, title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'NoSuitableFileFound' } }))
    const [bryan, queen] = p.tracks
    expect(bryan.detail).toMatch(/«bryan adams»|“bryan adams”/)
    expect(queen.detail).not.toMatch(/bryan|Soulseek (pide|asks)/)
  })

  it('la frase se busca como lo hacen los programas que la respetan: sin mayúsculas y dentro del texto', () => {
    expect(fraseEn('Village People - YMCA', ['village people'])).toBe('village people')
    expect(fraseEn('Gorillaz - Feel Good Inc.', ['bryan adams', 'village people'])).toBeNull() // no está: lo suyo es otra cosa
    expect(fraseEn('Lo que sea', [])).toBeNull()
  })
})
