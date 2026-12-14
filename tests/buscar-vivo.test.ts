// La caja de búsqueda, lo arreglado el 12/12 (core/buscar.ts, quisiste.ts, versionwords.ts), con casos reales de Deezer:
// - los temas de un disco en vivo cuyo nombre no dice "vivo" ("El Último Concierto", "Gira Me Verás Volver", "Unplugged") salían
//   como de estudio en «Otros temas»;
// - lo que no está en ningún catálogo (edits, remixes de DJ, bootlegs: casos medidos con nombres de archivo reales): el catálogo
//   nunca lo cambia por el original ni lo «corrige» ("Mambo" → "Mamba"); si tiene ese mismo remix, va ese;
// - las playlists sin dueño no dicen "de anonymous"; los discos, solo si el programa los pide.
import { describe, expect, it } from 'vitest'
import { buscar, tapasDeArtista, tema, type Pedir } from '@paila/core/buscar'
import { elegirMejor, pideDeMas } from '@paila/core/quisiste'
import { discoEnVivo } from '@paila/core/versionwords'
import { arribaDe, claveDisco, escritoEsElMejor, type Arriba } from '@paila/shared/buscar'

const t = (artist: string, title: string, album: string, version = '', id = 1) => ({ id, title, title_version: version, duration: 200, preview: 'https://cdnt-preview.dzcdn.net/x.mp3', artist: { id: 9, name: artist }, album: { title: album, cover_medium: `https://cdn-images.dzcdn.net/images/cover/${id}/250x250.jpg` } })
function deezer(temas: unknown[], extra: Record<string, unknown> = {}): Pedir & { pedidos: string[] } {
  const pedidos: string[] = []
  return Object.assign(async (url: string) => {
    pedidos.push(url)
    for (const [k, v] of Object.entries(extra)) if (url.includes(k)) return v
    if (url.includes('/search/artist?') || url.includes('/search/playlist?') || url.includes('/search/album?')) return { data: [] }
    if (url.includes('/search?')) return { data: temas }
    if (url.includes('musicbrainz.org')) return { artists: [] }
    throw new Error(`HTTP 404 ${url}`)
  }, { pedidos })
}

