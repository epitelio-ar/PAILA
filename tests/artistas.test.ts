// La pantalla Artistas: cuántos hay, qué tiene cada uno y que su caja diga lo mismo que su página (shared/discos.ts, artistasDe).
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { artistasDeEntrada, listaDeArtistas, paginaDeArtista } from '@paila/shared/discos'
import { esDelArtista } from '@paila/shared/orden-discos'
import { libraryStats } from '@paila/shared/tableview'
import type { Track } from '@paila/shared/types'

let id = 0
const t = (o: Partial<Track>): Track => ({
  id: ++id, rootId: 1, rel: `s/${id}.mp3`, kind: 'musica', ext: 'mp3', codec: 'mp3', sampleRate: 44100, bits: null, channels: 2, kbps: 320, duration: 200,
  artist: null, albumArtist: null, title: `Tema ${id}`, album: null, track: null, year: null, genre: null, size: 1, mtime: 1, error: null, grade: null, isLabel: null, flags: null,
  effKbps: null, cutoff: null, lufs: null, bpm: null, musicKey: null, camelot: null, energy: null, missing: null, tempo: null, grid: null, ...o,
} as Track)
const disco = (artist: string, album: string, n: number, o: Partial<Track> = {}) => Array.from({ length: n }, (_, i) => t({ artist, album, track: String(i + 1), rel: `${artist}/${album}/${i}.mp3`, ...o }))
const nombres = (ts: Track[]) => listaDeArtistas(ts).map((a) => a.nombre)

describe('Artistas', () => {
  it('la caja dice lo mismo que la página de cada uno, con los «feat.» y los créditos compartidos', () => {
    const ts = [...disco('Marea', 'Sal', 4), ...disco('The Faroles', 'Alba', 3), t({ artist: 'Marea feat. Luvli' }), t({ artist: 'Luvli, Marea' }), t({ artist: 'Luvli' }), ...disco('Varios', 'Enganchados', 3, { albumArtist: 'Varios Artistas' })]
    const lista = listaDeArtistas(ts)
    expect(lista.map((a) => [a.nombre, a.discos, a.ids.length])).toEqual([['The Faroles', 1, 3], ['Luvli', 0, 3], ['Marea', 1, 6]])
    for (const a of lista) {
      const p = paginaDeArtista(ts, a.nombre)
      expect([p.discos.length, [...p.discos.flatMap((d) => d.temas), ...p.sueltos].map((x) => x.id)], a.nombre).toEqual([a.discos, a.ids])
    }
  })
  it('una coma separa artistas, salvo que los pedazos no existan en ningún otro lado: ahí es un nombre', () => {
    const ts = [...disco('Tierra, Viento & Fuego', 'Uno', 3), t({ artist: 'Tierra, Viento & Fuego feat. Luvli' }), t({ artist: 'Ana, Beto' }), t({ artist: 'Ana' })]
    expect(listaDeArtistas(ts).map((a) => [a.nombre, a.discos, a.ids.length])).toEqual([['Ana', 0, 2], ['Beto', 0, 1], ['Luvli', 0, 1], ['Tierra, Viento & Fuego', 1, 4]])
    expect(paginaDeArtista(ts, 'Tierra').discos.length).toBe(1) // por el pedazo se llega al entero
    expect(ts.filter((x) => esDelArtista(x, 'tierra, viento & fuego')).length).toBe(4) // «Ver en Tu música» trae los mismos
  })
  it('«Beatles» y «The Beatles» son uno, con la forma más usada y en su letra; ni varios, ni sin nombre, ni lo que no es Música o ya no está', () => {
    const ts = [t({ artist: 'Zeta' }), t({ artist: 'The Beatles' }), t({ artist: 'The Beatles' }), t({ artist: 'Beatles' }), t({ artist: 'V.A.' }), t({ artist: 'Unknown Artist' }), t({ artist: 'Solo sets', kind: 'sets' }), t({ artist: 'Se fue', missing: '2026-12-01' }), t({ artist: 'Ají' })]
    expect(nombres(ts)).toEqual(['Ají', 'The Beatles', 'Zeta'])
  })
  it('al entrar, los de tres temas o más, y el costado cuenta esos; si ninguno llega, todos', () => {
    const ts = [...disco('Marea', 'Sal', 3), t({ artist: 'Uno' }), t({ artist: 'Dos' })]
    expect(artistasDeEntrada(listaDeArtistas(ts)).map((a) => a.nombre)).toEqual(['Marea'])
    expect(libraryStats(ts).artistas).toBe(1)
    expect(libraryStats([t({ artist: 'Uno' }), t({ artist: 'Dos' })]).artistas).toBe(2)
  })
  it('está en el costado debajo de Discos, y la grilla es la misma de Discos', () => {
    expect(fs.readFileSync('apps/paila/ui/src/Sidebar.tsx', 'utf8')).toMatch(/ITEM\.get\('discos'\)[^\n]*\n\s*\{item\(ITEM\.get\('artistas'\)/)
    expect(fs.readFileSync('apps/paila/ui/src/Artistas.tsx', 'utf8')).toMatch(/<GrillaCajas /)
  })
})
