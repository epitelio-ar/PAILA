// Qué es un disco en Tu música (packages/shared/discos.ts), una sola vez para todos: el número del costado y de Temas, la grilla de
// Discos, la página de un disco, la del artista, «Escuchar el disco» y la búsqueda exacta. Música inventada con la forma de los casos
// reales (D228): cada disco como salió; aparte solo otra edición o cuando el mismo lugar (disco y número) aparece dos veces.
import { describe, expect, it } from 'vitest'
import type { Track } from '@paila/shared/types'
import { discosDe, listaDeDiscos, paginaDeArtista, paginaDeDisco } from '@paila/shared/discos'
import { busquedaDeDisco, ordenDeDiscos } from '@paila/shared/orden-discos'
import { libraryStats, queryTracks } from '@paila/shared/tableview'

let next = 1
const t = (rel: string, extra: Partial<Track> = {}): Track => ({
  id: next++, rootId: 1, rel, kind: 'musica', ext: 'mp3', codec: 'mp3', sampleRate: 44100, bits: null, channels: 2,
  kbps: 320, duration: 200, artist: null, albumArtist: null, title: null, album: null, track: null, year: null, genre: null, size: 1, mtime: 1, error: null,
  grade: null, isLabel: null, flags: null, effKbps: null, cutoff: null, lufs: null, bpm: null, musicKey: null, camelot: null, energy: null, missing: null, tempo: null, grid: null, ...extra,
})
/** Los temas `de` a `a` de un disco, en su carpeta. */
const disco = (dir: string, artist: string, album: string, de: number, a: number, extra: Partial<Track> = {}) =>
  Array.from({ length: a - de + 1 }, (_, i) => t(`${dir}/${String(de + i).padStart(2, '0')} ${album} ${de + i}.mp3`, { artist, album, title: `${album} ${de + i}`, track: String(de + i), ...extra }))
const forma = (ts: Track[]) => listaDeDiscos(ts).map((d) => [d.titulo, d.n])

describe('dos ediciones no se mezclan', () => {
  const mono = disco('Muelle/Patio Mono', 'Los del Muelle', 'Patio (Mono)', 1, 13)
  const los2 = disco('Muelle/Patio Mono y Estéreo', 'Los del Muelle', 'Patio (Original Mono & Stereo Mix)', 1, 27)
  const solo = disco('Muelle/Patio', 'Los del Muelle', 'Patio', 1, 13)
  const todos = [...los2, ...mono, ...solo]

  it('el mono, el de mono más estéreo y el de siempre son tres discos, cada uno con sus temas', () => {
    expect(Object.fromEntries(forma(todos))).toEqual({ Patio: 13, 'Patio (Mono)': 13, 'Patio (Original Mono & Stereo Mix)': 27 })
    expect(listaDeDiscos(todos)).toHaveLength(3)
  })
  it('tocar un tema lleva a su disco, y solo a ese; por el nombre, también', () => {
    const ids = (d: ReturnType<typeof paginaDeDisco>) => d!.temas.map((x) => x.id)
    expect(ids(paginaDeDisco(todos, { disco: 'Patio (Mono)', artista: 'Los del Muelle', id: mono[4].id }))).toEqual(mono.map((x) => x.id))
    expect(ids(paginaDeDisco(todos, { disco: 'Patio (Mono)', artista: null, id: null }))).toEqual(mono.map((x) => x.id))
    expect(ids(paginaDeDisco(todos, { disco: 'Patio', artista: null, id: null }))).toEqual(solo.map((x) => x.id))
    expect(ids(paginaDeDisco(todos, { disco: 'Patio (Original Mono & Stereo Mix)', artista: null, id: null }))).toEqual(los2.map((x) => x.id))
  })
  it('«Ver en Tu música» trae el mismo disco', () => {
    const ver = (d: string) => queryTracks(ordenDeDiscos(todos), { kind: 'todo', problem: null, query: busquedaDeDisco(d, null), plIds: null, sort: { key: 'album', dir: 1 } }).map((x) => x.id)
    expect(ver('Patio (Mono)')).toEqual(mono.map((x) => x.id))
    expect(ver('Patio')).toEqual(solo.map((x) => x.id))
  })
  it('las dos en la misma carpeta, con los números repetidos, también van aparte', () => {
    const junto = [...disco('Todo', 'Los del Muelle', 'Patio (Mono)', 1, 4), ...disco('Todo', 'Los del Muelle', 'Patio (Stereo)', 1, 4)]
    expect(forma(junto)).toEqual([['Patio (Mono)', 4], ['Patio (Stereo)', 4]])
  })
})

