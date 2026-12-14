// Lo que parece tocable lleva a algún lado (el autor, 14/12: "al apretar sobre álbum en búsqueda no lleva al álbum"):
// el disco de un tema de internet abre ese disco (NAPIA), y Ctrl+K ofrece los discos que ya tenés y lleva a ellos en Tu música.
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { tema } from '@paila/core/buscar'
import { abrirDisco } from '../packages/diseno/src/BuscarVista'
import { discosComoComandos } from '../apps/paila/ui/src/palette-buscar'

describe('discos tocables', () => {
  it('un tema de Deezer trae el número de su disco', () => {
    const t = tema({ id: 1, title: 'Zoom', artist: { name: 'Soda Stereo' }, album: { id: 77, title: 'Signos' } })
    expect(t.albumId).toBe('77')
    expect(tema({ id: 2, title: 'x', album: { id: 5, title: 'Grandes éxitos' } }).albumId).toBeUndefined() // compilado: sin disco
  })
  it('tocar el disco de un tema abre ese disco; sin número o sin forma de abrirlo, no se ofrece', () => {
    const onDisco = vi.fn()
    const t = { artist: 'Soda Stereo', title: 'Zoom', album: 'Signos', albumId: '77', duration: null, isrc: null, tapa: 'u' }
    abrirDisco({ onDisco }, t)!()
    expect(onDisco).toHaveBeenCalledWith({ id: '77', titulo: 'Signos', artista: 'Soda Stereo', temas: 0, tapa: 'u' })
    expect(abrirDisco({ onDisco }, { ...t, albumId: undefined })).toBeUndefined()
    expect(abrirDisco({}, t)).toBeUndefined()
  })
  it('Ctrl+K: un disco tuyo lleva a ese disco en Tu música', () => {
    const ir = vi.fn()
    const cs = discosComoComandos([{ nombre: 'Signos', artista: 'Soda Stereo', temas: 9 }], (h) => `Disco · ${h}`, ir)
    expect(cs).toHaveLength(1)
    cs[0].run()
    expect(ir).toHaveBeenCalledWith('Signos')
  })
  it('Ctrl+K no rebota: la lista solo se desplaza con el teclado, no al pasar el mouse', () => {
    const src = readFileSync('apps/paila/ui/src/CommandPalette.tsx', 'utf8')
    expect(src).toMatch(/if \(conTeclado\.current\)/)
  })
})
