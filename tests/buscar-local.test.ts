// La caja de PAILA busca primero en tu música, al instante y sin internet (core/buscar-local.ts; el autor, 09/12): temas, artistas
// y discos que ya tenés, con las mismas reglas que el buscador de Tu música (sin tildes, todas las palabras). Sin conexión, lo
// de internet dice "sin conexión" y lo tuyo sale igual.
import { describe, expect, it } from 'vitest'
import { buscarConArreglo, buscarEnTuMusica, type FilaLocal } from '@paila/core/buscar-local'
import { buscar } from '@paila/core/buscar'

let id = 0
const f = (artist: string | null, title: string | null, album: string | null, rel = '', albumArtist: string | null = null): FilaLocal =>
  ({ id: ++id, artist, albumArtist, title, album, rel: rel || `${artist ?? 'x'}/${album ?? 'x'}/${title ?? 'x'}.mp3`, duration: 200 })

const FILAS: FilaLocal[] = [
  f('Soda Stereo', 'De Música Ligera', 'Canción Animal'),
  f('Soda Stereo', 'Té Para Tres', 'Canción Animal'),
  f('Soda Stereo', 'Persiana Americana', 'Signos'),
  f('Gustavo Cerati', 'Crimen', 'Ahí Vamos'),
  f('Gustavo Cerati', 'Música Ligera (en vivo)', 'Gira Me Verás Volver', '', 'Soda Stereo'),
  f('Virus', 'Wadu Wadu', 'Recrudece'),
  // sin tags: el nombre del archivo
  f(null, null, null, 'Sueltos/03 - Los Abuelos de la Nada - Mil Horas.mp3'),
  // un disco de varios artistas
  f('Daft Punk', 'Get Lucky', 'Hits del verano', '', 'Varios'),
  f('Pharrell', 'Happy', 'Hits del verano', '', 'Varios'),
]

describe('buscar en tu música', () => {
  it('sin tildes y con todas las palabras, como Tu música; el título igual a lo escrito, primero', () => {
    const r = buscarEnTuMusica(FILAS, 'musica ligera')
    expect(r.temas.map((t) => t.title)).toEqual(['Música Ligera (en vivo)', 'De Música Ligera'])
    expect(r.total).toBe(2)
    expect(buscarEnTuMusica(FILAS, 'te para tres').temas[0]).toMatchObject({ artist: 'Soda Stereo', title: 'Té Para Tres', album: 'Canción Animal' })
    expect(buscarEnTuMusica(FILAS, 'soda crimen').total).toBe(0)
  })

  it('artistas con cuántos temas tenés; discos con su artista (el del álbum si lo tiene)', () => {
    const r = buscarEnTuMusica(FILAS, 'soda')
    expect(r.artistas).toEqual([{ nombre: 'Soda Stereo', artista: null, temas: 3 }])
    expect(r.discos.map((d) => [d.nombre, d.artista, d.temas])).toEqual([['Canción Animal', 'Soda Stereo', 2], ['Gira Me Verás Volver', 'Soda Stereo', 1], ['Signos', 'Soda Stereo', 1]])
    expect(buscarEnTuMusica(FILAS, 'hits del verano').discos).toEqual([{ nombre: 'Hits del verano', artista: 'Varios', temas: 2 }])
    // el disco cuyo nombre es lo escrito va antes que los del artista
    expect(buscarEnTuMusica(FILAS, 'signos').discos[0].nombre).toBe('Signos')
  })

  it('un tema sin tags se encuentra por el nombre del archivo', () => {
    expect(buscarEnTuMusica(FILAS, 'mil horas').temas[0]).toMatchObject({ artist: 'Los Abuelos de la Nada', title: 'Mil Horas' })
  })

  it('con topes: se muestran pocos y `total` dice cuántos hay (para "Ver los N en Tu música")', () => {
    const muchas = Array.from({ length: 30 }, (_, i) => f('Damas Gratis', `Tema ${i + 1}`, 'Para los pibes'))
    const r = buscarEnTuMusica(muchas, 'damas')
    expect(r.temas).toHaveLength(8)
    expect(r.total).toBe(30)
    expect(buscarEnTuMusica(muchas, '   ')).toEqual({ temas: [], artistas: [], discos: [], total: 0 })
  })

  it('con un error de tipeo y nada encontrado, busca con el artista bien escrito (y lo dice)', () => {
    const artistas = ['Soda Stereo', 'Gustavo Cerati', 'Virus']
    const r = buscarConArreglo(FILAS, 'gustavo ceratti crimen', artistas)
    expect(r.corregido).toBe('Gustavo Cerati crimen')
    expect(r.temas.map((t) => t.title)).toEqual(['Crimen'])
    // si ya encuentra algo, no se toca
    expect(buscarConArreglo(FILAS, 'virus', ['Viruz']).corregido).toBeUndefined()
    expect(buscarConArreglo(FILAS, 'nada que ver', artistas)).toEqual({ temas: [], artistas: [], discos: [], total: 0 })
  })

  it('sin conexión: lo de internet dice "sin conexión" y lo de tu música sale igual, sin pedir nada afuera', async () => {
    const pedidos: string[] = []
    const sinRed = async (url: string) => { pedidos.push(url); throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'EAI_AGAIN' } }) }
    const local = buscarEnTuMusica(FILAS, 'virus')
    expect(pedidos).toHaveLength(0)
    expect(local.temas.map((t) => t.title)).toEqual(['Wadu Wadu'])
    expect(await buscar('virus', sinRed)).toEqual({ tipo: 'sinConexion' })
  })
})