describe('un disco en vivo, aunque su nombre no diga "vivo"', () => {
  it('casos reales: el nombre del disco', () => {
    for (const d of ['El Ultimo Concierto A', 'El Ultimo Concierto B Remastered', 'Gira Me Verás Volver', 'MTV Unplugged In New York', 'Unplugged', 'Unplugged (Deluxe Edition) (Live)',
      'En Directo (En Vivo)', 'Insoportablemente Vivo (En Directo Desde Estadio De Huracán Buenos Aires / 2001)', 'Fina Estampa Ao Vivo', 'Multishow Ao Vivo Caetano e Maria Gadú', 'Concert For George',
      'Caetano Veloso Live At Carnegie Hall With David Byrne', 'Tilcara: El Recital', 'Divididos en Argentinos Juniors (En Vivo)', 'Acústico MTV', 'En Concierto', 'Sinatra In Concert', 'World Tour 2007',
      'Gira 2019', 'En el Teatro Colón', 'Desde el Luna Park', 'At Wembley', 'BBC Sessions', 'Primera Fila', 'Tiny Desk Concert', 'The Farewell Tour', 'Vivo Acá']) expect(discoEnVivo(d), d).toBe(true)
  })
  it('casos reales: discos de estudio con palabras parecidas no se confunden', () => {
    for (const d of ['Canción Animal', 'Magical Mystery Tour', 'Tour de France', 'Tour de France Soundtracks', 'Concierto de Aranjuez', 'Concerto for Group and Orchestra', 'Concierto para piano n.º 2',
      'El mundo gira', 'Doble Vida', 'Sueño Stereo', 'A Night At The Opera', 'Bocanada', 'Obras Cumbres', 'Vivir', 'Piano Bar', 'Clics Modernos', 'El Amor Después del Amor', 'The Wall', 'Dynamo']) expect(discoEnVivo(d), d).toBe(false)
  })
  it('"soda stereo": los temas de «El Último Concierto» y de la gira van con las versiones, no en «Otros temas»', async () => {
    // recortado de la respuesta real de Deezer del 12/12: el título no dice "vivo", lo dice el disco o la versión
    const p = deezer([
      t('Soda Stereo', 'De Música Ligera Remasterizado 2007', 'Me Verás Volver (Hits & Más)', 'Remasterizado 2007', 1), t('Soda Stereo', 'Te Para 3 MTV Unplugged', 'Comfort Y Musica Para Volar', 'MTV Unplugged', 2),
      t('Soda Stereo', 'De Música Ligera Remasterizado 2007', 'El Ultimo Concierto B', 'Remasterizado 2007', 3), t('Soda Stereo', 'Zoom Me Verás Volver Gira 2007', 'Gira Me Verás Volver', 'Me Verás Volver Gira 2007', 4),
      t('Soda Stereo', 'El Rito Remasterizado 2007', 'El Ultimo Concierto A Remastered', 'Remasterizado 2007', 5), t('Soda Stereo', 'De Música Ligera Remasterizado 2007', 'Canción Animal Remastered', 'Remasterizado 2007', 6),
      t('Soda Stereo', 'El Rito Remasterizado 2007', 'Signos Remastered', 'Remasterizado 2007', 7), t('Soda Stereo', 'Zoom Remasterizado 2007', 'Sueño Stereo', 'Remasterizado 2007', 8),
    ])
    const r = await buscar('soda stereo', p)
    if (r.tipo !== 'resultados') throw new Error(r.tipo)
    // de estudio: cada uno una vez, con su disco de verdad (ni el compilado ni el disco en vivo) y la tapa de ese disco
    expect(r.temas.map((x) => [x.title, x.album])).toEqual([['De Música Ligera', 'Canción Animal'], ['El Rito', 'Signos'], ['Zoom', 'Sueño Stereo']])
    expect(r.temas[0].tapa).toContain('/cover/6/')
    expect(r.temas.every((x) => !x.otraVersion)).toBe(true)
    expect(r.versiones.map((x) => x.album)).toEqual(['Comfort Y Musica Para Volar', 'Gira Me Verás Volver'])
    // si se pide ("soda stereo en vivo"), no se esconden
    const v = await buscar('soda stereo en vivo', p)
    expect(v.tipo === 'resultados' && v.versiones).toEqual([])
  })
  it('la de estudio le gana a la en vivo que se llama igual, aunque Deezer ponga primero la en vivo', async () => {
    const r = await buscar('soda stereo', deezer([t('Soda Stereo', 'Trátame Suavemente', 'El Ultimo Concierto A', '', 1), t('Soda Stereo', 'Trátame Suavemente', 'Soda Stereo', '', 2)]))
    expect(r.tipo === 'resultados' && r.temas.map((x) => [x.title, x.album, x.id])).toEqual([['Trátame Suavemente', 'Soda Stereo', '2']])
  })
  it('un tema de Deezer trae su número, su tapa y si tiene muestra para escuchar', () => {
    expect(tema(t('Virus', 'Wadu Wadu', 'Wadu Wadu', '', 77))).toMatchObject({ id: '77', escucha: true, tapa: 'https://cdn-images.dzcdn.net/images/cover/77/250x250.jpg' })
    expect(tema({ title: 'X', artist: { name: 'Y' } })).toEqual({ artist: 'Y', title: 'X', album: null, duration: null, isrc: null })
  })
})

