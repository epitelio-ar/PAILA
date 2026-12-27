// El costado: al arrastrar un tema, las playlists fijadas no se mueven; y el aviso de un disco que falta se entiende y se lee entero.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { alArrastrar } from '../apps/paila/ui/src/Sidebar'
import { sinConectar } from '../apps/paila/ui/src/sinConectar'

const css = readFileSync('apps/paila/ui/src/styles/ventana.css', 'utf8')

describe('arrastrar un tema a una playlist', () => {
  it('las fijadas quedan primeras y en su orden; las demás, debajo, sin repetir ni perder ninguna', () => {
    expect(alArrastrar([57, 3, 12], [1, 3, 12, 40, 57])).toEqual([57, 3, 12, 1, 40])
    expect(alArrastrar([], [1, 2])).toEqual([1, 2])
  })
  it('la caja que las junta no ocupa lugar (una raya de borde corría todo un píxel)', () => {
    const caja = /\.side-pl-todas \{([^}]*)\}/.exec(css)![1]
    expect(caja).not.toMatch(/border:|padding|margin/)
  })
})

describe('un disco sin conectar', () => {
  it('con su nombre; sin nombre, con su letra; nunca la ruta sola', () => {
    expect(sinConectar({ volumeLabel: 'SSD EXTERNO', path: 'F:\\Música' })).toBe('SSD EXTERNO no está conectado')
    expect(sinConectar({ volumeLabel: '', path: 'f:\\Música' })).toBe('El disco F: no está conectado')
    expect(sinConectar({ volumeLabel: '', path: '/Volumes/x' })).toBe('Un disco no está conectado')
  })
  it('baja de renglón en vez de cortarse', () => { expect(css).toMatch(/\.side-disco \.side-label \{ white-space: normal/) })
})
