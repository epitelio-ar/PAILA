// La caja corrige sola lo escrito y elige qué baja Enter (core/quisiste.ts; el autor, 09/12, diseño final): lo escrito se corrige con
// los nombres que se conocen (Deezer, MusicBrainz y los artistas de tu música) y arriba va el mejor resultado: el tema que nombra lo
// escrito (la versión de estudio, con su disco), el artista escrito solo, o nada (se baja tal como se escribió).
import { describe, expect, it } from 'vitest'
import { distancia, elegirMejor, enCatalogos, quisisteDecir } from '@paila/core/quisiste'
import { buscar } from '@paila/core/buscar'
import { arribaDe, literal, queBaja, type ArtistaHallado, type Hallazgo, type Mejor, type TemaHallado } from '@paila/shared/buscar'

const tema = (artist: string, title: string, album: string | null = null): TemaHallado => ({ artist, title, album, duration: 200, isrc: null })
const artista = (nombre: string): ArtistaHallado => ({ id: nombre, nombre, fans: 1000, discos: 5, foto: null })
const TUYOS = ['Bersuit Vergarabata', 'Soda Stereo', 'Gustavo Cerati', 'Los Abuelos de la Nada', 'Virus']

describe('¿quisiste decir…?', () => {
  it('cuenta letras cambiadas, de más, de menos y dadas vuelta', () => {
    expect(distancia('vergarabat', 'vergarabata')).toBe(1)
    expect(distancia('cerati', 'cearti')).toBe(1)
    expect(distancia('soda', 'soda')).toBe(0)
    expect(distancia('', 'abc')).toBe(3)
  })

  it('"Bersuit Vergarabat" sin la última a se corrige con lo que ya está bien escrito en tu música', () => {
    expect(quisisteDecir('Bersuit Vergarabat', TUYOS)).toBe('Bersuit Vergarabata')
    expect(quisisteDecir('bersuit vergarabat la bolsa', TUYOS)).toBe('Bersuit Vergarabata la bolsa')
    // el artista y el tema a la vez, cada uno con lo suyo
    expect(quisisteDecir('gustavo ceratti crimn', [...TUYOS, 'Crimen'])).toBe('Gustavo Cerati Crimen')
  })

  it('no propone nada si ya está bien, ni cambia nombres cortos por otros parecidos', () => {
    expect(quisisteDecir('soda stereo', TUYOS)).toBeNull()
    expect(quisisteDecir('Soda Stereo', ['soda stereo'])).toBeNull()
    expect(quisisteDecir('sola', ['Soda'])).toBeNull()
    expect(quisisteDecir('virus', ['Viru', 'Virus'])).toBeNull()
    // una sola palabra con otra primera letra no es un error de tipeo
    expect(quisisteDecir('mirus wadu', ['Virus'])).toBeNull()
    expect(quisisteDecir('', TUYOS)).toBeNull()
  })

  it('palabras separadas o juntas de más: el nombre es el mismo', () => {
    const N = ['Trulalá', 'Los Piojos', 'La Renga', 'Bandalos Chinos', 'Marea Quebrada']
    expect(quisisteDecir('tru la la', N)).toBe('Trulalá')
    expect(quisisteDecir('tru lala chau mi amor', N)).toBe('Trulalá chau mi amor')
    expect(quisisteDecir('lospiojos tan solo', N)).toBe('Los Piojos tan solo')
    expect(quisisteDecir('larenga', N)).toBe('La Renga')
    // y además una letra, si el nombre es largo
    expect(quisisteDecir('banda los chinos', N)).toBe('Bandalos Chinos')
    expect(quisisteDecir('mareaquevrada', N)).toBe('Marea Quebrada')
  })

  it('un nombre que existe no se cambia, aunque junto o separado sea otro que también existe', () => {
    expect(quisisteDecir('la renga', ['La Renga', 'Larenga'])).toBeNull()
    expect(quisisteDecir('trulala', ['Trulala', 'Tru La La'])).toBeNull()
    expect(quisisteDecir('sin ti', ['Sinti', 'Sin Ti'])).toBeNull()
    // corto (con pocas letras, juntar no dice nada), con otra primera letra o con otras letras: tampoco
    expect(quisisteDecir('a la', ['Ala'])).toBeNull()
    expect(quisisteDecir('la luna', ['Laluno'])).toBeNull()
    expect(quisisteDecir('ese amor es', ['Meses'])).toBeNull()
    for (const q of ['virus', 'soda stereo', 'los abuelos de la nada', 'gustavo cerati crimen', 'la bolsa', 'wadu wadu']) expect(quisisteDecir(q, TUYOS), q).toBeNull()
  })

  it('un nombre de varias palabras no se cambia por una parte: «una banda na na» no es «una Bandana na»', () => {
    const N = ['Bandana', 'Trulalá', 'Airbag', 'Bandalos Chinos', 'Cuarteto']
    for (const q of ['una banda na na', 'banda na na', 'una banda na', 'la banda na cional', 'tru la la la', 'cuart eto eto']) expect(quisisteDecir(q, N), q).toBeNull()
    // y lo que sí es ese nombre mal separado, esté donde esté
    expect(quisisteDecir('banda na', N)).toBe('Bandana')
    expect(quisisteDecir('ban dana doce horas', N)).toBe('Bandana doce horas')
    expect(quisisteDecir('chau mi amor tru la la', N)).toBe('chau mi amor Trulalá')
    expect(quisisteDecir('amor tru lala en vivo', N)).toBe('amor Trulalá en vivo')
    expect(quisisteDecir('air bag solo aqui', N)).toBe('Airbag solo aqui')
    expect(quisisteDecir('banda los chinos vamonos', N)).toBe('Bandalos Chinos vamonos')
  })

  it('los catálogos lo tienen si algún artista o tema coincide con lo escrito', () => {
    expect(enCatalogos('soda stereo persiana', [tema('Soda Stereo', 'Persiana Americana')], [])).toBe(true)
    expect(enCatalogos('soda', [], ['Soda Stereo'])).toBe(true)
    expect(enCatalogos('dj zeta edit cumbia', [tema('Otro', 'Otra cosa')], ['Otro'])).toBe(false)
  })
})

