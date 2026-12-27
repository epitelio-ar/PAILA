// La pantalla del disco y la del artista (el autor, 16/12 y 18/12: «disco + artista a medias»): lo que arma
// packages/shared/pagina-disco.ts y que todo lo que toca un disco o un artista lleva a esa pantalla.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Track } from '@paila/shared/types'
import { paginaDeArtista } from '@paila/shared/discos'
import { resumenDisco } from '@paila/shared/pagina-disco'

let id = 0
const t = (o: Partial<Track>): Track => ({
  id: ++id, rootId: 1, rel: `Beatles/Revolver/${id}.flac`, kind: 'musica', ext: 'flac', codec: 'flac', sampleRate: 44100, bits: 16, channels: 2, kbps: 900,
  duration: 180, artist: 'The Beatles', albumArtist: 'The Beatles', title: `Tema ${id}`, album: 'Revolver', track: null, year: '1966', genre: 'Rock',
  size: 1, mtime: 1, error: null, grade: 'A', isLabel: null, flags: null, effKbps: null, cutoff: null, lufs: null, bpm: null, musicKey: null, camelot: null,
  energy: null, missing: null, tempo: null, grid: null, ...o,
} as Track)

describe('el disco', () => {
  it('sus temas en orden (CD 1 antes que CD 2), año, género, duración, la nota más baja y las pistas que faltan', () => {
    const temas = [t({ track: '3/5', title: 'C' }), t({ track: '1/5', title: 'A', grade: 'C' }), t({ track: '5/5', title: 'E', year: '2009' }), t({ track: '2/5', title: 'B' })]
    const d = resumenDisco(temas)
    expect(d.temas.map((x) => x.title)).toEqual(['A', 'B', 'C', 'E'])
    expect([d.titulo, d.artista, d.anio, d.generos, d.duracion]).toEqual(['Revolver', 'The Beatles', '1966', ['Rock'], 720])
    expect(d.nota).toEqual({ grade: 'C', cuantos: 1 })
    // varios géneros en el tag: separados, para mostrar los dos primeros con coma (salían todos pegados con «;»)
    expect(resumenDisco([t({ genre: 'Progressive Rock;Art Rock;Soft Rock' })]).generos).toEqual(['Progressive Rock', 'Art Rock', 'Soft Rock'])
    expect(d.faltan).toEqual(['4'])
    const doble = resumenDisco([t({ track: '2-01', album: 'Live (CD 2)' }), t({ track: '1-01', album: 'Live (CD 1)' }), t({ track: '1-03', album: 'Live (CD 1)' })])
    expect([doble.titulo, doble.faltan]).toEqual(['Live', ['1-2']])
  })
  it('sin números de pista no inventa faltantes; muchos huecos tampoco (son sueltos con números de otro lado)', () => {
    expect(resumenDisco([t({}), t({})]).faltan).toEqual([])
    expect(resumenDisco([t({ track: '12' }), t({ track: '40' })]).faltan).toEqual([])
  })
})

describe('el artista, a medias: sus discos por año y sus temas sueltos', () => {
  it('un disco suyo de 3 temas o más es un disco; un compilado o uno o dos temas de un disco van a los sueltos', () => {
    const revolver = [1, 2, 3].map((n) => t({ track: String(n) }))
    const help = [1, 2, 3].map((n) => t({ track: String(n), album: 'Help!', year: '1965', rel: `Beatles/Help/${n}.flac` }))
    const compilado = [t({ album: 'Hits 60s', albumArtist: 'Varios', rel: 'Comp/1.flac' })]
    const suelto = [t({ album: null, rel: 'Sueltos/x.flac' }), t({ album: 'Abbey Road', rel: 'AR/1.flac' })]
    const { discos, sueltos } = paginaDeArtista([...revolver, ...help, ...compilado, ...suelto], 'Beatles')
    expect(discos.map((d) => [d.titulo, d.anio, d.temas.length])).toEqual([['Help!', '1965', 3], ['Revolver', '1966', 3]])
    expect(sueltos.map((x) => x.id).sort()).toEqual([...compilado, ...suelto].map((x) => x.id).sort())
  })
})

describe('todo lo que toca un disco o un artista abre su pantalla', () => {
  it('irAlDisco / irAlArtista abren la pantalla (la búsqueda queda como «Ver en Tu música») y App la dibuja', () => {
    const b = fs.readFileSync('apps/paila/ui/src/buscarEn.ts', 'utf8')
    expect(b).toMatch(/export const irAlDisco = [^\n]*abrir\(\{ tipo: 'disco'/)
    expect(b).toMatch(/export const irAlArtista = [^\n]*abrir\(\{ tipo: 'artista'/)
    expect(fs.readFileSync('apps/paila/ui/src/App.tsx', 'utf8')).toMatch(/disco: \(\) => <PaginaDisco /)
    expect(fs.readFileSync('apps/paila/ui/src/PaginaDisco.tsx', 'utf8')).toMatch(/buscarDisco\(pedido\.disco, pedido\.artista\)/)
  })
})
