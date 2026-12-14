// La otra vuelta sola de NAPIA (core/sockseek/otra-vuelta.ts), con los temas que de verdad no consiguió en la PC del autor
// (docs/pruebas/datos-nombres-2026-12-08/historial.json): lo que dio "nadie lo tiene" se vuelve a buscar solo y a fondo.
import { describe, expect, it } from 'vitest'
import { A_FONDO, MAX_OTRA_VUELTA, artistaCorto, artistaLimpio, busquedaLimpia, otraVuelta, sinConexion } from '@paila/core/sockseek/otra-vuelta'
import type { TrackProgress } from '@paila/shared/napia'

const falta = (artist: string, title: string, motivo = 'NoSearchResults', state: TrackProgress['state'] = 'noEncontrado'): TrackProgress =>
  ({ artist, title, state, percent: null, detail: null, path: null, format: null, motivo })
const pedido = (artist: string, title: string, album: string | null = null, duration: number | null = null) => ({ artist, title, album, duration })

describe('NAPIA: la otra vuelta sola', () => {
  it('sockseek a fondo: busca también por el disco y por el título, con el título en el archivo, sin tocar el límite de búsquedas', () => {
    expect(A_FONDO).toEqual(expect.arrayContaining(['--desperate', '--strict-title', '--pref-strict-artist', '--remove-brackets']))
    // sin mirar el artista traía temas de otros con el mismo título (Foo Fighters por Ariana Grande, prueba real 08/12)
    expect(A_FONDO).not.toContain('--artist-maybe-wrong')
    expect(A_FONDO).not.toContain('--fallback-level') // no existe en sockseek 3.0.6: lo hacía salir sin buscar nada (08/12)
    expect(A_FONDO.join(' ')).not.toMatch(/searches-per-time|fast-search/)
  })

  it('limpia lo que nadie escribe en Soulseek, sin cambiar de versión', () => {
    expect(busquedaLimpia({ artist: 'Alphaville', title: 'Big in Japan (Single Version; 2019 Remaster)' }).title).not.toMatch(/Remaster/)
    expect(busquedaLimpia({ artist: 'Bhavi ft. Seven Kayne', title: 'Besame (Prod. by Halpe)' })).toEqual({ artist: 'Bhavi', title: 'Besame' })
    // "Earth, Wind & Fire" no se parte en la coma: sockseek a fondo prueba cada artista solo
    expect(busquedaLimpia({ artist: 'Earth, Wind & Fire, The Emotions', title: 'Boogie Wonderland (with The Emotions)' })).toEqual({ artist: 'Earth, Wind & Fire, The Emotions', title: 'Boogie Wonderland' })
    // la versión se queda: si pediste el remix, se busca el remix
    expect(busquedaLimpia({ artist: 'Kaleb Di Masi, Locura Mix', title: 'Turraka (Remix)' }).title).toMatch(/Remix/)
    expect(artistaLimpio('Las pastillas del abuelo (DJ NEK)')).toBe('Las pastillas del abuelo')
    expect(artistaLimpio('Héctor  El Father')).toBe('Héctor El Father')
    // la forma corta del artista con banda (en Soulseek muchas carpetas dicen solo esa)
    expect(artistaCorto('Indio Solari y los Fundamentalistas del Aire Acondicionado')).toBe('Indio Solari')
    expect(artistaCorto('Bob Marley & The Wailers')).toBe('Bob Marley')
    expect(artistaCorto('Patricio Rey y sus Redonditos de Ricota')).toBe('Patricio Rey')
    expect(artistaCorto('Tom Petty and the Heartbreakers')).toBe('Tom Petty')
    expect(artistaCorto('Danny & The T-Birds')).toBe('Danny & The T-Birds') // "Danny" solo es demasiado poco
    expect(artistaCorto('Simon & Garfunkel')).toBe('Simon & Garfunkel')
    expect(artistaCorto('Wisin y Yandel')).toBe('Wisin y Yandel')
    expect(busquedaLimpia({ artist: 'Indio Solari y Los Fundamentalistas del Aire Acondicionado', title: 'Martinis y Tafiroles' })).toEqual({ artist: 'Indio Solari', title: 'Martinis y Tafiroles' })
  })

  it('vuelve a buscar lo que nadie tenía con ese nombre, no lo que estaba en mala calidad o sin conexión', () => {
    const tracks = [
      falta('Ariana Grande', 'sweetener'), falta('Ariana Grande', 'better off'), falta('Alma Fuerte', 'Buitres'),
      falta('LED ZEPELLIN', 'In The Evening'), falta('Ale Ceberio', 'Guitarras Blancas', 'NoSuitableFileFound'),
      falta('Plan B', 'Mi vecinita', 'AllDownloadsFailed', 'fallo'), falta('YSY A', 'Linaje', 'InvalidSearchString'),
      { ...falta('Callejeros', 'Prohibido'), state: 'bajado' as const, motivo: null },
    ]
    const otra = otraVuelta(tracks, [pedido('Ariana Grande', 'sweetener', 'Sweetener', 209)])
    expect(otra.map((t) => `${t.artist} - ${t.title}`)).toEqual(['Ariana Grande - sweetener', 'Ariana Grande - better off', 'Alma Fuerte - Buitres', 'LED ZEPELLIN - In The Evening', 'YSY A - Linaje'])
    // el disco y la duración del pedido viajan: con eso sockseek elige bien cuando busca solo por el título
    expect(otra[0]).toMatchObject({ album: 'Sweetener', duration: 209 })
  })

  it('sin repetidos y con tope (cada búsqueda gasta del cupo de Soulseek)', () => {
    const muchos = Array.from({ length: MAX_OTRA_VUELTA + 40 }, (_, i) => falta('El Bordo', `Tema ${i}`))
    expect(otraVuelta([...muchos, falta('El Bordo', 'Tema 0')], [])).toHaveLength(MAX_OTRA_VUELTA)
    expect(otraVuelta([falta('Gloria Gaynor', 'I Will Survive (1981 Re-recording)'), falta('Gloria Gaynor', 'I Will Survive')], [])).toHaveLength(1)
  })
  it('con la conexión cortada, "nadie lo tiene" pasa a "no se pudo buscar" (El Bordo, La Mancha de Rolando: 05/12)', () => {
    const tracks = [falta('El Bordo', 'Así'), falta('La Mancha de Rolando', 'Arde la ciudad'), falta('X', 'Y', 'AllDownloadsFailed', 'fallo'), falta('A', 'B', 'NoSuitableFileFound')]
    expect(sinConexion(tracks, null)).toBe(0)
    expect(sinConexion(tracks, 'pausaBusquedas')).toBe(0) // la pausa de búsquedas no corta la conexión
    expect(tracks[0].state).toBe('noEncontrado')
    expect(sinConexion(tracks, 'caido')).toBe(2)
    expect(tracks.slice(0, 2).map((t) => [t.state, t.motivo])).toEqual([['fallo', 'NoSePudoBuscar'], ['fallo', 'NoSePudoBuscar']])
    expect(tracks[3].state).toBe('noEncontrado') // se encontró en otra calidad: eso sí pasó
    // y ya no van a la otra vuelta (se buscaría sin conexión otra vez)
    expect(otraVuelta(tracks, [])).toEqual([])
  })
})

describe('NAPIA: cómo se llama la búsqueda a fondo (el autor, 10/12: «Otra vuelta sola» no le gustaba)', () => {
  it('la lista nueva se llama «Búsqueda a fondo» y las guardadas con el nombre de antes se reconocen igual', async () => {
    const { OTRA_VUELTA } = await import('@paila/core/sockseek/otra-vuelta')
    const { esAFondo } = await import('@paila/shared/napia')
    expect(OTRA_VUELTA).toBe('Búsqueda a fondo')
    expect(esAFondo(OTRA_VUELTA)).toBe(true)
    expect(esAFondo('Otra vuelta sola')).toBe(true)
    expect(esAFondo('Spotify')).toBe(false)
  })
})
