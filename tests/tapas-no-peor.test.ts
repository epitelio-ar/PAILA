// Tapas: no se propone una tapa de internet peor que la que hay (el autor, 14/12, con la 1.1.2):
// BAILAR O MORIR ofrecía 1400×1400 → 1200×1200 solo porque faltaba el cover.jpg, y Room On Fire un escaneo
// rectangular (1200×1192, colores lavados) en lugar de una cuadrada de 800 que se veía bien.
import { describe, expect, it } from 'vitest'
import { openDb } from '@paila/core/db'
import { Covers, cuadrada } from '@paila/core/covers'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import type { Changes } from '@paila/core/changes'

const db = openDb(':memory:')
const covers = new Covers(db, {} as Changes, () => null, new AlbumCheck(db, new AlbumSources(db, { ua: 't' })), { ua: 't' })
const g = { key: 'k', dir: 'd', artist: 'X', album: 'Y', year: null, ownFolder: true, checkable: true, various: false, tracks: [{ id: 999, rel: 'd/a.mp3', title: 'a', artist: 'X', track: 1, disc: null, duration: 2, ext: 'mp3' }] }
const base = { key: 'k', dir: 'd', artist: 'X', album: 'Y', tracks: 1, current: null, without: 0, folder: null, proposed: null, embed: 0, folderFile: false, windowsFolder: false, why: null }
const tiene = (w: number, h = w) => ({ min: { width: w, height: h, trackId: 999 }, minAny: { width: w, height: h, trackId: 999 }, without: 0, folder: null, win: null })
const web = (w: number, h = w) => ({ sha: 'x', width: w, height: h, bytes: 1, source: 'Cover Art Archive' })

describe('una tapa de internet peor no se propone', () => {
  it('sin cover.jpg pero con la de adentro más grande: queda la que tiene (BAILAR O MORIR)', async () => {
    const p = await covers.decide(g, base, tiene(1400), web(1200))
    expect([p.proposed, p.why]).toEqual([null, 'La que tiene ya es igual o mejor (1400×1400)'])
  })
  it('una no cuadrada (escaneo) no reemplaza a una cuadrada que se ve bien (Room On Fire); una cuadrada más grande sí', async () => {
    covers.sides.set(999, 800) // como lo deja la revisión: el tema tiene una de 800, así que la nueva iría adentro
    expect(cuadrada({ width: 1200, height: 1192 })).toBe(false)
    expect(cuadrada({ width: 1200, height: 1200 })).toBe(true)
    const p = await covers.decide(g, base, tiene(800), web(1200, 1192))
    expect(p.proposed).toBeNull()
    expect(p.why).toMatch(/no es cuadrada/)
    expect((await covers.decide(g, base, tiene(800), web(1200))).proposed).not.toBeNull()
  })
  it('una de 500×499 cuenta como «mide 500»: un escaneo tampoco la reemplaza (Eye In The Sky, 23/12); una de 400 sí se cambia', async () => {
    covers.sides.set(999, 499)
    const p = await covers.decide(g, base, tiene(500, 499), web(1200, 1192))
    expect(p.proposed).toBeNull()
    expect(p.why).toMatch(/no es cuadrada/)
    covers.sides.set(999, 400)
    expect((await covers.decide(g, base, tiene(400), web(1200, 1192))).proposed).not.toBeNull()
  })
})

describe('tapa en todo el disco o en ninguno (Room On Fire: «En 5 de 11»)', () => {
  const tr = (id: number, ext = 'mp3') => ({ id, rel: `d/${id}.${ext}`, title: 'a', artist: 'X', track: id, disc: null, duration: 2, ext })
  const g11 = { ...g, tracks: [...[1, 2, 3, 4, 5].map((i) => tr(i)), ...[6, 7, 8, 9, 10, 11].map((i) => tr(i))] }
  it('va a los 11 temas, no solo a los que la tienen más chica', () => {
    ;[1, 2, 3, 4, 5].forEach((i) => covers.sides.set(i, 500))
    ;[6, 7, 8, 9, 10, 11].forEach((i) => covers.sides.set(i, 800))
    expect(covers.embedIds(g11, 960, 1200)).toHaveLength(11)
  })
  it('sin ninguno peor no va a ninguno; los WMA y los que ya tienen esa imagen quedan afuera', () => {
    ;[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].forEach((i) => covers.sides.set(i, 1200))
    expect(covers.embedIds(g11, 960, 1200)).toEqual([])
    covers.sides.set(1, 500)
    const g2 = { ...g11, tracks: [tr(1), tr(2), tr(3, 'wma')] }
    expect(covers.embedIds(g2, 960, 1200)).toEqual([1])
    covers.sides.set(3, 500)
    expect(covers.embedIds(g2, 960, 1200)).toEqual([1])
  })
})
