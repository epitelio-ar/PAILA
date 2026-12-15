// Títulos cortados a cualquier largo (core/official.ts, `titleMatch(…, true)`): «…el Día de la Bici» → «…de la Bicicleta».
// Se completa solo con la duración confirmada y si ninguna fuente tiene el título tal cual. Sin internet.
import { describe, expect, it } from 'vitest'
import { decideTrack, titleMatch, type Evidence } from '@paila/core/official'
import type { RecHit } from '@paila/core/online/hits'

const ARTISTA = 'Indio Solari y los Fundamentalistas del Aire Acondicionado'
const rec = (source: RecHit['source'], artist: string, title: string, length: number | null): RecHit => ({ source, title, credit: [{ name: artist, join: '' }], length })
const ev = (recs: Evidence['recs']): Evidence => ({ artists: [], recs })
const t = (artist: string, title: string, duration: number | null = 200) => ({ id: 1, artist, title, duration })
const OFICIAL = 'El tío Alberto en el Día de la Bicicleta'
const CORTADO = 'El tío Alberto en el Día de la Bici'

describe('título propio = comienzo del oficial', () => {
  it('lo reconoce solo cuando se pide, también a mitad de palabra', () => {
    expect(titleMatch(CORTADO, OFICIAL)).toBeNull()
    expect(titleMatch(CORTADO, OFICIAL, true)).toBe('short')
    expect(titleMatch('El tío Alberto en el Día', OFICIAL, true)).toBe('short') // entre palabras
    expect(titleMatch(OFICIAL, OFICIAL, true)).toBe('same')
    expect(titleMatch('Love', 'Love Me Do', true)).toBeNull() // título corto legítimo
    expect(titleMatch('Tumbando el Club', 'Tumbando el Club Remix', true)).toBeNull() // es una versión, no un corte
    expect(titleMatch('Otra cosa distinta entera', OFICIAL, true)).toBeNull()
  })
  it('propone el título completo (para mirar, con su porqué) si artista y duración coinciden', () => {
    const d = decideTrack(t(ARTISTA, CORTADO), ev({ musicbrainz: [rec('musicbrainz', ARTISTA, OFICIAL, 203)] }))
    const f = d.found.find((x) => x.field === 'title')
    expect(f?.to).toBe(OFICIAL)
    expect(f?.conf).toBe('media')
    expect(f?.why).toMatch(/parece cortado/)
  })
  it('no propone nada sin duración confirmada, con otra duración o con otro artista', () => {
    const solo = (r: RecHit, dur: number | null = 200) => decideTrack(t(ARTISTA, CORTADO, dur), ev({ musicbrainz: [r] })).found.filter((x) => x.field === 'title')
    expect(solo(rec('musicbrainz', ARTISTA, OFICIAL, 203), null)).toEqual([])
    expect(solo(rec('musicbrainz', ARTISTA, OFICIAL, 300))).toEqual([])
    expect(solo(rec('musicbrainz', 'Los Piojos', OFICIAL, 200))).toEqual([])
  })
  it('un tema corto legítimo no se completa con otro más largo, ni con la misma duración', () => {
    for (const dur of [150, 140]) {
      const d = decideTrack(t('The Beatles', 'Love', 150), ev({ musicbrainz: [rec('musicbrainz', 'The Beatles', 'Love Me Do', dur)] }))
      expect(d.found.filter((x) => x.field === 'title')).toEqual([])
    }
    // largo pero legítimo: otra fuente tiene el título tal cual
    const d = decideTrack(t('Los Piojos', 'Ritmo Y Blues Sin Red'), ev({
      musicbrainz: [rec('musicbrainz', 'Los Piojos', 'Ritmo y blues sin red II', 200)],
      deezer: [rec('deezer', 'Los Piojos', 'Ritmo y blues sin red', 200)],
    }))
    expect(d.found.filter((x) => x.field === 'title' && /Red II/.test(x.to))).toEqual([])
  })
})