describe('lo que no está en los catálogos: lo escrito no se cambia por el original', () => {
  // medido el 12/12 con 34 nombres de archivo reales (scripts/medir-tal-cual.ts): acá, los que muestran cada clase
  const arriba = async (q: string, temas: unknown[], extra: Record<string, unknown> = {}) => { const h = await buscar(q, deezer(temas, extra)); return { h, a: arribaDe(h, q, 10) } }
  it('qué trae de más lo escrito: palabras de versión y lo que va entre paréntesis', () => {
    expect(pideDeMas('gustavo santaolalla the journey cufa edit')).toEqual(['edit'])
    expect(pideDeMas('Pink Floyd - Shine On You Crazy Diamond (Billka Edit)')).toEqual(['edit', 'billka'])
    expect(pideDeMas('I Wish VINYL ONLY [FLIP]')).toEqual(['vinyl', 'only', 'flip'])
    expect(pideDeMas('daft punk bootleg unreleased vip dub mashup rework refix')).toEqual(['bootleg', 'unreleased', 'vip', 'dub', 'mashup', 'rework', 'refix'])
    expect(pideDeMas('soda stereo de música ligera')).toEqual([])
  })
  it('el catálogo solo tiene el original: arriba va lo escrito, tal cual', async () => {
    for (const [q, orig] of [['pink floyd shine on you crazy diamond billka edit', t('Pink Floyd', 'Shine On You Crazy Diamond (Pts. 1-5)', 'Wish You Were Here')], ['Gustavo Santaolalla - The Journey (Cufa Edit)', t('Gustavo Santaolalla', 'The Journey', 'The Last of Us')],
      ['gustavo cerati karaoke capri remix', t('Gustavo Cerati', 'Karaoke', 'Siempre Es Hoy')], ['juanes yerbatero reggaeton remix', t('Juanes', 'Yerbatero', 'P.A.R.C.E.')], ['blue monday bootleg', t('New Order', 'Blue Monday', 'Substance')]] as const) {
      const { a } = await arriba(q, [orig])
      expect(a, q).toEqual({ tipo: 'literal', texto: q })
    }
    // ni el artista: "soda stereo bootleg" no baja lo más escuchado de Soda Stereo
    expect(elegirMejor('soda stereo bootleg', [], [{ id: '1', nombre: 'Soda Stereo', fans: 9, discos: 1, foto: null }])).toBeNull()
  })
  it('el catálogo tiene ese mismo remix: va ese, con su título entero (y no el original)', async () => {
    const orig = t('Daft Punk', 'Robot Rock', 'Human After All', '', 1), remix = t('Daft Punk', 'Robot Rock (Soulwax Remix)', 'Human After All (Remixes)', '(Soulwax Remix)', 2)
    for (const q of ['daft punk robot rock soulwax remix', 'Daft Punk - Robot Rock (Soulwax Remix)', 'robot rock soulwax remix']) {
      const { a } = await arriba(q, [orig, remix])
      expect(a?.tipo === 'tema' && a.tema.title, q).toBe('Robot Rock (Soulwax Remix)')
    }
    // otro remix del mismo tema no sirve: se pidió el de Soulwax
    const { a } = await arriba('daft punk robot rock soulwax remix', [orig, t('Daft Punk', 'Robot Rock (Maximum Overdrive Mix)', 'Human After All', '', 3)])
    expect(a?.tipo).toBe('literal')
    // y sin pedir versión, el original de siempre
    expect((await arriba('daft punk robot rock', [orig, remix])).a).toMatchObject({ tipo: 'tema', tema: { title: 'Robot Rock' } })
  })
  it('no se «corrige» lo que no está publicado ("Mambo" no pasa a "Mamba", "House" a "Horse")', async () => {
    const { h } = await arriba('loco mia rumba samba mambo dj mhark 90s club rework', [t('Loco Mía', 'Rumba, Samba, Mamba', 'Taiyo')])
    expect(h.tipo === 'resultados' && h.corregido).toBeFalsy()
    const k = await arriba("katy perry dark horse s.i.r.'s house remix", [t('Katy Perry', 'Dark Horse', 'PRISM')])
    expect(k.h.tipo === 'resultados' && k.h.corregido).toBeFalsy()
    expect(k.a).toMatchObject({ tipo: 'literal' })
    // lo mismo con otros signos no es una corrección ("Kase.O - Mitad" y "Kase.O Mitad")
    const o = await arriba('Kase.O - Mitad y Mitad (Boxinbox Remix)', [t('Kase.O', 'Mitad y Mitad (Boxinbox Remix)', 'El Círculo')])
    expect(o.h.tipo === 'resultados' && o.h.corregido).toBeFalsy()
    expect(o.a).toMatchObject({ tipo: 'tema', tema: { title: 'Mitad y Mitad (Boxinbox Remix)' } })
  })
  it('un error de tipeo de verdad se sigue corrigiendo', async () => {
    const p = deezer([], { '/search?q=charly%20garsia': { data: [] }, '/search?q=Charly%20Garc': { data: [{ ...t('Charly García', 'Demoliendo Hoteles', 'Piano Bar'), artist: { id: 3, name: 'Charly García' } }] }, '/artist/3': { id: 3, name: 'Charly García', nb_fan: 10, nb_album: 2 } })
    const h = await buscar('charly garsia', p, undefined, { conocidos: () => ['Charly García'] })
    expect(h.tipo === 'resultados' && h.corregido).toBe('Charly García')
  })
})