describe('el mejor resultado (lo que baja Enter)', () => {
  const VIRUS = [tema('Virus', 'Wadu Wadu', 'Wadu Wadu'), tema('Virus', 'Amor Descartable', 'Locura'), tema('Pedro', 'Wadu Wadu Cover')]
  it('el tema cuyo título está en lo escrito y lo que sobra es su artista; con su disco antes que sin disco', () => {
    expect(elegirMejor('virus wadu wadu', VIRUS, [])).toEqual({ tipo: 'tema', tema: VIRUS[0] })
    expect(elegirMejor('wadu wadu virus', VIRUS, [])).toEqual({ tipo: 'tema', tema: VIRUS[0] })
    const dos = [tema('Charly García', 'Los Dinosaurios'), tema('Charly García', 'Los Dinosaurios', 'Clics Modernos')]
    expect(elegirMejor('charly garcia los dinosaurios', dos, [])).toEqual({ tipo: 'tema', tema: dos[1] })
    // con un error chico en una palabra larga, igual
    expect(elegirMejor('virus amor descartabel', VIRUS, [])).toEqual({ tipo: 'tema', tema: VIRUS[1] })
  })

  it('el título sin lo que va entre paréntesis ni el "feat."; solo el tema escrito, también', () => {
    const ts = [tema('Bad Bunny', 'Tití Me Preguntó (feat. Nadie)'), tema('Rosalía', 'Despechá feat. Otro')]
    expect(elegirMejor('bad bunny titi me pregunto', ts, [])).toEqual({ tipo: 'tema', tema: ts[0] })
    expect(elegirMejor('despecha', ts, [])).toEqual({ tipo: 'tema', tema: ts[1] })
  })

  it('el artista escrito solo: el artista (se baja lo más escuchado), no un tema que se llame igual', () => {
    const a = artista('Virus')
    expect(elegirMejor('virus', [tema('Otra Banda', 'Virus')], [a])).toEqual({ tipo: 'artista', artista: a })
    // Deezer pone primero a otro que se escribe parecido: gana el escrito igual, y si no el más conocido
    const otro = { ...artista('Vîrus'), fans: 50 }
    expect(elegirMejor('virus', [], [otro, a])).toEqual({ tipo: 'artista', artista: a })
    expect(elegirMejor('VIRUS', [], [otro, { ...a, fans: 20278 }])).toMatchObject({ artista: { nombre: 'Virus' } })
  })

  it('si no nombra ningún tema ni es un artista, nada: se baja tal como se escribió', () => {
    expect(elegirMejor('la renga hielasolo', [tema('La Renga', 'Balada del Diablo y la Muerte')], [artista('La Renga')])).toBeNull()
    // lo que sobra no es el artista del tema: es otro
    expect(elegirMejor('pedro menendez los dinosaurios', [tema('Charly García', 'Los Dinosaurios')], [])).toBeNull()
    expect(elegirMejor('', VIRUS, [])).toBeNull()
  })

  it('tal como se escribió: "Artista - Tema" por el guion; si no, todo es el tema', () => {
    expect(literal('DJ Zeta – Cumbia Edit')).toMatchObject({ artist: 'DJ Zeta', title: 'Cumbia Edit' })
    expect(literal('  dj lucas rmx  cumbia edit 2019 ')).toMatchObject({ artist: '', title: 'dj lucas rmx cumbia edit 2019' })
  })
})

