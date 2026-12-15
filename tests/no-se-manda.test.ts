// Lo que no se manda a NAPIA al armar «Mejorar calidad»: casos reales de la bajada del 14/12 (47 «Nadie lo tiene» de 853, tropiezos de NAPIA).
import { describe, expect, it } from 'vitest'
import { ArtistSpelling } from '@paila/core/artists'
import { clasificar, partirLista, separarArtista } from '@paila/core/no-se-manda'

const spell = new ArtistSpelling()
for (const a of ['Luis Miguel', 'Luis Miguel', 'Natalia Lafourcade', 'Natalia Lafourcade', 'Nathy Peluso', 'Nathy Peluso']) spell.addTag(a)
const afuera = (artist: string, title: string, kind?: string) => { const c = clasificar({ artist, title }, spell, kind); return 'afuera' in c ? c.afuera : null }

describe('qué no se manda a NAPIA', () => {
  it('sin artista que se pueda deducir: afuera', () => {
    expect(afuera('', 'Oriental Voice Soundscape')).toBe('sinArtista')
    expect(afuera('', 'Mission Impossible Theme Song | EPIC VERSION (Dead Reckoning Soundtrack)')).toBe('sinArtista')
    expect(afuera('', 'Back to Black')).toBe('sinArtista')
  })
  it('con el artista adentro del título: se manda con el artista separado', () => {
    expect(clasificar({ artist: '', title: 'Luis Miguel Será que no me amas (HOUSE REMIX)' }, spell)).toEqual({ manda: { artist: 'Luis Miguel', title: 'Será que no me amas (HOUSE REMIX)' } })
    expect(separarArtista('2) Natalia Lafourcade   Nunca es suficiente', spell)).toEqual({ artist: 'Natalia Lafourcade', title: 'Nunca es suficiente' })
    expect(separarArtista('Natalia Lafourcade - Algo', spell)).toEqual({ artist: 'Natalia Lafourcade', title: 'Algo' })
    expect(separarArtista('Luis Miguel Será que no me amas LETRA', spell)).toBeNull() // un título de YouTube: no se adivina
    // sin biblioteca que lo conozca, no se inventa
    expect(separarArtista('Luis Miguel Será que no me amas', null)).toBeNull()
  })
  it('karaoke: afuera aunque se pueda deducir el artista', () => {
    expect(afuera('', 'Nathy Peluso Vivir Así Es Morir De Amor Karaoke Instrumenta')).toBe('karaoke')
  })
  it('títulos genéricos, aunque tengan artista', () => {
    expect(afuera('El Bordo', 'Pista 12')).toBe('tituloGenerico')
    expect(afuera('El Bordo', 'Track11')).toBe('tituloGenerico')
    expect(afuera('Alguien', '')).toBe('tituloGenerico')
  })
  it('artista falso o genérico', () => {
    expect(afuera('Cumbia y Cuarteto', 'WALTER OLMOS POR LO QUE YO TE QUIERO')).toBe('artistaGenerico')
    expect(afuera('Efectos de Sonido', 'Sirena De Alarma De Bombardeo 2')).toBe('artistaGenerico')
    expect(afuera('Varios', 'Algo')).toBe('artistaGenerico')
    expect(afuera('Unknown', 'Algo')).toBe('artistaGenerico')
    expect(afuera('rengueravieja', 'Sumo (Telfonos / White Trash)')).toBe('artistaFalso')
    expect(afuera('Lali, mejores momentos', '1 amor (Lali)')).toBe('artistaFalso')
  })
  it('producciones propias', () => {
    expect(afuera("Heel'in Ya", '1_1_21, 6.32 PM (Mastered with Aurora at 50pct)')).toBe('propio')
    expect(afuera('Kendrick lamar feat. dr. dre', 'type beat-mind expansion')).toBe('propio')
  })
  it('Producción, Inéditos y Sets (colecciones de PAILA)', () => {
    for (const k of ['produccion', 'proyectos', 'sets']) expect(afuera('Alguien', 'Un tema', k)).toBe('coleccion')
    expect(afuera('Alguien', 'Un tema', 'musica')).toBeNull()
  })
  it('lo normal sigue yendo', () => {
    for (const [a, t] of [['Las Pastillas Del Abuelo', 'Muchas cosas'], ['Alma Fuerte', 'Buitres'], ['Malpaso', 'Simple'], ['Blink-182', '7'], ['Duki feat. Ysy A, Neo Pistea', 'Xanax'], ['Bhavi ft. Seven Kayne', 'Besame (Prod. by Halpe)']])
      expect(afuera(a, t), `${a} - ${t}`).toBeNull()
  })
  it('partirLista: los que van (separados) y los que quedan afuera con su motivo', () => {
    const r = partirLista([{ artist: 'Malpaso', title: 'Simple' }, { artist: '', title: 'Luis Miguel Será que no me amas' }, { artist: 'El Bordo', title: 'Pista 12' }], spell)
    expect(r.van).toEqual([{ artist: 'Malpaso', title: 'Simple' }, { artist: 'Luis Miguel', title: 'Será que no me amas' }])
    expect(r.afuera.map((a) => a.motivo)).toEqual(['tituloGenerico'])
  })
})