describe('«Tal como lo escribiste» no se repite', () => {
  const artista: Arriba = { tipo: 'artista', artista: { id: '1', nombre: 'Soda Stereo', fans: 9, discos: 1, foto: null }, cuantos: 10 }
  const unTema = (artist: string, title: string): Arriba => ({ tipo: 'tema', tema: { artist, title, album: null, duration: null, isrc: null } })
  it('lo escrito ya es el mejor resultado (sin mirar mayúsculas, tildes, signos ni espacios): sobra', () => {
    for (const q of ['Soda Stereo', '  soda   stereo ', 'SODA STEREO', 'Sóda Stéreo']) expect(escritoEsElMejor(artista, q), q).toBe(true)
    for (const q of ['virus wadu wadu', 'Virus - Wadu Wadu', 'VIRUS – wadu  wadu']) expect(escritoEsElMejor(unTema('Virus', 'Wadu Wadu'), q), q).toBe(true)
    expect(escritoEsElMejor(unTema('Daft Punk', 'Robot Rock (Soulwax Remix)'), 'daft punk robot rock soulwax remix')).toBe(true)
    expect(escritoEsElMejor(unTema('Gustavo Cerati', 'Crimen'), 'gustavo cerati - crímen')).toBe(true)
  })
  it('lo escrito es otra cosa (un edit, un remix, solo el título, algo que no está): sigue a la vista', () => {
    expect(escritoEsElMejor(artista, 'soda stereo bootleg')).toBe(false)
    expect(escritoEsElMejor(artista, 'soda')).toBe(false)
    expect(escritoEsElMejor(unTema('Daft Punk', 'Robot Rock'), 'daft punk robot rock soulwax remix')).toBe(false)
    expect(escritoEsElMejor(unTema('Virus', 'Wadu Wadu'), 'wadu wadu')).toBe(false)
    expect(escritoEsElMejor({ tipo: 'literal', texto: 'the journey cufa edit' }, 'the journey cufa edit')).toBe(false)
    expect(escritoEsElMejor(null, 'soda stereo')).toBe(false)
    expect(escritoEsElMejor(artista, '')).toBe(false)
  })
})

describe('escuchar 30 segundos no le pide nada de más a Deezer (el autor, 13/12: «si no nos abusa el uso de api de deezer»)', () => {
  it('si un tema tiene muestra viene en la misma respuesta de la búsqueda: buscar hace los mismos pedidos con muestras que sin ellas', async () => {
    const con = [t('Virus', 'Wadu Wadu', 'Wadu Wadu', '', 1), t('Virus', 'Luna de Miel', 'Locura', '', 2), t('Virus', 'Imágenes Paganas', 'Locura', '', 3)]
    const sin = con.map((x) => ({ ...x, preview: '' }))
    const a = deezer(con), b = deezer(sin)
    const ra = await buscar('virus', a, undefined, { discos: true }), rb = await buscar('virus', b, undefined, { discos: true })
    expect(a.pedidos).toEqual(b.pedidos)
    // ni un pedido por tema, ni a los servidores de audio o de imágenes: eso lo pide la pantalla, y la muestra solo al tocar el play
    expect(a.pedidos.filter((u) => /\/track\/|dzcdn\.net|preview/.test(u))).toEqual([])
    expect(a.pedidos.filter((u) => u.includes('api.deezer.com')).length).toBeLessThanOrEqual(5)
    expect(ra.tipo === 'resultados' && [ra.mejor?.tipo === 'tema' ? ra.mejor.tema : null, ...ra.temas].every((x) => !x || x.escucha === true)).toBe(true)
    expect(rb.tipo === 'resultados' && ra.tipo === 'resultados' && rb.temas.every((x) => !x.escucha) && rb.temas.length === ra.temas.length).toBe(true)
  })
})