describe('en la búsqueda', () => {
  const vacio = { data: [] }
  const dz = (artist: string, title: string, album: string) => ({ title, duration: 290, artist: { id: 1, name: artist }, album: { title: album } })
  function catalogos(porTexto: Record<string, unknown[]> = {}, mb: { name: string; score: number }[] = []) {
    const pedidos: string[] = []
    const pedir = async (url: string) => {
      pedidos.push(url)
      if (url.startsWith('https://musicbrainz.org/')) return { artists: mb }
      const q = url.match(/\/search\?q=([^&]*)/)
      if (q) return { data: porTexto[decodeURIComponent(q[1])] ?? [] }
      return vacio
    }
    return Object.assign(pedir, { pedidos })
  }

  it('Deezer no lo tiene así: corrige con tu música y MusicBrainz, busca de nuevo ya corregido y avisa "Mostrando resultados de…"', async () => {
    const pedir = catalogos({ 'Bersuit Vergarabata la bolsa': [dz('Bersuit Vergarabata', 'La Bolsa', 'Libertinaje')] }, [{ name: 'Bersuit Vergarabata', score: 95 }])
    const r = await buscar('bersuit vergarabat la bolsa', pedir, undefined, { conocidos: () => TUYOS })
    expect(r.tipo === 'resultados' && r.corregido).toBe('Bersuit Vergarabata la bolsa')
    expect(r.tipo === 'resultados' && r.mejor).toEqual({ tipo: 'tema', tema: { artist: 'Bersuit Vergarabata', title: 'La Bolsa', album: 'Libertinaje', duration: 290, isrc: null } })
    expect(pedir.pedidos.some((u) => u.includes('musicbrainz.org/ws/2/artist?query=bersuit~%20vergarabat~'))).toBe(true)
    expect(pedir.pedidos.filter((u) => u.includes('/search?q=')).length).toBe(2)
  })

  it('Deezer ya lo encontró bien (busca aproximado): misma búsqueda, corregido arriba y sin preguntarle a MusicBrainz', async () => {
    const pedir = catalogos({ 'charly garsia los dinosaurios': [dz('Charly García', 'Los Dinosaurios', 'Clics Modernos')] })
    const r = await buscar('charly garsia los dinosaurios', pedir, undefined, { conocidos: () => ['Charly García'] })
    expect(r.tipo === 'resultados' && r.corregido).toBe('Charly García los dinosaurios')
    expect(r.tipo === 'resultados' && r.mejor?.tipo).toBe('tema')
    expect(pedir.pedidos.some((u) => u.includes('musicbrainz'))).toBe(false)
  })

  it('«tru la la»: aunque Deezer traiga cosas sueltas de «La», se busca de nuevo con el nombre bien escrito; pedido tal cual, no', async () => {
    const suelto = dz('La', 'Otra cosa', 'Otro disco')
    const pedir = catalogos({ 'tru la la': [suelto], Trulalá: [dz('Trulalá', 'Chau mi amor', 'Entre amigos')] })
    const r = await buscar('tru la la', pedir, undefined, { conocidos: () => ['Trulalá'] })
    expect(r.tipo === 'resultados' && r.corregido).toBe('Trulalá')
    expect(r.tipo === 'resultados' && r.temas.map((t) => t.artist)).toEqual(['Trulalá'])
    const solo = catalogos({ 'tru la la': [suelto] })
    const t = await buscar('tru la la', solo, undefined, { conocidos: () => ['Trulalá'], talCual: true })
    expect(t.tipo === 'resultados' && t.corregido).toBeUndefined()
    expect(t.tipo === 'resultados' && t.temas.map((x) => x.artist)).toEqual(['La'])
    expect(solo.pedidos.some((u) => u.includes('musicbrainz'))).toBe(false)
  })

  it('sin nadie conocido con ese nombre, MusicBrainz lo busca también todo junto', async () => {
    const pedir = catalogos({}, [])
    await buscar('zas ta la', pedir)
    expect(pedir.pedidos.find((u) => u.includes('musicbrainz'))).toContain('zastala~')
  })

  it('un edit que nadie tiene: sin mejor resultado (arriba va "Bajar … tal como lo escribiste")', async () => {
    const r = await buscar('dj lucas rmx cumbia edit 2019', catalogos(), undefined, { conocidos: () => TUYOS })
    expect(r.tipo === 'resultados' && r.mejor).toBeNull()
    expect(r.tipo === 'resultados' && r.corregido).toBeUndefined()
  })
})

