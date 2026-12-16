// El orden de los discos en la tabla y los enlaces exactos a un disco o artista (shared/orden-discos.ts). El autor, 15/12:
// «todavía no se puede ir al álbum apretando desde su columna, y los discos están desordenados… Revolver por ej.»
import { describe, expect, it } from 'vitest'
import type { Track } from '@paila/shared/types'
import { queryTracks } from '@paila/shared/tableview'
import { busquedaDeArtista, busquedaDeDisco, compararEnDisco, filtrosExactos, lugarEnDisco, ordenDeDiscos } from '@paila/shared/orden-discos'
import { sinEdicion } from '@paila/shared/claves-disco'

let next = 1
const t = (rel: string, extra: Partial<Track> = {}): Track => ({
  id: next++, rootId: 1, rel, kind: 'musica', ext: 'mp3', codec: 'mp3', sampleRate: 44100, bits: null, channels: 2,
  kbps: 320, duration: 200, artist: null, albumArtist: null, title: null, album: null, track: null, year: null, genre: null, size: 1, mtime: 1, error: null,
  grade: null, isLabel: null, flags: null, effKbps: null, cutoff: null, lufs: null, bpm: null, musicKey: null, camelot: null, energy: null, missing: null, tempo: null, grid: null, ...extra,
})
const beatles = (rel: string, title: string, album: string, track: string | null, year = '1966') => t(rel, { artist: 'The Beatles', title, album, track, year })

// en el orden en que llegan de la base (el de los ids: como se escanearon), mezclados a propósito
const BIBLIOTECA = [
  beatles('Beatles/Revolver/Yellow Submarine.mp3', 'Yellow Submarine', 'Revolver', '6/14'),
  beatles('Beatles/Abbey Road/Something.mp3', 'Something', 'Abbey Road', '2', '1969'),
  beatles('Beatles/Revolver/Taxman.mp3', 'Taxman', 'Revolver', '1/14'),
  beatles('Beatles/Revolver/Tomorrow Never Knows.mp3', 'Tomorrow Never Knows', 'Revolver', '14/14'),
  beatles('Beatles/Abbey Road/Come Together.mp3', 'Come Together', 'Abbey Road', '1', '1969'),
  beatles('Beatles/Revolver/Eleanor Rigby.mp3', 'Eleanor Rigby', 'Revolver', '2/14'),
  beatles('Beatles/Revolver/Here There.mp3', 'Here, There and Everywhere', 'Revolver', '5/14', '2009'), // el año de la reedición
  t('Soda/Signos/Signos.mp3', { artist: 'Soda Stereo', title: 'Signos', album: 'Signos', track: '2', year: '1986' }),
  t('Soda/Signos/Prófugos.mp3', { artist: 'Soda Stereo', title: 'Prófugos', album: 'Signos', track: '1', year: '1986' }),
  t('Rock/Revolver Club - Tema.mp3', { artist: 'Revolver Club', title: 'Tema' }),
  // un compilado sin artista del disco: sus temas quedan juntos y en orden
  t('Compilados/Rock Nacional/03 Ciudad.mp3', { artist: 'Fito', title: 'Ciudad', album: 'Rock Nacional', track: '3' }),
  t('Compilados/Rock Nacional/01 Cancion.mp3', { artist: 'Charly', title: 'Canción', album: 'Rock Nacional', track: '1' }),
  t('Compilados/Rock Nacional/02 Cerca.mp3', { artist: 'Spinetta', title: 'Cerca', album: 'Rock Nacional', track: '2' }),
]
const titulos = (ts: Track[]) => ts.map((x) => x.title)
const ver = (query: string, key: 'artist' | 'album' | 'title' | 'year' = 'artist', dir: 1 | -1 = 1) =>
  titulos(queryTracks(ordenDeDiscos(BIBLIOTECA), { kind: 'todo', problem: null, query, plIds: null, sort: { key, dir } }))

