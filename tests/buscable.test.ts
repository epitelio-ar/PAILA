// A NAPIA y a sockseek no van los temas que no se pueden buscar: sin artista y con un título de pista genérico. En la prueba
// de la persona 1 (31/10/2026) NAPIA buscó "AudioTrack 08" sin artista y, claro, nadie lo tenía.
import { describe, expect, it } from 'vitest'
import { sePuedeBuscar } from '@paila/core/wanted'
import { alDerecho } from '@paila/core/buscable'
import { ArtistSpelling } from '@paila/core/artists'

describe('qué se puede buscar en Soulseek', () => {
  it('sin artista y con nombre de pista genérico, no', () => {
    for (const title of ['AudioTrack 08', 'Track 01', 'track01', 'Pista 3', 'Tema 12', '07', '', '  '])
      expect(sePuedeBuscar({ artist: '', title }), title).toBe(false)
    expect(sePuedeBuscar({ artist: null, title: null })).toBe(false)
  })
  it('con artista, o con un título de verdad, sí', () => {
    expect(sePuedeBuscar({ artist: '', title: 'Muchachos, hoy nos volvimos a ilusionar' })).toBe(true)
    expect(sePuedeBuscar({ artist: 'Blink-182', title: '7' })).toBe(true)
    expect(sePuedeBuscar({ artist: 'Los Gardelitos', title: 'Los Querandíes' })).toBe(true)
    expect(sePuedeBuscar({ artist: '', title: 'Track 01 (Remix de Juan)' })).toBe(true)
    expect(sePuedeBuscar({ artist: 'Alguien', title: '' })).toBe(false)
  })
  it('sin artista: ni audios de WhatsApp, ni pistas separadas, ni tomas propias, ni títulos de una o dos palabras (historial real, 08/12)', () => {
    for (const title of ['WhatsApp Audio 2024-09-13 at 09.33.59', 'NO_VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_',
      'VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_', '#1 inicio desolacion', '#2 Encuentro_032745', '054064116-night-rider', 'Salvaje', 'Amor Infiel'])
      expect(sePuedeBuscar({ artist: '', title }), title).toBe(false)
    // con el artista adentro del título, o tres palabras o más, sí: el pedido tiene con qué buscarse
    for (const title of ['Luis Miguel Será que no me amas (HOUSE REMIX)', '2) Natalia Lafourcade   Nunca es suficiente', 'Back to Black'])
      expect(sePuedeBuscar({ artist: '', title }), title).toBe(true)
    // con artista, cualquier título sigue valiendo
    expect(sePuedeBuscar({ artist: 'Bad Bunny', title: 'Amorfoda' })).toBe(true)
  })
  it('al revés: si el título es un artista que tu biblioteca conoce y el artista no, se busca dado vuelta (historial real, 08/12)', () => {
    const spell = new ArtistSpelling()
    for (const a of ['Los Gardelitos', 'Los Gardelitos', 'La Nueva Luna', 'La Nueva Luna', 'Sis', 'Sis', 'La Renga', 'La Renga']) spell.addTag(a)
    expect(alDerecho({ artist: 'Anabel', title: 'Los Gardelitos' }, spell)).toEqual({ artist: 'Los Gardelitos', title: 'Anabel' })
    expect(alDerecho({ artist: 'Dime', title: 'La Nueva Luna' }, spell)).toEqual({ artist: 'La Nueva Luna', title: 'Dime' })
    // derecho, igual
    expect(alDerecho({ artist: 'Los Gardelitos', title: 'Amor de Contramano' }, spell)).toEqual({ artist: 'Los Gardelitos', title: 'Amor de Contramano' })
    // los dos conocidos (un tema que se llama como otra banda), un título corto o un feat.: no se toca
    expect(alDerecho({ artist: 'La Renga', title: 'Los Gardelitos' }, spell).artist).toBe('La Renga')
    expect(alDerecho({ artist: 'Desconocido', title: 'Sis' }, spell).artist).toBe('Desconocido')
    expect(alDerecho({ artist: 'Anabel ft. Otro', title: 'Los Gardelitos' }, spell).artist).toBe('Anabel ft. Otro')
  })
})
