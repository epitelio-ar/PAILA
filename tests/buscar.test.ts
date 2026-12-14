// La caja de búsqueda de NAPIA y PAILA (DECISIONES 09/12; core/buscar.ts y shared/buscar.ts): qué es lo escrito o pegado, qué
// devuelve con respuestas de Deezer guardadas (recortadas de las reales del 09/12, sin internet), lo más escuchado, una playlist
// larga de a 100, los links, y la cuenta de cuánto es una lista antes de bajarla.
import { describe, expect, it } from 'vitest'
import { buscar, esSinConexion, masEscuchado, playlistDeezer, queEs, tema, type Pedir } from '@paila/core/buscar'
import { GRANDE, aCsv, estimar } from '@paila/shared/buscar'
import { parseList } from '@paila/core/listparse'

const t = (artist: string, title: string, album: string, duration = 200, isrc?: string) => ({ title, duration, ...(isrc ? { isrc } : {}), artist: { name: artist }, album: { title: album } })
// "virus wadu wadu" (recortado): el mismo tema en el simple y en el compilado, y tres en vivo
const BUSCA = { data: [
  t('Virus', 'Wadu Wadu', 'Obras Cumbres', 150, 'ARF048400010'), t('Virus', 'Wadu Wadu (En Vivo)', 'Vivo', 196), t('Virus', 'Wadu Wadu', 'Wadu Wadu', 150),
  t('Virus', 'Wadu Wadu (En Vivo)', 'Caja Negra', 216), t('Virus', 'Wadu Wadu En Vivo', '30 Años de Locura (En Vivo)', 190),
] }
// Deezer suma artistas parecidos: "virus" traía a Soda Stereo y a Calamaro
const ARTISTAS = { data: [{ id: 1, name: 'Virus', nb_fan: 20278, nb_album: 18 }, { id: 4345, name: 'Soda Stereo', nb_fan: 1776669, nb_album: 22 }, { id: 3, name: 'Andrés Calamaro', nb_fan: 540541, nb_album: 73 }] }
const PLAYLISTS = { data: [{ id: 10, title: 'Virus éxitos', nb_tracks: 40, user: { name: 'ana' } }, { id: 11, title: 'virus', nb_tracks: 1, user: { name: 'x' } }, { id: 12, title: 'Rock nacional 80', nb_tracks: 300, user: { name: 'pepe' } }] }
// lo más escuchado de Soda Stereo: casi todo del compilado, con "Remasterizado 2007", uno repetido y uno en vivo
const TOP = { data: [
  t('Soda Stereo', 'Trátame Suavemente Remasterizado 2007', 'Me Verás Volver (Hits & Más)', 205), t('Soda Stereo', 'De Música Ligera Remasterizado 2007', 'Me Verás Volver (Hits & Más)', 213),
  t('Soda Stereo', 'Entre Caníbales Remasterizado 2007', 'Canción Animal', 260), t('Soda Stereo', 'De Música Ligera', 'Canción Animal Remastered', 213),
  t('Soda Stereo', 'Te Para 3 MTV Unplugged', 'Comfort Y Musica Para Volar', 240),
] }
const lista = (n: number, desde = 0) => Array.from({ length: n }, (_, i) => t('Damas Gratis', `Tema ${desde + i + 1}`, 'Para los pibes', 180))

function deezer(extra: Record<string, unknown> = {}): Pedir & { pedidos: string[] } {
  const pedidos: string[] = []
  const f = async (url: string) => {
    pedidos.push(url)
    for (const [k, v] of Object.entries(extra)) if (url.includes(k)) return v
    if (url.includes('/search/artist?')) return ARTISTAS
    if (url.includes('/search/playlist?')) return PLAYLISTS
    if (url.includes('/search?')) return BUSCA
    if (url.includes('/artist/4345/top')) return TOP
    if (url.endsWith('/playlist/15111859523')) return { id: 15111859523, title: 'Cumbia Villera', nb_tracks: 318, user: { name: 'FEDE' }, tracks: { data: lista(250) } }
    const pag = url.match(/\/playlist\/15111859523\/tracks\?index=(\d+)&limit=100/)
    if (pag) return { data: lista(Math.min(100, 318 - Number(pag[1])), Number(pag[1])) }
    if (url.endsWith('/playlist/1')) return { error: { type: 'DataException', message: 'no data', code: 800 } }
    if (url.endsWith('/album/302127')) return { title: 'Discovery', artist: { name: 'Daft Punk' }, tracks: { data: [t('Daft Punk', 'One More Time', 'Discovery', 320), t('Daft Punk', 'Aerodynamic', 'Discovery', 212)] } }
    if (url.endsWith('/track/3135556')) return t('Daft Punk', 'Harder, Better, Faster, Stronger', 'Discovery', 224, 'GBDUW0000059')
    if (url.endsWith('/artist/4345')) return { id: 4345, name: 'Soda Stereo' }
    throw new Error(`HTTP 404 ${url}`)
  }
  return Object.assign(f, { pedidos })
}

