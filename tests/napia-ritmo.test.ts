// La medición del ritmo de búsquedas (scripts/napia-ritmo.ts): el ritmo que se le pide a sockseek, los temas de cada tanda y cómo
// se leen sus eventos (cuándo empezó cada búsqueda y cuántos resultados dio).
import { describe, expect, it } from 'vitest'
import { CONTROLES, argsDeRitmo, csv, porBusqueda, resumen, ritmo, temasDeTanda } from '../scripts/napia-ritmo'

describe('medición del ritmo de búsquedas', () => {
  it('con distancia, una búsqueda cada tantos segundos; sin distancia, una atrás de otra; varias a la vez, con o sin límite', () => {
    expect(argsDeRitmo('20')).toEqual(['--concurrent-searches', '1', '--searches-per-time', '1', '--searches-renew-time', '20'])
    expect(argsDeRitmo('0')).toEqual(['--concurrent-searches', '1', '--searches-per-time', '1000', '--searches-renew-time', '220'])
    expect(argsDeRitmo('c2')).toEqual(['--concurrent-searches', '2'])
    expect(argsDeRitmo('c5x')).toEqual(['--concurrent-searches', '5', '--searches-per-time', '1000', '--searches-renew-time', '220'])
    expect(ritmo('c5').cuantos).toBe(50)
    expect(new Set(temasDeTanda(3, 50).map((t) => t.join())).size).toBe(50)
  })

  it('cada tanda: 25 temas distintos, y un mismo tema cae en otro puesto en la tanda siguiente', () => {
    const a = temasDeTanda(0), b = temasDeTanda(1)
    expect(new Set(a.map((t) => t.join())).size).toBe(25)
    expect(new Set(CONTROLES.map((t) => t.join())).size).toBe(CONTROLES.length)
    expect(b.findIndex((t) => t === a[10])).not.toBe(10)
    expect(csv([["Guns N' Roses", 'Sweet Child, O']])).toBe("Artist,Title\nGuns N' Roses,\"Sweet Child, O\"\n")
  })

  it('lee de los eventos el arranque de cada búsqueda y sus resultados; la que no contesta cuenta como vacía', () => {
    const ev = (type: string, ts: string, artist: string, title: string, extra = {}) => JSON.stringify({ type, timestamp: ts, data: { artist, title, ...extra } })
    const temas: [string, string][] = [['The Beatles', 'Let It Be'], ['Queen', 'Bohemian Rhapsody'], ['AC/DC', 'Back in Black']]
    const lineas: [number, string][] = [
      [0, ev('search_start', '2026-12-10T05:00:00Z', 'The Beatles', 'Let It Be')],
      [1, '[{"User":{"Username":"x"}}]'],
      [8, ev('track_state', '2026-12-10T05:00:08Z', 'The Beatles', 'Let It Be', { lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', rawResultCount: 415 })],
      [10, ev('search_start', '2026-12-10T05:00:10Z', 'Queen', 'Bohemian Rhapsody')],
      [18, ev('track_state', '2026-12-10T05:00:18Z', 'Queen', 'Bohemian Rhapsody', { lifecycleState: 'Terminal', terminalOutcome: 'Failed', rawResultCount: 0 })],
      [20, ev('search_start', '2026-12-10T05:00:20Z', 'AC/DC', 'Back in Black')],
    ]
    const bs = porBusqueda(lineas, temas)
    expect(bs.map((b) => [b.inicio, b.copias])).toEqual([[0, 415], [10, 0], [20, 0]])
    expect(bs[2].resultado).toBe('sin respuesta')
    expect(resumen(bs)).toEqual({ intervalo: 10, primeraVacia: 2, vacias: 2, puestos: [2, 3] })
    // si el tope de tiempo cortó la tanda, la que quedó sin respuesta no es una vacía; lo que da 0 siempre, tampoco
    expect(resumen(bs, true).puestos).toEqual([2])
    expect(resumen([{ puesto: 1, tema: 'Prince - Purple Rain', inicio: 0, copias: 0, resultado: 'Failed' }]).vacias).toBe(0)
  })
})