describe('cada disco como salió', () => {
  it('adentro de un disco no se separa por mezcla: dos temas que dicen «(2022 Mix)» en su carpeta siguen adentro', () => {
    const d = disco('Faro', 'Faro', 'Calesita', 1, 8)
    d[3].album = 'Calesita (2022 Mix)'; d[5].album = 'Calesita (2022 Mix)'
    expect(forma(d)).toEqual([['Calesita', 8]])
  })
  it('un disco repartido en dos carpetas que se completan es uno; dos copias enteras son dos', () => {
    expect(forma([...disco('A/1966', 'Faro', 'Calesita', 1, 4), ...disco('B/2009', 'Faro', 'Calesita', 5, 12)])).toEqual([['Calesita', 12]])
    expect(forma([...disco('A', 'Faro', 'Calesita', 1, 8), ...disco('B', 'Faro', 'Calesita', 1, 8)])).toEqual([['Calesita', 8], ['Calesita', 8]])
  })
  it('una copia suelta sin número de pista, en otra carpeta, no se mete en el disco: ni sus temas ni su cuenta cambian', () => {
    const d = disco('Faro/Calesita', 'Faro', 'Calesita', 1, 3)
    const suelta = (title: string) => t(`Descargas/${title}.mp3`, { artist: 'Faro', album: 'Calesita', title })
    const copia = suelta('Calesita 2'), otra = suelta('CALESITA 3 (Remastered 2009)'), falta = suelta('El que faltaba')
    for (const ts of [[...d, copia, otra], [otra, copia, ...d]]) {
      expect(forma(ts)).toEqual([['Calesita', 3]])
      expect(paginaDeDisco(ts, { disco: 'Calesita', artista: 'Faro', id: copia.id })!.temas.map((x) => x.id)).toEqual(d.map((x) => x.id))
    }
    expect(paginaDeArtista([...d, copia], 'Faro').sueltos.map((x) => x.id)).toEqual([copia.id]) // no se pierde
    expect(forma([...d, falta])).toEqual([['Calesita', 4]]) // el que el disco no tenía lo completa
  })
  it('dos copias enteras, una sin números, son dos discos', () => {
    const sin = disco('B', 'Faro', 'Calesita', 1, 10).map((x, i) => ({ ...x, track: null, rel: `B/Calesita ${i + 1}.mp3` }))
    expect(forma([...sin, ...disco('A', 'Faro', 'Calesita', 1, 10)])).toEqual([['Calesita', 10], ['Calesita', 10]])
  })
  it('CD 1 y CD 2 son un disco, adentro de su carpeta o en dos carpetas hermanas («Vivo, CD1» y «Vivo, CD2»)', () => {
    expect(forma([...disco('Vivo/CD1', 'Faro', 'Vivo', 1, 5), ...disco('Vivo/CD2', 'Faro', 'Vivo', 1, 5)])).toEqual([['Vivo', 10]])
    expect(forma([...disco('Vivo, CD1', 'Faro', 'Vivo', 1, 5), ...disco('Vivo, CD2', 'Faro', 'Vivo', 1, 5)])).toEqual([['Vivo', 10]])
  })
  it('una copia de un tema al lado del original no parte el disco, tampoco un compilado', () => {
    const d = disco('Faro', 'Faro', 'Calesita', 1, 8)
    expect(forma([...d, t('Faro/03 Calesita 3 (1).mp3', { ...d[2], id: next++, rel: 'Faro/03 Calesita 3 (1).mp3' })])).toEqual([['Calesita', 9]])
    const comp = disco('Verano', '', 'Verano', 1, 8).map((x, i) => ({ ...x, artist: `Banda ${i}` }))
    expect(listaDeDiscos([...comp, { ...comp[2], id: next++, rel: 'Verano/03 copia.mp3' }]).map((x) => [x.titulo, x.artista, x.n])).toEqual([['Verano', null, 9]])
  })
  it('el mismo nombre de dos artistas en una carpeta con todo junto son dos discos', () => {
    expect(listaDeDiscos([...disco('Todo', 'Ana', 'Grandes éxitos', 1, 5), ...disco('Todo', 'Beto', 'Grandes éxitos', 1, 4)]).map((d) => [d.artista, d.n])).toEqual([['Ana', 5], ['Beto', 4]])
  })
})

describe('qué se cuenta', () => {
  const lib = [
    ...disco('Faro/Calesita', 'Faro', 'Calesita', 1, 8, { year: '1990' }), ...disco('Faro/Antes', 'Faro', 'Antes', 1, 3, { year: '1985' }), ...disco('Ana/21', 'Ana', '21', 1, 4),
    ...disco('Bajados', 'Vera', 'Unknown Album', 1, 5), ...disco('Sueltos', 'Vera', 'Nube', 1, 2), t('Sueltos/x.mp3', { artist: 'Vera', title: 'x' }),
    ...disco('Mis temas', 'Yo', 'Demo', 1, 5, { kind: 'produccion' }), ...disco('Faro/Perdido', 'Faro', 'Perdido', 1, 5, { missing: 'x' as never }),
  ]
  it('discos de verdad de la Música: ni «Unknown Album», ni uno del que hay dos temas, ni lo tuyo, ni lo que ya no está', () => {
    expect(forma(lib)).toEqual([['21', 4], ['Antes', 3], ['Calesita', 8]]) // por artista y, adentro, por año
  })
  it('el número del costado y de Temas es el largo de la grilla', () => {
    expect(libraryStats(lib).discos).toBe(listaDeDiscos(lib).length)
  })
  it('los del artista son los mismos que los de la grilla, y lo demás va a los sueltos', () => {
    const a = paginaDeArtista(lib, 'Faro')
    expect(a.discos.map((d) => [d.titulo, d.temas.length])).toEqual([['Antes', 3], ['Calesita', 8]])
    expect(paginaDeArtista(lib, 'Vera')).toMatchObject({ discos: [] })
    expect(paginaDeArtista(lib, 'Vera').sueltos).toHaveLength(8)
  })
  it('un tema de un disco que no se cuenta igual abre lo que hay de ese disco', () => {
    const nube = lib.find((x) => x.album === 'Nube')!
    expect(paginaDeDisco(lib, { disco: 'Nube', artista: 'Vera', id: nube.id })!.temas).toHaveLength(2)
  })
  it('la misma respuesta con los temas en cualquier orden', () => {
    const ids = (ts: Track[]) => discosDe(ts).map((d) => d.temas.map((x) => x.id).sort().join()).sort()
    expect(ids([...lib].reverse())).toEqual(ids(lib))
  })
})
