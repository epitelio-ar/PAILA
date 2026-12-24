// La tarjeta de cada disco en Discos y tapas, dibujada (E202): dice que los temas no se tocan, en cuántas carpetas va el cover.jpg, y
// si lo que se va a aplicar es otra imagen que la propuesta, muestra esa y deja sacarla. En castellano y en inglés.
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { CoverProposal } from '@paila/shared/types'
import { Tarjeta } from '../apps/paila/ui/src/AlbumsCovers'

afterEach(() => ponerIdioma('es'))
const DISCO: CoverProposal = { key: 'k', dir: 'Alan/Eye', artist: 'Alan', album: 'Eye', tracks: 10, current: { width: 500, height: 499, trackId: 1 }, without: 0, folder: null,
  proposed: { sha: 'delostemas', width: 500, height: 499, bytes: 1000, source: 'la que ya llevan los temas' }, embed: 0, folderFile: true, carpetas: 1, windowsFolder: false, why: null, ids: [1, 2] }
const nada = () => {}
const dibujar = (p: Partial<CoverProposal>) => renderToStaticMarkup(<Tarjeta p={{ ...DISCO, ...p }} tildada modo="todos" onTildar={nada} onModo={nada} onDejar={nada} onSacar={nada} />)

describe('la tarjeta de un disco en Discos y tapas', () => {
  it('solo la carpeta: dice que los temas no se tocan y de dónde sale la imagen, no «En 0 de 10 temas»', () => {
    const h = dibujar({})
    expect(h).toContain('Los temas no se tocan: solo cover.jpg en la carpeta')
    expect(h).toContain('la que ya llevan los temas')
    expect(h).toContain('paila://tapa/delostemas')
    expect(h).toContain('type="checkbox"')
    expect(h).not.toContain('En 0 de')
  })
  it('un disco doble dice en cuántas carpetas, también cuando va a los temas', () => {
    expect(dibujar({ carpetas: 2 })).toContain('solo cover.jpg en 2 carpetas')
    expect(dibujar({ embed: 10, carpetas: 2 })).toContain('En 10 de 10 temas + cover.jpg en 2 carpetas')
    expect(dibujar({ embed: 10 })).toMatch(/En 10 de 10 temas \+ cover\.jpg</)
    ponerIdioma('en')
    expect(dibujar({ carpetas: 2 })).toContain('only cover.jpg in 2 folders')
  })
  it('lo que se va a aplicar es otra imagen: se ve esa y no la propuesta, sin casilla y con «Sacarla»', () => {
    const p = { staged: true, enLista: [{ sha: 'ajena', width: 599, height: 591, temas: 0, carpetas: 1, vistos: [] }] }
    const h = dibujar(p)
    expect(h).toContain('paila://tapa/ajena')
    expect(h).toContain('599×591')
    expect(h).not.toContain('paila://tapa/delostemas')
    expect(h).not.toContain('type="checkbox"')
    expect(h).toContain('Ya está para aplicar: es la que elegiste antes')
    expect(h).toContain('Sacarla de lo que vas a aplicar')
    ponerIdioma('en')
    expect(dibujar(p)).toContain('Take it out of what you are going to apply')
  })
  it('la misma que se propone, ya sumada: «Ya está para aplicar», sin «Sacarla»', () => {
    const h = dibujar({ staged: true })
    expect(h).toContain('paila://tapa/delostemas')
    expect(h).toContain('Ya está para aplicar')
    expect(h).not.toContain('Sacarla')
  })
})
