// E134 (20/12): los nombres oficiales que cambian una o dos letras de una palabra, o dejan afuera a un artista, no entran
// tildados (core/tidy-official.ts). Casos reales de los cambios pendientes del 19/12.
import { describe, expect, it } from 'vitest'
import { cambioDeLetras, escriben, pierdeArtista } from '@paila/core/tidy-official'
import { decideTrack } from '@paila/core/official'
import type { RecHit } from '@paila/core/online/hits'

const rec = (source: RecHit['source'], artist: string, title: string): RecHit => ({ source, title, credit: [{ name: artist, join: '' }], length: 200 })

describe('nombres oficiales que empeoran', () => {
  it('una o dos letras cambiadas en una palabra van a mirar a mano', () => {
    expect(cambioDeLetras('Techno La Droga (Version 4.0)', 'Tichno La Droga')).toBe(true)
    expect(cambioDeLetras('Revolucion', 'Reevolución')).toBe(true)
    expect(cambioDeLetras('Magalenha', 'Magdelenha')).toBe(true)
    expect(cambioDeLetras('Legalícenla', 'Legalizenla')).toBe(true)
    expect(cambioDeLetras('Buick MacKane (Big Dumb Sex) [Medley]', 'Buick Makane (Big Dumb Sex) [Medley]')).toBe(true)
  })
  it('tildes, mayúsculas, signos, palabras que se agregan o un nombre vacío no cuentan', () => {
    expect(cambioDeLetras('Nunca Sere Policia', 'Nunca Seré Policía')).toBe(false)
    expect(cambioDeLetras('Mancha De Rolando', 'La Mancha de Rolando')).toBe(false)
    expect(cambioDeLetras('Angel y Khriz', 'Ángel & Khriz')).toBe(false)
    expect(cambioDeLetras(null, 'Cualquiera')).toBe(false)
  })
  it('con dos fuentes que lo escriben igual, una corrección de letras entra (Paradise, Led Zeppelin); Discogs no cuenta', () => {
    expect(cambioDeLetras('Paradice City', 'Paradise City')).toBe(true)
    expect(escriben({ sources: ['musicbrainz', 'deezer'] })).toBe(2)
    expect(escriben({ sources: ['musicbrainz', 'discogs'] })).toBe(1)
    expect(escriben({ sources: ['acoustid'] })).toBe(1)
    const d = decideTrack({ id: 1, artist: 'Led Zepelin', title: 'Kashmir', duration: 200 }, { artists: [], recs: { musicbrainz: [rec('musicbrainz', 'Led Zeppelin', 'Kashmir')], deezer: [rec('deezer', 'Led Zeppelin', 'Kashmir')] } })
    const f = d.found.find((x) => x.field === 'artist')!
    expect([f.to, f.conf, cambioDeLetras('Led Zepelin', f.to), escriben(f)]).toEqual(['Led Zeppelin', 'alta', true, 2])
  })
  it('un artista que se pierde de la lista', () => {
    expect(pierdeArtista('artist', 'T78, Dino Maggiorana', 'Dino Maggiorana')).toBe(true)
    expect(pierdeArtista('artist', 'La Champions Liga', 'Hernán y La Champions Liga')).toBe(false)
    expect(pierdeArtista('title', 'A, B', 'B')).toBe(false)
  })
})
