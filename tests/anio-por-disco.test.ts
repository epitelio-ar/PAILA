// E133 (20/12): el año original es uno solo por disco (core/mb-anio.ts, unificarAnioOriginal). Revolver 2009 proponía 1985,
// 1997, 1999 y 1966 en el mismo disco; en una recopilación de varios artistas no se propone ninguno; «Unknown» no tiene año original.
import { describe, expect, it } from 'vitest'
import { unificarAnioOriginal } from '@paila/core/mb-anio'
import type { MbProposal } from '@paila/core/musicbrainz'

const tema = (id: number, artist: string, title: string, album: string, year: string, propone: string, carpeta = 'The Beatles/Revolver'): MbProposal =>
  ({
    fileId: id, rel: `${carpeta}/${id} ${title}.mp3`, mbid: 'x', score: 100, confidence: 'alta', artist, title, album, year: null, releaseId: null,
    track: null, genre: null, anioOriginal: propone, suspicious: false,
    current: { artist, title, album, year, genre: null, track: null },
    fills: [{ field: 'year', value: propone, original: true, corrige: year }],
  }) as MbProposal

describe('año original por disco', () => {
  it('un disco de un solo artista: el más viejo para todos (Revolver)', () => {
    const ps = [tema(1, 'The Beatles', 'Taxman', 'Revolver', '2009', '1985'), tema(2, 'The Beatles', 'Good Day Sunshine', 'Revolver', '2009', '1997'),
      tema(3, 'The Beatles', "I'm Only Sleeping", 'Revolver', '2009', '1966')]
    const r = unificarAnioOriginal(ps)
    expect(r.map((p) => p.fills[0].value)).toEqual(['1966', '1966', '1966'])
  })
  it('una recopilación de varios artistas con años distintos: no se propone ninguno', () => {
    const ps = [tema(1, 'Toto', 'Africa', 'Hits 80', '2001', '1982', 'Varios/Hits 80'), tema(2, 'Wham!', 'Last Christmas', 'Hits 80', '2001', '1984', 'Varios/Hits 80')]
    expect(unificarAnioOriginal(ps)).toEqual([])
  })
  it('si todos coinciden, queda como estaba', () => {
    const ps = [tema(1, 'Pink Floyd', 'Echoes', 'Meddle', '2016', '1971', 'Pink Floyd/Meddle'), tema(2, 'Pink Floyd', 'One of These Days', 'Meddle', '2016', '1971', 'Pink Floyd/Meddle')]
    expect(unificarAnioOriginal(ps).map((p) => p.fills[0].value)).toEqual(['1971', '1971'])
  })
  it('los simples que salieron uno o dos años antes no le cambian el año al disco (Dua Lipa 2017)', () => {
    const ps = [tema(1, 'Dua Lipa', 'Be the One', 'Dua Lipa', '2017', '2015', 'Dua Lipa/2017 - Dua Lipa'),
      tema(2, 'Dua Lipa', 'Blow Your Mind (Mwah)', 'Dua Lipa', '2017', '2016', 'Dua Lipa/2017 - Dua Lipa')]
    expect(unificarAnioOriginal(ps)).toEqual([])
  })
  it('una reedición con un simple adentro: vale el original, más de dos años antes (Revolver 2009)', () => {
    const ps = [tema(1, 'The Beatles', 'Taxman', 'Revolver', '2009', '2008'), tema(2, 'The Beatles', 'Eleanor Rigby', 'Revolver', '2009', '1966')]
    expect(unificarAnioOriginal(ps).map((p) => p.fills[0].value)).toEqual(['1966', '1966'])
  })
  it('un tema sin año en un disco de simples: el año del disco, sin tildar como original', () => {
    const vacio = { ...tema(3, 'Dua Lipa', 'IDGAF', 'Dua Lipa', '', '2015', 'Dua Lipa/2017 - Dua Lipa'), fills: [{ field: 'year' as const, value: '2015', original: true as const }] }
    vacio.current = { ...vacio.current, year: null }
    const r = unificarAnioOriginal([tema(2, 'Dua Lipa', 'Blow Your Mind (Mwah)', 'Dua Lipa', '2017', '2016', 'Dua Lipa/2017 - Dua Lipa'), vacio])
    expect(r.map((p) => p.fills)).toEqual([[{ field: 'year', value: '2017' }]])
  })
  it('un tema sin artista ni título de verdad no tiene año original', () => {
    expect(unificarAnioOriginal([tema(1, 'Unknown Artist', 'Unknown', 'Unknown', '2019', '1995', 'Sueltos')])).toEqual([])
  })
})

describe('año de un tema que no tiene (E135)', () => {
  it('si el mismo tema salió antes que la edición elegida (una reedición), va ese año', async () => {
    const { anioParaVacio } = await import('@paila/core/mb-anio')
    expect(anioParaVacio({ artist: 'Miley Cyrus' }, { artist: 'Miley Cyrus', year: '2023', anioOriginal: '2013' }, 'igual')).toEqual({ field: 'year', value: '2013', original: true })
    expect(anioParaVacio({ artist: 'Miley Cyrus' }, { artist: 'Miley Cyrus', year: '2013', anioOriginal: '2013' }, 'igual')).toEqual({ field: 'year', value: '2013' })
    expect(anioParaVacio({ artist: 'Miley Cyrus' }, { artist: 'Miley Cyrus', year: '2023', anioOriginal: '2013' }, 'parecido')).toEqual({ field: 'year', value: '2023' })
    expect(anioParaVacio({ artist: 'Bastille' }, { artist: 'Taylor Swift', year: '2023', anioOriginal: '2014' }, 'igual')).toEqual({ field: 'year', value: '2023' })
  })
})
