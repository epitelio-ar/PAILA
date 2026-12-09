// Una lista de NAPIA que terminó con temas sin bajar queda "sin terminar", la hayas cortado vos o se haya frenado sola por la conexión
// (core/sockseek/tanda.ts: terminar, entradaDe, comoTermino). Caso real: el 05/12 tres colas se frenaron por la conexión con casi mil
// temas sin bajar cada una y el historial no las marcaba. Y las listas para «¿Dónde quedó cada tema?» de PAILA (core/rastro-napia.ts).
import { describe, expect, it } from 'vitest'
import { Tanda, comoTermino, entradaDe, resumir } from '@paila/core/sockseek/tanda'
import { listasRastro } from '@paila/core/rastro-napia'
import type { EntradaHistorial, NapiaList, TrackProgress } from '@paila/shared/napia'

const lista = (name: string): NapiaList => ({ name, source: 'PAILA', skipped: [], tracks: [] })
const tema = (title: string, state: TrackProgress['state']): TrackProgress => ({ artist: 'A', title, state, percent: null, detail: null, path: state === 'bajado' ? `F:/Música/L/${title}.flac` : null, format: null })
const LOGIN = { kind: 'login' as const, text: 'No se pudo entrar a Soulseek. Revisá la conexión a internet y probá de nuevo en un rato.' }

describe('lista sin terminar', () => {
  it('frenada por la conexión con temas sin bajar: el historial la anota frenada y sin terminar', () => {
    const t = new Tanda(), a = t.sumar(lista('PAILA - para conseguir'))
    t.empezar(a.id, 'F:/Música/PAILA - para conseguir')
    const tracks = [tema('Uno', 'bajado'), tema('Dos', 'cancelado'), tema('Tres', 'espera')]
    expect(t.terminar(a.id, { resumen: resumir(tracks), cortada: false, problema: LOGIN })).toBe('frenada')
    const e = entradaDe(a, tracks, '2026-12-05T13:01:00Z', '2026-12-05T14:00:00Z')!
    expect(e).toMatchObject({ cortada: false, frenada: true, sinTerminar: 2, problema: LOGIN.text })
    expect(comoTermino(e)).toEqual({ como: 'frenada', sinTerminar: 2 })
  })

  it('un problema que no frena la tanda (la pausa de búsquedas) con temas sin bajar: la lista queda frenada, la tanda sigue', () => {
    const t = new Tanda(), a = t.sumar(lista('Uno')), b = t.sumar(lista('Dos'))
    t.empezar(a.id, 'x')
    t.terminar(a.id, { resumen: resumir([tema('Uno', 'espera')]), cortada: false, problema: { kind: 'pausaBusquedas', text: 'Soulseek pausó las búsquedas.' } })
    expect(a.estado).toBe('frenada')
    expect(t.frenada).toBeNull()
    expect(t.siguiente()?.id).toBe(b.id)
  })

  it('sin problema y todo terminado: terminada (no se confunde)', () => {
    const t = new Tanda(), a = t.sumar(lista('Uno'))
    t.empezar(a.id, 'x')
    expect(t.terminar(a.id, { resumen: resumir([tema('Uno', 'bajado'), tema('Dos', 'noEncontrado')]), cortada: false })).toBe('terminada')
    expect(comoTermino(entradaDe(a, [tema('Uno', 'bajado')], 'a', 'b')!)).toEqual({ como: 'terminada', sinTerminar: 0 })
  })

  it('las entradas viejas (sin "frenada"): temas sin bajar sin cortarla es que se frenó; cortada sigue cortada', () => {
    const vieja = { cortada: false, problema: LOGIN.text, sinTerminar: 958 }
    expect(comoTermino(vieja)).toEqual({ como: 'frenada', sinTerminar: 958 })
    expect(comoTermino({ cortada: true, problema: null, sinTerminar: 1202 })).toEqual({ como: 'cortada', sinTerminar: 1202 })
    expect(comoTermino({ cortada: false, problema: 'Tu internet se cortó un rato.', sinTerminar: 0 }).como).toBe('terminada')
  })

  it('«¿Dónde quedó cada tema?» lista solo las que trajeron algo, y dice cuáles quedaron sin terminar', () => {
    const base = { tandaId: 't', reintento: false, fin: 'b', carpeta: null, total: 10, yaEstaban: 0, yaEnPaila: 0, noEncontrados: 0, noSePudieron: 0, faltan: [] }
    const h: EntradaHistorial[] = [
      { ...base, id: '1', lista: 'Frenada', inicio: '2026-12-05T13:01:00Z', bajados: 1, sinTerminar: 9, cortada: false, problema: LOGIN.text, llegaron: [{ artist: 'A', title: 'B', path: 'F:/x.flac' }] },
      { ...base, id: '2', lista: 'Nada', inicio: '2026-12-05T12:00:00Z', bajados: 0, sinTerminar: 0, cortada: false, problema: null, llegaron: [] },
      { ...base, id: '3', lista: 'Entera', inicio: '2026-12-04T12:00:00Z', bajados: 1, sinTerminar: 0, cortada: false, problema: null, llegaron: [{ artist: 'A', title: 'C', path: 'F:/y.flac' }] },
    ]
    expect(listasRastro(h).map((l) => [l.lista, l.como, l.sinTerminar])).toEqual([['Frenada', 'frenada', 9], ['Entera', 'terminada', 0]])
  })
})
