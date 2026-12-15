// Rellenos de otros programas entre corchetes o paréntesis («[unknown]» de MusicBrainz/Picard, «[untitled]», «(sin artista)»)
// y los que son solo signos («-», «?», «N/A»): para todo PAILA cuentan como vacíos (core/names.ts, isPlaceholder), no solo en
// Track ID. Repaso del 15/12: la ficha de «Night-Rider» decía artista «[unknown]» y no salía entre los que no tienen artista.
import { describe, expect, it } from 'vitest'
import { isPlaceholder, isSite } from '@paila/core/names'
import { realAlbum } from '@paila/core/albums'
import { sinNombreUtil } from '@paila/core/trackid-nombres'

describe('rellenos entre corchetes y signos sueltos', () => {
  it.each(['[unknown]', '[Unknown]', '(unknown)', '<unknown>', '[unknown artist]', '[no artist]', '[untitled]', '[Untitled]',
    '[non-album tracks]', '(sin artista)', '[sin título]', '[desconocido]', 'N/A', 'n/a', '-', '--', '?', '¿?', '...', ' - '])(
    '«%s» no es un nombre', (v) => {
      expect(isPlaceholder(v)).toBe(true)
      expect(isSite(v)).toBe(true) // lo que usan Organizar y la revisión de nombres para decir «sin artista»
    })

  it.each(['!!!', 'Unknown Mortal Orchestra', 'The Unknown', 'Untitled Art', '(hed) p.e.', '[spunge]', 'Sin Bandera', '?uestlove',
    'N.A.S.A.', 'Desconocido Total', 'Track ID (Original Mix)', 'A-ha', '...And You Will Know Us by the Trail of Dead'])(
    '«%s» sí es un nombre', (v) => {
      expect(isPlaceholder(v)).toBe(false)
    })

  it('un disco «[non-album tracks]» no agrupa un disco', () => {
    expect(realAlbum('[non-album tracks]')).toBe(false)
    expect(realAlbum('Bailar o morir')).toBe(true)
  })

  it('Track ID sigue tomando «[unknown] - Sometimes» como sin nombre (ahora por la regla común)', () => {
    expect(sinNombreUtil('[unknown]', 'Sometimes')).toBe(true)
    expect(sinNombreUtil('Erasure', 'Sometimes')).toBe(false)
  })
})
