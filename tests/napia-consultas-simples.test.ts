// Las búsquedas más simples que NAPIA prueba sola antes de decir «nadie lo tiene» (el autor, 14/12: en Soulseek los archivos tienen
// nombres más sencillos que los oficiales). Sin red ni reloj: son funciones de texto. Casos reales de su lista.
import { describe, expect, it } from 'vitest'
import { A_FONDO, RONDAS, aFondoDe, consultasPorRonda, consultasSimples, otraVuelta, palabrasClave, primerArtista, siguienteRonda } from '@paila/core/sockseek/otra-vuelta'
import type { TrackProgress } from '@paila/shared/napia'

const q = (artist: string, title: string) => consultasSimples({ artist, title }).map((b) => `${b.artist} - ${b.title}`)
const falta = (artist: string, title: string): TrackProgress => ({ artist, title, state: 'noEncontrado', percent: null, detail: null, path: null, format: null, motivo: 'NoSearchResults' })

describe('las búsquedas simples, de la más parecida a la más simple', () => {
  it('Indio Solari: el artista corto, sin tildes y con las palabras que distinguen el título', () => {
    expect(q('Indio Solari y los Fundamentalistas del Aire Acondicionado', 'El tío Alberto en el Día de la Bici')).toEqual([
      'Indio Solari - El tío Alberto en el Día de la Bici',
      'Indio Solari - El tio Alberto en el Dia de la Bici',
      'Indio Solari - tio Alberto Dia Bici',
    ])
  })
  it('Duki & Justin Quiles & Bizarrap: sin «Prod. By…», y después solo el primer artista', () => {
    expect(q('Duki & Justin Quiles & Bizarrap', 'Unfollow (Prod. By Justin Quiles & Mauro Ezequiel Lombardo)')).toEqual([
      'Duki & Justin Quiles & Bizarrap - Unfollow', 'Duki - Unfollow',
    ])
  })
  it('Franco Smith: sin «(Original Mix)» ni el sello entre corchetes', () => {
    expect(q('Franco Smith', 'Galaxy (Original Mix) [IAMT RED]')).toEqual(['Franco Smith - Galaxy'])
  })
  it('Bhavi ft. Seven Kayne: sin el feat. ni «Prod. by»', () => {
    expect(q('Bhavi ft. Seven Kayne', 'Besame (Prod. by Halpe)')).toEqual(['Bhavi - Besame'])
  })
  it('cada ronda conserva su lugar (la repetida queda vacía), para saber cuál usar y con qué opciones', () => {
    const r = consultasPorRonda({ artist: 'Duki & Justin Quiles & Bizarrap', title: 'Unfollow (Prod. By Justin Quiles & Mauro Ezequiel Lombardo)' })
    expect(r.map((b) => b && b.artist)).toEqual(['Duki & Justin Quiles & Bizarrap', 'Duki', null, null])
    expect(r).toHaveLength(RONDAS)
  })
  it('no cambia de versión: un remix sigue siendo el remix', () => {
    expect(q('Kaleb Di Masi', 'Turraka (Remix)').every((s) => /Remix/.test(s))).toBe(true)
  })
  it('un grupo con coma no se parte; un dúo sí en la ronda del primer artista', () => {
    expect(primerArtista('Earth, Wind & Fire, The Emotions')).toBe('Earth, Wind & Fire')
    expect(primerArtista('Bad Bunny x Jhay Cortez')).toBe('Bad Bunny')
    expect(primerArtista('Duki & Bizarrap')).toBe('Duki')
  })
  it('las palabras clave: 3 o 4, sin tildes ni palabras vacías; si sobran, las más largas en su orden', () => {
    expect(palabrasClave('El tío Alberto en el Día de la Bici')).toBe('tio Alberto Dia Bici')
    expect(palabrasClave('Rebelde, agitador y revolucionario del barrio')).toBe('Rebelde agitador revolucionario barrio')
    expect(palabrasClave('Besame')).toBe('Besame')
  })
})

describe('las rondas de la otra vuelta sola', () => {
  const pedidos = [{ artist: 'Indio Solari y los Fundamentalistas del Aire Acondicionado', title: 'El tío Alberto en el Día de la Bici', album: 'Pajaritos', duration: 250 }]
  const t0 = [falta(pedidos[0].artist, pedidos[0].title)]

  it('tras una lista normal, la primera ronda; sin tocar el artista ni el título más de lo debido', () => {
    const r = siguienteRonda({ reintento: false }, t0, pedidos)!
    expect(r.ronda).toBe(0)
    expect(r.tracks.map((t) => `${t.artist} - ${t.title}`)).toEqual(['Indio Solari - El tío Alberto en el Día de la Bici'])
    // el disco y la duración viajan: con eso la revisión sigue descartando otro tema
    expect(r.tracks[0]).toMatchObject({ album: 'Pajaritos', duration: 250, origen: { artist: pedidos[0].artist, title: pedidos[0].title } })
  })
  it('si esa ronda tampoco lo trae, la siguiente parte del tema original, no de la búsqueda ya simplificada', () => {
    const r0 = siguienteRonda({ reintento: false }, t0, pedidos)!
    const t1 = r0.tracks.map((t) => falta(t.artist, t.title))
    const r1 = siguienteRonda({ reintento: true, ronda: 0 }, t1, r0.tracks)!
    // la ronda 1 (el primer artista solo) repetiría la 0 con este artista: se salta
    expect(r1.ronda).toBe(2)
    expect(r1.tracks[0]).toMatchObject({ artist: 'Indio Solari', title: 'El tio Alberto en el Dia de la Bici' })
    const r2 = siguienteRonda({ reintento: true, ronda: 2 }, r1.tracks.map((t) => falta(t.artist, t.title)), r1.tracks)!
    expect(r2).toMatchObject({ ronda: 3, tracks: [{ title: 'tio Alberto Dia Bici', origen: { title: pedidos[0].title } }] })
    // se acaba: no hay más rondas
    expect(siguienteRonda({ reintento: true, ronda: 3 }, r2.tracks.map((t) => falta(t.artist, t.title)), r2.tracks)).toBeNull()
  })
  it('lo que no repite la ronda anterior se salta; un reintento a mano no encadena rondas', () => {
    const solo = [{ artist: 'Franco Smith', title: 'Galaxy (Original Mix) [IAMT RED]', album: null, duration: null }]
    const r = siguienteRonda({ reintento: false }, [falta(solo[0].artist, solo[0].title)], solo)!
    expect(siguienteRonda({ reintento: true, ronda: r.ronda }, r.tracks.map((t) => falta(t.artist, t.title)), r.tracks)).toBeNull()
    expect(siguienteRonda({ reintento: true }, t0, pedidos)).toBeNull()
  })
  it('cada ronda respeta el tope de búsquedas por lista (el cupo de Soulseek)', () => {
    const muchos = Array.from({ length: 400 }, (_, i) => falta('El Bordo', `Tema número ${i}`))
    expect(otraVuelta(muchos, [], 150, 1).length).toBeLessThanOrEqual(150)
  })
  it('la ronda de las palabras clave no pide el título entero en el archivo; las demás, sí', () => {
    expect(aFondoDe(0)).toContain('--strict-title')
    expect(aFondoDe(RONDAS - 1)).not.toContain('--strict-title')
    expect(aFondoDe(undefined)).toEqual(A_FONDO)
  })
})