describe('el orden de los discos', () => {
  it('por artista: sus discos por año y cada disco por número de pista (Revolver en orden)', () => {
    expect(ver('beatles')).toEqual(['Taxman', 'Eleanor Rigby', 'Here, There and Everywhere', 'Yellow Submarine', 'Tomorrow Never Knows', 'Come Together', 'Something'])
  })

  it('por disco, para los dos lados: lo de adentro de cada disco sigue en orden', () => {
    const asc = ver('', 'album')
    expect(asc.slice(0, 2)).toEqual(['Come Together', 'Something'])
    const rev = asc.indexOf('Taxman')
    expect(asc.slice(rev, rev + 5)).toEqual(['Taxman', 'Eleanor Rigby', 'Here, There and Everywhere', 'Yellow Submarine', 'Tomorrow Never Knows'])
    const desc = ver('', 'album', -1)
    const s = desc.indexOf('Prófugos')
    expect(desc.slice(s, s + 2)).toEqual(['Prófugos', 'Signos'])
    const c = asc.indexOf('Canción')
    expect(asc.slice(c, c + 3)).toEqual(['Canción', 'Cerca', 'Ciudad']) // el compilado, en orden aunque cada tema sea de otro artista
  })

  it('por año: lo del mismo año queda por disco y pista', () => {
    expect(ver('beatles', 'year').slice(0, 4)).toEqual(['Taxman', 'Eleanor Rigby', 'Yellow Submarine', 'Tomorrow Never Knows'])
  })

  it('lee el número de pista como venga', () => {
    expect(lugarEnDisco('03/12', 'x.mp3')).toEqual({ disc: null, n: 3 })
    expect(lugarEnDisco('2-05', 'x.mp3')).toEqual({ disc: 2, n: 5 })
    expect(lugarEnDisco('B2', 'x.mp3')!.n).toBeGreaterThan(lugarEnDisco('A9', 'x.mp3')!.n)
    expect(lugarEnDisco(null, '07 - Taxman.mp3')).toEqual({ disc: null, n: 7 })
    expect(lugarEnDisco('', '1-05 Taxman.flac')).toEqual({ disc: 1, n: 5 })
    expect(lugarEnDisco(null, 'Taxman.mp3')).toBeNull()
    expect(lugarEnDisco(null, '2001 Odisea.mp3')).toBeNull() // un año no es un número de pista
    const cd = [{ rel: 'D/CD2/01.mp3', track: '1', album: 'D' }, { rel: 'D/CD1/02.mp3', track: '2', album: 'D' }, { rel: 'D/CD1/01.mp3', track: '1', album: 'D' }]
    expect([...cd].sort(compararEnDisco).map((x) => x.rel)).toEqual(['D/CD1/01.mp3', 'D/CD1/02.mp3', 'D/CD2/01.mp3'])
  })
})

describe('ir a un disco o a un artista', () => {
  it('el disco exacto: «Revolver» no trae a Revolver Club, y sale en orden', () => {
    expect(ver(busquedaDeDisco('Revolver', null), 'album')).toEqual(['Taxman', 'Eleanor Rigby', 'Here, There and Everywhere', 'Yellow Submarine', 'Tomorrow Never Knows'])
    expect(ver(busquedaDeDisco('revolver (CD 1)', 'the beatles'), 'album')).toHaveLength(5) // sin mayúsculas, sin el «(CD 1)»
    expect(ver(busquedaDeDisco('Revolver', 'Soda Stereo'), 'album')).toEqual([])
  })

  it('el artista exacto, también en inglés, y se puede seguir buscando adentro', () => {
    expect(ver(busquedaDeArtista('Soda Stereo'))).toEqual(['Prófugos', 'Signos'])
    expect(ver(busquedaDeArtista('soda stereo', true))).toEqual(['Prófugos', 'Signos'])
    expect(ver(`${busquedaDeArtista('The Beatles')} something`)).toEqual(['Something'])
  })

  it('las comillas del nombre no rompen la búsqueda', () => {
    const q = busquedaDeDisco('El "Disco"', 'Él')
    expect(filtrosExactos(q)).toEqual({ disco: 'el disco', artista: 'el', resto: '' })
  })
})