describe('qué es lo escrito o pegado', () => {
  it('texto, links de Deezer (con país o sin), cortos, Spotify y otros sitios', () => {
    expect(queEs('  soda   stereo ')).toEqual({ tipo: 'texto', texto: 'soda stereo' })
    expect(queEs('https://www.deezer.com/ar/playlist/15111859523')).toEqual({ tipo: 'deezer', que: 'playlist', id: '15111859523' })
    expect(queEs('https://www.deezer.com/album/302127?utm=x')).toEqual({ tipo: 'deezer', que: 'album', id: '302127' })
    expect(queEs('https://deezer.com/en/artist/4345')).toEqual({ tipo: 'deezer', que: 'artist', id: '4345' })
    expect(queEs('https://link.deezer.com/s/31abcXYZ')).toEqual({ tipo: 'deezerCorto', url: 'https://link.deezer.com/s/31abcXYZ' })
    expect(queEs('https://open.spotify.com/intl-es/playlist/37i9dQZF1DXcBWIGoYBM5M?si=1')).toEqual({ tipo: 'spotify', link: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' })
    expect(queEs('https://www.youtube.com/playlist?list=PLx')).toEqual({ tipo: 'otroLink', sitio: 'YouTube' })
    expect(queEs('https://sufjanstevens.bandcamp.com/album/carrie-lowell')).toEqual({ tipo: 'otroLink', sitio: 'Bandcamp' })
    expect(queEs('https://ejemplo.net/lista')).toEqual({ tipo: 'otroLink', sitio: 'ejemplo.net' })
  })
})

describe('buscar con texto', () => {
  it('el tema una vez, con su disco de verdad (no el compilado), y las versiones en vivo aparte', async () => {
    const r = await buscar('virus wadu wadu', deezer())
    if (r.tipo !== 'resultados') throw new Error(r.tipo)
    expect(r.temas).toEqual([{ artist: 'Virus', title: 'Wadu Wadu', album: 'Wadu Wadu', duration: 150, isrc: 'ARF048400010' }])
    // las tres en vivo se escriben casi igual: queda una
    expect(r.versiones.map((x) => [x.title, x.album])).toEqual([['Wadu Wadu (En Vivo)', 'Vivo']])
  })
  it('si lo escrito pide la versión en vivo, no se esconde', async () => {
    const r = await buscar('virus wadu wadu en vivo', deezer())
    if (r.tipo !== 'resultados') throw new Error(r.tipo)
    expect(r.temas.map((x) => x.title)).toEqual(['Wadu Wadu', 'Wadu Wadu (En Vivo)'])
    expect(r.versiones).toEqual([])
  })
  it('solo los artistas que se llaman como lo escrito; playlists con algo adentro, las más grandes primero', async () => {
    const r = await buscar('virus wadu wadu', deezer())
    if (r.tipo !== 'resultados') throw new Error(r.tipo)
    expect(r.artistas.map((a) => a.nombre)).toEqual(['Virus'])
    expect(r.artistas[0]).toMatchObject({ id: '1', fans: 20278, discos: 18 })
    expect(r.playlists.map((p) => [p.titulo, p.temas, p.de])).toEqual([['Rock nacional 80', 300, 'pepe'], ['Virus éxitos', 40, 'ana']])
  })
  it('si fallan los artistas o las playlists, los temas igual llegan; si fallan los temas, avisa en castellano', async () => {
    const r = await buscar('virus', deezer({ '/search/artist?': { error: { code: 4, message: 'Quota limit exceeded' } } }))
    expect(r.tipo === 'resultados' && r.temas.length).toBe(1)
    await expect(buscar('virus', async () => { throw new Error('HTTP 500') })).rejects.toThrow(/Deezer no contestó/)
  })
  it('sin internet no es un error: la caja dice "sin conexión" (texto o link); Deezer que contesta mal sí es un error', async () => {
    const sinRed = (e: Error) => async () => { throw e }
    const caido = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
    expect(await buscar('virus', sinRed(caido))).toEqual({ tipo: 'sinConexion' })
    expect(await buscar('https://www.deezer.com/playlist/15111859523', sinRed(caido))).toEqual({ tipo: 'sinConexion' })
    expect(await buscar('https://link.deezer.com/s/31abc', sinRed(caido), sinRed(caido))).toEqual({ tipo: 'sinConexion' })
    const tiempo = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })
    expect(await buscar('virus', sinRed(tiempo))).toEqual({ tipo: 'sinConexion' })
    expect(esSinConexion(caido) && esSinConexion(tiempo)).toBe(true)
    expect(esSinConexion(new Error('HTTP 500')) || esSinConexion(null)).toBe(false)
    // ya con resultados en pantalla, lo más escuchado sin red avisa con palabras (no "fetch failed")
    await expect(masEscuchado('4345', 'Soda Stereo', 10, sinRed(caido))).rejects.toThrow(/Sin internet/)
  })
  it('"daft punk one more time": Deezer trae un artista que se llama "One More Time"; Daft Punk sale de los temas y va primero', async () => {
    const dp = { id: 27, name: 'Daft Punk' }
    const p = deezer({
      '/search/artist?': { data: [{ id: 99, name: 'One More Time', nb_fan: 4234, nb_album: 28 }] },
      '/search/playlist?': { data: [{ id: 1, title: 'One More Time – Daft Punk', nb_tracks: 450 }, { id: 2, title: 'One More Time – Daft Punk', nb_tracks: 450 }, { id: 3, title: 'Daft punk one more time', nb_tracks: 14 }] },
      '/search?': { data: [{ ...t('Daft Punk', 'One More Time', 'Discovery', 320), artist: dp }, { ...t('ARKIVAL', 'One More Time [Daft Punk Cover]', 'Covers', 300), artist: { id: 5, name: 'ARKIVAL' } }] },
      '/artist/27': { id: 27, name: 'Daft Punk', nb_fan: 5_000_000, nb_album: 40 },
    })
    const r = await buscar('daft punk one more time', p)
    if (r.tipo !== 'resultados') throw new Error(r.tipo)
    expect(r.artistas.map((a) => a.nombre)).toEqual(['Daft Punk', 'One More Time'])
    expect(r.temas.map((x) => x.artist)).toEqual(['Daft Punk'])
    expect(r.versiones.map((x) => x.artist)).toEqual(['ARKIVAL'])
    expect(r.playlists.map((x) => x.temas)).toEqual([450, 14])
    expect(p.pedidos.some((u) => u.endsWith('/artist/5'))).toBe(false)
  })
  it('"cerati crimen": una palabra del artista alcanza; "los" no', async () => {
    const p = deezer({ '/search/artist?': { data: [] }, '/search?': { data: [{ ...t('Gustavo Cerati', 'Crimen', 'Ahí Vamos', 230), artist: { id: 7, name: 'Gustavo Cerati' } }, { ...t('Los Piojos', 'Los Mocosos', 'Ay Ay Ay', 200), artist: { id: 8, name: 'Los Piojos' } }] }, '/artist/7': { id: 7, name: 'Gustavo Cerati', nb_fan: 600000, nb_album: 27 } })
    const r = await buscar('cerati crimen los', p)
    expect(r.tipo === 'resultados' && r.artistas.map((a) => a.nombre)).toEqual(['Gustavo Cerati'])
  })
  it('los links: Spotify y otros no se leen; uno corto de Deezer se sigue', async () => {
    expect(await buscar('https://open.spotify.com/album/abc', deezer())).toEqual({ tipo: 'spotify', link: 'https://open.spotify.com/album/abc' })
    expect(await buscar('https://youtu.be/xyz', deezer())).toEqual({ tipo: 'otroLink', sitio: 'YouTube' })
    const r = await buscar('https://link.deezer.com/s/31abc', deezer(), async () => 'https://www.deezer.com/es/album/302127?host=1')
    expect(r.tipo === 'lista' && r.lista.nombre).toBe('Daft Punk - Discovery')
    expect(await buscar('https://link.deezer.com/s/31abc', deezer())).toEqual({ tipo: 'otroLink', sitio: 'Deezer' })
  })
})

