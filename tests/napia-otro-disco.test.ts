// NAPIA: el mismo tema pedido de dos discos son dos pedidos; el mismo tema del mismo disco, uno (packages/core/sockseek/otro-disco.ts).
// Y con «Buscar la de estudio en vez de la pedida» apagada, NAPIA no le cambia nada a lo pedido (args.ts, deEstudio).
import { describe, expect, it } from 'vitest'
import type { NapiaList } from '@paila/shared/napia'
import { listRows } from '@paila/core/sockseek/args'
import { porDisco } from '@paila/core/sockseek/otro-disco'

const t = (title: string, album: string | null, duration: number | null = null, artist = 'Soda Stereo') => ({ artist, title, album, duration })
const lista = (...tracks: NapiaList['tracks']): NapiaList => ({ name: 'Sonido', source: 'x', skipped: ['un renglón'], tracks })
const O = { sacarRemaster: true, primeros: null }
/** Lo que termina yendo a sockseek, lista por lista. */
const van = (l: NapiaList, o: Parameters<typeof porDisco>[1] = O) => porDisco(l, o).map((p) => [p.name, ...listRows(p.tracks, o).map((r) => `${r.title} · ${r.album}`)])

describe('el mismo tema, de dos discos', () => {
  it('el de estudio y el del vivo, con el mismo título: van los dos', () => {
    expect(van(lista(t('De Música Ligera', 'Canción Animal', 212), t('Zoom', 'Sueño Stereo'), t('De Música Ligera', 'El Último Concierto', 260)))).toEqual([
      ['Sonido', 'De Música Ligera · Canción Animal', 'Zoom · Sueño Stereo'], ['Sonido (otro disco)', 'De Música Ligera · El Último Concierto']])
  })
  it('de tres discos, tres; y cada uno, repetido, una sola vez', () => {
    const tres = ['A', 'B', 'C'].map((d) => t('Zoom', d))
    expect(van(lista(...tres, ...tres))).toEqual([['Sonido', 'Zoom · A'], ['Sonido (otro disco)', 'Zoom · B'], ['Sonido (otro disco 2)', 'Zoom · C']])
  })
  it('del mismo disco, o sin saber de cuál: una sola vez, y la lista queda como vino', () => {
    for (const [a, b] of [['Canción Animal', 'canción animal '], ['Canción Animal', 'Canción Animal (Remastered)'], ['Canción Animal', null], [null, null]] as const) {
      const l = lista(t('De Música Ligera', a), t('De Música Ligera (feat. Alguien)', b), t('De Música Ligera - 2007 Remaster', b))
      expect(porDisco(l, O)).toEqual([l])
      expect(van(l)).toEqual([['Sonido', `De Música Ligera · ${a}`]])
    }
  })
  it('de tres, y de uno no se sabe el disco: los dos que se saben van, en cualquier orden', () => {
    const [a, b, sin] = [t('Zoom', 'A'), t('Zoom', 'B'), t('Zoom', null)]
    for (const orden of [[a, sin, b], [a, b, sin], [b, sin, a], [sin, a, b], [sin, sin, a, b, sin, a]]) {
      const [uno, otro] = orden.filter((x) => x.album).map((x) => x.album)
      expect(van(lista(...orden))).toEqual([['Sonido', `Zoom · ${uno}`], ['Sonido (otro disco)', `Zoom · ${otro}`]]) // el que no se sabe no agrega un pedido
    }
  })
  it('no se pierde la copia que cada uno viene a reemplazar, ni se usa la carpeta de la primera', () => {
    const tuya = (path: string) => ({ path }) as never
    const l = { ...lista({ ...t('Zoom', 'A'), reemplaza: tuya('a') }, { ...t('Zoom', 'B'), reemplaza: tuya('b') }), carpeta: ['Soda', 'A'] }
    expect(porDisco(l, O).map((p) => [p.tracks[0].reemplaza, p.carpeta])).toEqual([[tuya('a'), ['Soda', 'A']], [tuya('b'), undefined]])
  })
  it('«solo los primeros» no trae de más', () => {
    expect(van(lista(t('Zoom', 'A'), t('Prófugos', 'A'), t('Zoom', 'B')), { ...O, primeros: 2 })).toEqual([['Sonido', 'Zoom · A', 'Prófugos · A']])
  })
})

describe('«Buscar la de estudio en vez de la pedida»', () => {
  const pedido = [t('De Música Ligera (En Vivo)', 'El Último Concierto', 260), t('Té para tres (Unplugged)', 'MTV Unplugged', 200), t('Zoom', 'En Vivo', 190), t('Prófugos', 'Unplugged', 180), t('Zoom', 'Sueño Stereo', 200)]
  it('apagada no cambia nada: ni el título, ni el disco, ni la duración', () => {
    for (const o of [O, { ...O, preferirEstudio: false }]) expect(porDisco(lista(...pedido), o).flatMap((p) => listRows(p.tracks, o))).toEqual([...pedido.slice(0, 4), pedido[4]])
  })
  it('prendida, como siempre: el vivo se pide como el de estudio, y es el mismo pedido', () => {
    const o = { ...O, preferirEstudio: true }
    expect(van(lista(...pedido), o)).toEqual([['Sonido', 'De Música Ligera · null', 'Té para tres · null', 'Zoom · null', 'Prófugos · null']])
  })
})