describe('playlists y discos', () => {
  it('una playlist sin dueño no dice "de anonymous"', async () => {
    const pl = { data: [{ id: 1, title: 'Soda', nb_tracks: 40, user: { name: 'anonymous' } }, { id: 2, title: 'Stereo', nb_tracks: 30, user: { name: 'Ana' } }, { id: 3, title: 'Rock', nb_tracks: 20, creator: { name: 'Anonymous' } }] }
    const r = await buscar('soda', deezer([], { '/search/playlist?': pl }))
    expect(r.tipo === 'resultados' && r.playlists.map((x) => x.de)).toEqual([null, 'Ana', null])
  })
  it('«Un disco»: las tapas de los discos de un artista, por nombre (la lista sale de MusicBrainz y la tapa de Deezer)', async () => {
    const p = deezer([], { '/artist/9/albums': { data: [{ id: 1, title: 'Canción Animal (Remastered)', cover_medium: 'https://cdn-images.dzcdn.net/a.jpg' }, { id: 2, title: 'Canción Animal', cover_medium: 'https://cdn-images.dzcdn.net/otra.jpg' }, { id: 3, title: 'Sueño Stereo Remastered', cover_medium: 'https://cdn-images.dzcdn.net/s.jpg' }, { id: 4, title: 'Sin tapa' }] } })
    const tapas = await tapasDeArtista('9', p)
    expect(tapas).toEqual({ 'cancion animal': 'https://cdn-images.dzcdn.net/a.jpg', 'sueno stereo': 'https://cdn-images.dzcdn.net/s.jpg' })
    expect(tapas[claveDisco('Canción animal')]).toBeTruthy()
    expect(tapas[claveDisco('SUEÑO STEREO [2007 Remaster]')]).toBeTruthy()
    expect([claveDisco('Signos Remastered'), claveDisco('Nada Personal (Remastered)'), claveDisco('Dynamo - Remasterizado 2007'), claveDisco('Deluxe')]).toEqual(['signos', 'nada personal', 'dynamo', 'deluxe'])
    // un artista que no es de Deezer, o sin internet: sin tapas, sin romper
    expect(await tapasDeArtista('no-es-de-deezer', p)).toEqual({})
    expect(await tapasDeArtista('9', async () => { throw new TypeError('fetch failed') })).toEqual({})
  })
  it('los discos se piden solo si el programa los quiere; sin los en vivo ni la edición repetida', async () => {
    const discos = { data: [{ id: 1, title: 'Canción Animal', nb_tracks: 10, cover_medium: 'https://cdn-images.dzcdn.net/a.jpg', artist: { name: 'Soda Stereo' } }, { id: 2, title: 'Canción Animal Remastered', artist: { name: 'Soda Stereo' } }, { id: 3, title: 'El Ultimo Concierto A', artist: { name: 'Soda Stereo' } }] }
    const sin = deezer([], { '/search/album?': discos })
    const a = await buscar('soda stereo', sin)
    expect(a.tipo === 'resultados' && a.discos).toBeUndefined()
    expect(sin.pedidos.some((u) => u.includes('/search/album'))).toBe(false)
    const b = await buscar('soda stereo', deezer([], { '/search/album?': discos }), undefined, { discos: true })
    expect(b.tipo === 'resultados' && b.discos).toEqual([{ id: '1', titulo: 'Canción Animal', artista: 'Soda Stereo', temas: 10, tapa: 'https://cdn-images.dzcdn.net/a.jpg' }])
  })
})