describe('las listas', () => {
  it('lo más escuchado: sin "Remasterizado 2007", sin el compilado como disco, sin repetidos ni la versión en vivo', async () => {
    const r = await masEscuchado('4345', 'Soda Stereo', 10, deezer())
    expect(r.nombre).toBe('Soda Stereo - lo más escuchado')
    expect(r.temas.map((x) => [x.title, x.album])).toEqual([['Trátame Suavemente', null], ['De Música Ligera', 'Canción Animal'], ['Entre Caníbales', 'Canción Animal']])
  })
  it('una playlist larga llega entera, de a 100 después de los primeros; con tope, cortada', async () => {
    const p = deezer()
    const r = await playlistDeezer('15111859523', p)
    expect(r).toMatchObject({ nombre: 'Cumbia Villera' })
    expect(r.temas.length).toBe(318)
    expect(r.temas[317].title).toBe('Tema 318')
    expect(r.cortada).toBeUndefined()
    expect(p.pedidos.filter((u) => u.includes('/tracks?')).length).toBe(1)
    const corta = await playlistDeezer('15111859523', deezer(), 100)
    expect([corta.temas.length, corta.cortada]).toEqual([100, true])
  })
  it('un link de Deezer: disco (cada tema con su disco), tema solo, artista (lo más escuchado) y una que no está', async () => {
    const d = await buscar('https://www.deezer.com/album/302127', deezer())
    expect(d.tipo === 'lista' && d.lista.temas.map((x) => x.album)).toEqual(['Discovery', 'Discovery'])
    const tr = await buscar('https://www.deezer.com/track/3135556', deezer())
    expect(tr.tipo === 'lista' && tr.lista.temas).toEqual([{ artist: 'Daft Punk', title: 'Harder, Better, Faster, Stronger', album: 'Discovery', duration: 224, isrc: 'GBDUW0000059' }])
    const a = await buscar('https://www.deezer.com/artist/4345', deezer())
    expect(a.tipo === 'lista' && a.lista.nombre).toBe('Soda Stereo - lo más escuchado')
    await expect(buscar('https://www.deezer.com/playlist/1', deezer())).rejects.toThrow(/no tiene eso/)
  })
  it('un tema de un compilado queda sin disco; uno de un disco común, con el suyo', () => {
    expect(tema(t('Soda Stereo', 'Persiana Americana', 'Lo Esencial')).album).toBeNull()
    expect(tema(t('Soda Stereo', 'Persiana Americana', 'Signos Remastered')).album).toBe('Signos')
  })
})

