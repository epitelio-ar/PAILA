// NAPIA: cuando lo que llegó de un tema no era música por dentro (un programa, un comprimido con nombre de tema: D235), los carteles
// no dicen «trucho» ni «copias falsas» (revisión de E193, hallazgo 5). Lo que sí era trucho se sigue diciendo igual, palabra por palabra.
import { describe, expect, it } from 'vitest'
import { enCadaIdioma } from '@paila/shared/idioma'
import type { TrackProgress } from '@paila/shared/napia'
import { detalleNoMusica, eraNoMusica, motivoDe, separarEnCurso } from '@paila/shared/napia-en-curso'
import { TC } from '../apps/napia/ui/src/Calidad'
import { motivoDe as motivoDelHistorial, porMotivo } from '../apps/napia/ui/src/HistorialTanda'

const t = (title: string, motivo: string | null): TrackProgress => ({ artist: 'X', title, state: 'bajado', percent: null, detail: null, path: null, format: null, calidad: { estado: 'soloFalsa', motivo } as TrackProgress['calidad'] })
const falta = (detalle: string | null) => ({ artist: 'X', title: 'y', estado: 'soloFalsa' as const, detalle })

describe('lo que llegó y no era música no se llama trucho', () => {
  it('en la lista de la bajada (lo mismo que recibe PAILA)', () => {
    expect(motivoDe(t('programa', 'noEsMusica'))).toBe('Lo que llegó no era música por dentro: se descartó')
    expect(motivoDe(t('trucho', 'sinPerdidaFalso'))).toBe('Solo había copias falsas (FLAC trucho): se descartaron')
    expect(motivoDe(t('sin motivo', null))).toBe('Solo había copias falsas (FLAC trucho): se descartaron')
    // y van en grupos distintos
    expect(separarEnCurso([t('a', 'noEsMusica'), t('b', 'inflado'), t('c', 'noEsMusica')]).mal.map((g) => [g.motivo, g.temas.length])).toEqual([['Lo que llegó no era música por dentro: se descartó', 2], ['Solo había copias falsas (FLAC trucho): se descartaron', 1]])
  })
  it('en el historial: se reconoce por el detalle guardado, en el idioma en que se haya guardado', () => {
    const guardado = enCadaIdioma(detalleNoMusica)
    expect(guardado.es).not.toBe(guardado.en)
    for (const d of [guardado.es, guardado.en]) { expect(eraNoMusica(d)).toBe(true); expect(motivoDelHistorial(falta(d))).toBe('noEsMusica') }
    expect(motivoDelHistorial(falta('Solo se encontró en calidad falsa.'))).toBe('soloFalsa')
    expect(motivoDelHistorial(falta(null))).toBe('soloFalsa')
    expect(porMotivo([falta(guardado.es), falta('Solo se encontró en calidad falsa.'), falta(guardado.en)]).map((g) => [g.motivo, g.temas.length])).toEqual([['soloFalsa', 1], ['noEsMusica', 2]])
  })
  it('en el resumen de la bajada: los truchos son los que eran truchos', () => {
    // sin nada que no fuera música, el renglón de siempre, tal cual
    expect(TC.resumen(3, 1, 2, 0)).toBe('3 temas tuvieron una copia con calidad falsa: 1 se reemplazó por otra fuente y 2 solo se encontraron truchos.')
    expect(TC.resumen(3, 1, 2, 0, 0)).toBe(TC.resumen(3, 1, 2, 0))
    expect(TC.resumen(3, 0, 2, 1)).toBe('3 temas tuvieron una copia que no servía (trucha o no mejor que la tuya): 2 solo se encontraron truchos y 1 sin una copia mejor que la tuya.')
    // de 2 que no sirvieron, 1 no era música
    expect(TC.resumen(3, 1, 2, 0, 1)).toBe('3 temas tuvieron una copia que no servía (trucha o que por dentro no era música): 1 se reemplazó por otra fuente, 1 solo se encontró trucho y 1 solo llegó en archivos que no eran música.')
    expect(TC.resumen(1, 0, 1, 0, 1)).toBe('1 tema tuvo una copia que no servía (trucha o que por dentro no era música): 1 solo llegó en archivos que no eran música.')
    expect(enCadaIdioma(() => TC.resumen(1, 0, 1, 0, 1)).en).toBe("1 track had a copy that was no good (bogus or not music inside): 1 only arrived as files that weren't music.")
  })
})