// Corrida del 16/12 con la base del autor: su Revolver tiene temas con «Beatles» y otros con «The Beatles», años 1966 y 2009,
// y dos temas con «Revolver (2022 Mix)» en la misma carpeta. Ordenado por artista salían 11-14 primero, y tocar el disco no traía
// el 5 ni el 7.
describe('un disco con los tags mezclados (el Revolver del autor)', () => {
  const dir = 'Recibidos/The Beatles - Revolver'
  const tema = (archivo: string, title: string, track: string, artist: string, year: string, album = 'Revolver') =>
    t(`${dir}/${archivo}`, { artist, title, album, track, year })
  const REVOLVER = [
    tema('11. Doctor Robert - The Beatles.flac', 'Doctor Robert', '11', 'Beatles', '1966'),
    tema('14. Tomorrow Never Knows - The Beatles.flac', 'Tomorrow Never Knows', '14', 'Beatles', '1966'),
    tema('Taxman.flac', 'Taxman', '1', 'The Beatles', '2009'),
    tema('05 - Here, There And Everywhere.flac', 'Here, There And Everywhere', '05/', 'The Beatles', '1966', 'Revolver (2022 Mix)'),
    tema('09 - And Your Bird Can Sing.flac', 'And Your Bird Can Sing', '9', 'The Beatles', '1966'),
    tema('Eleanor Rigby.flac', 'Eleanor Rigby', '2', 'The Beatles', '2009'),
    tema('Good Day Sunshine.flac', 'Good Day Sunshine', '8', 'The Beatles', '2009'),
    tema("I'm Only Sleeping.flac", "I'm Only Sleeping", '3', 'The Beatles', '2009'),
    tema('Love You To.flac', 'Love You To', '4', 'The Beatles', '2009'),
    tema('07 - She Said She Said.flac', 'She Said She Said', '07/', 'The Beatles', '1966', 'Revolver (2022 Mix)'),
    t('Otro/Rubber Soul/01 Drive My Car.flac', { artist: 'The Beatles', title: 'Drive My Car', album: 'Rubber Soul (Super Deluxe)', track: '1-01', year: '1965' }),
  ]
  const EN_ORDEN = ['Taxman', 'Eleanor Rigby', "I'm Only Sleeping", 'Love You To', 'Here, There And Everywhere', 'She Said She Said', 'Good Day Sunshine', 'And Your Bird Can Sing', 'Doctor Robert', 'Tomorrow Never Knows']
  const verR = (query: string, key: 'artist' | 'album' = 'artist', dir: 1 | -1 = 1) =>
    titulos(queryTracks(ordenDeDiscos(REVOLVER), { kind: 'todo', problem: null, query, plIds: null, sort: { key, dir } }))

  it('por artista: «Beatles» y «The Beatles» son el mismo, y el disco sale entero y en orden', () => {
    expect(verR('')).toEqual(['Drive My Car', ...EN_ORDEN])
  })

  it('por disco, para los dos lados: «Revolver (2022 Mix)» va con «Revolver»', () => {
    expect(verR('', 'album')).toEqual([...EN_ORDEN, 'Drive My Car']) // Revolver antes que Rubber Soul
    expect(verR('', 'album', -1)).toEqual(['Drive My Car', ...EN_ORDEN])
  })

  it('tocar el disco (también el de la edición) o el artista trae todo el disco, en orden', () => {
    expect(verR(busquedaDeDisco('Revolver', null), 'album')).toEqual(EN_ORDEN)
    expect(verR(busquedaDeDisco('Revolver (2022 Mix)', 'The Beatles'), 'album')).toEqual(EN_ORDEN)
    expect(verR(busquedaDeArtista('Beatles'))).toEqual(['Drive My Car', ...EN_ORDEN])
    expect(verR(busquedaDeDisco('Rubber Soul (Super Deluxe)', null), 'album')).toEqual(['Drive My Car'])
  })

  it('con tantos temas de un año como de otro, el disco va en el año más viejo (1966, no la reedición de 2009)', () => {
    const conPlease = [...REVOLVER, t('Otro/Please/01.flac', { artist: 'The Beatles', title: 'I Saw Her Standing There', album: 'Please Please Me', track: '1', year: '1970' })]
    const orden = titulos(queryTracks(ordenDeDiscos(conPlease), { kind: 'todo', problem: null, query: '', plIds: null, sort: { key: 'artist', dir: 1 } }))
    expect(orden.indexOf('Taxman')).toBeLessThan(orden.indexOf('I Saw Her Standing There')) // 5 de 1966 y 5 de 2009: va en 1966, antes que 1970
  })

  it('la edición del final se saca; el resto del nombre, no', () => {
    expect(sinEdicion('Revolver (2022 Mix)')).toBe('Revolver')
    expect(sinEdicion('Abbey Road [Remastered 2009] (Deluxe Edition)')).toBe('Abbey Road')
    expect(sinEdicion('Remixes (Club Mix)')).toBe('Remixes')
    expect(sinEdicion('(Deluxe Edition)')).toBe('(Deluxe Edition)') // todo el nombre: queda
    expect(sinEdicion('Lado B (En vivo)')).toBe('Lado B (En vivo)') // no es una edición: es otro disco
  })
})