describe('qué baja Enter (la línea de arriba)', () => {
  const t = tema('Virus', 'Wadu Wadu', 'Wadu Wadu')
  const res = (mejor: Mejor | null): Hallazgo => ({ tipo: 'resultados', temas: [t], versiones: [], artistas: [], playlists: [], mejor })
  const o = { nombre: 'Temas sueltos 09-12-2026', escrito: 'Escrito a mano' }

  it('el mejor tema, solo, en una lista de temas sueltos (con artista y título separados: sin guion)', () => {
    expect(queBaja(arribaDe(res({ tipo: 'tema', tema: t }), 'virus wadu wadu', 10), o)).toEqual({ tipo: 'lista', lista: { nombre: o.nombre, fuente: 'Deezer', temas: [t] } })
  })

  it('PAILA no manda lo que ya tenés; lo cambiado a mano manda eso, separado por el guion', () => {
    const a = arribaDe(res({ tipo: 'tema', tema: t }), 'virus wadu wadu', 10)
    expect(queBaja(a, { ...o, loTenes: true })).toBeNull()
    const x = queBaja(a, { ...o, cambiado: literal('Virus - Wadu Wadu (en vivo)') })
    expect(x?.tipo === 'lista' && x.lista.temas[0]).toMatchObject({ artist: 'Virus', title: 'Wadu Wadu (en vivo)' })
    expect(x?.tipo === 'lista' && x.lista.fuente).toBe(o.escrito)
  })

  it('sin mejor resultado, tal como se escribió; un artista solo, lo más escuchado; un link, la lista', () => {
    const lit = queBaja(arribaDe(res(null), 'dj lucas rmx cumbia edit 2019', 10), o)
    expect(lit?.tipo === 'lista' && lit.lista.temas[0]).toMatchObject({ artist: '', title: 'dj lucas rmx cumbia edit 2019' })
    const art = artista('Virus')
    expect(queBaja(arribaDe(res({ tipo: 'artista', artista: art }), 'virus', 25), o)).toEqual({ tipo: 'artista', artista: art, cuantos: 25 })
    const lista = { nombre: 'Rock nacional', fuente: 'Deezer', temas: [t] }
    expect(queBaja(arribaDe({ tipo: 'lista', lista }, 'https://www.deezer.com/playlist/1', 10), o)).toEqual({ tipo: 'lista', lista })
  })

  it('sin conexión o con un link que no se lee, nada', () => {
    expect(arribaDe({ tipo: 'sinConexion' }, 'virus', 10)).toBeNull()
    expect(arribaDe({ tipo: 'otroLink', sitio: 'YouTube' }, 'https://youtu.be/x', 10)).toBeNull()
    expect(queBaja(null, o)).toBeNull()
  })
})