describe('lo elegido entra a «Lista» de PAILA como CSV', () => {
  it('el lector de listas lo lee igual: título, artista, disco, duración e ISRC, con comas y comillas adentro', () => {
    const temas = [{ artist: 'Earth, Wind & Fire', title: 'September', album: 'The Best of "EWF"', duration: 215, isrc: 'USSM17800845' }, { artist: 'Virus', title: 'Wadu Wadu', album: null, duration: null, isrc: null }]
    const l = parseList(aCsv(temas), 'buscar.csv')
    expect(l.skipped).toEqual([])
    expect(l.entries.map((e) => [e.artist, e.title, e.album, e.duration, e.isrc])).toEqual([['Earth, Wind & Fire', 'September', 'The Best of "EWF"', 215, 'USSM17800845'], ['Virus', 'Wadu Wadu', null, null, null]])
  })
})

describe('cuánto es una lista', () => {
  it('temas, espacio y tiempo; grande desde 100 temas o 2 GB', () => {
    const e = estimar(Array.from({ length: 400 }, () => ({ duration: 240 })), 'buena')
    expect(e).toEqual({ temas: 400, bytes: 400 * 240 * 40_000, segundos: 400 * 18, grande: true })
    expect(estimar([{ duration: null }], 'sinperdida').bytes).toBe(240 * 110_000)
    expect(estimar(Array.from({ length: GRANDE.temas }, () => ({ duration: 200 }))).grande).toBe(false)
    expect(estimar(Array.from({ length: 80 }, () => ({ duration: 600 })), 'sinperdida').grande).toBe(true)
  })
})
