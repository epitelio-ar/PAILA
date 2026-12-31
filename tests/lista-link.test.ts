// «Traer una lista»: pegar un CSV de Exportify no es pegar un link de Spotify (hallazgo 7, 02/11): el CSV nombra «spotify:album:…» en cada fila.
import { describe, expect, it } from 'vitest'
import { linkDeDeezer, linkDeSpotify } from '../apps/paila/ui/src/listaLink'

describe('linkDeSpotify', () => {
  it('un link solo, de playlist o disco', () => {
    expect(linkDeSpotify('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc')).toBe('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')
    expect(linkDeSpotify('  spotify:album:4aawyAB9vmqN3uQ7FjRGTy \n')).toBe('spotify:album:4aawyAB9vmqN3uQ7FjRGTy')
  })
  it('un CSV de Exportify pegado entero no es un link', () => {
    const csv = ['Track URI,Track Name,Album URI,Artist Name(s)', 'spotify:track:1,Tema,spotify:album:4aawyAB9vmqN3uQ7FjRGTy,Soda Stereo', 'spotify:track:2,Otro,spotify:album:4aawyAB9vmqN3uQ7FjRGTy,Soda Stereo'].join('\n')
    expect(linkDeSpotify(csv)).toBeNull()
  })
  it('un CSV de un solo renglón con la cabecera tampoco, ni texto cualquiera', () => {
    expect(linkDeSpotify('Soda Stereo - De música ligera')).toBeNull()
    expect(linkDeSpotify('')).toBeNull()
  })
})

describe('linkDeDeezer: pegado en el cuadro grande, va a la caja de arriba', () => {
  it('una playlist, un disco, un tema o el link corto, solos', () => {
    for (const l of ['https://www.deezer.com/es/playlist/908622995', 'https://deezer.com/album/302127?utm_source=x', 'https://link.deezer.com/s/abc123', 'https://deezer.page.link/AbC']) expect(linkDeDeezer(` ${l}\n`)).toBe(l)
  })
  it('una lista que nombra links, otro sitio o texto cualquiera, no', () => {
    for (const x of ['https://www.deezer.com/es/playlist/1\nhttps://www.deezer.com/es/playlist/2', 'Soda Stereo - Signos', 'https://nodeezer.com/playlist/1', 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', '']) expect(linkDeDeezer(x)).toBeNull()
  })
})
