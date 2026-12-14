// Deezer en "Buscar nombres oficiales" (core/official-discogs.ts, `resueltoPorMb`), 14/12/2026: lo de Deezer vence a las 24 horas
// (D212), así que cada día se le volvía a preguntar toda la biblioteca (el autor: 2.737 temas, 36 min). Ahora se le pregunta solo
// lo que MusicBrainz (o AcoustID) no deja resuelto. Fuentes simuladas, sin reloj.
import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@paila/core/db'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { artistKey, recKey } from '@paila/core/official-findings'
import { OnlineCache, type FetchFn } from '@paila/core/online/http'
import { baseDePrueba, res, SIN_ESPERA } from './nombres-oficiales-base'

const base = baseDePrueba()
let db: Db
beforeEach(() => { db = base.db })
const add = base.add
const SUMO = [{ source: 'musicbrainz', id: 'sumo', name: 'Sumo', score: 100, aliases: [] }]
const grab = (title: string, seg: number) => ({ source: 'musicbrainz', title, length: seg, credit: [{ name: 'Sumo', join: '' }] })

/** Lo que se le preguntó a Deezer (el pedido de búsqueda, sin repetir: Deezer prueba dos maneras). */
const deezerQue = (url: string) => decodeURIComponent(new URL(url).searchParams.get('q') ?? '')

describe('a Deezer, solo lo que MusicBrainz no dejó resuelto', () => {
  it('lo que MusicBrainz confirma tal cual no se le pregunta; lo demás sí, y la pantalla cuenta lo mismo', async () => {
    add('a.mp3', 'Sumo', 'La Rubia Tarada', 215) // MusicBrainz lo tiene igual: no hace falta Deezer
    add('b.mp3', 'Sumo', 'Heroína', 180) // MusicBrainz lo tiene con otra duración: Deezer sí
    add('c.mp3', 'Sumo', 'Divididos por la Felicidad', 240) // MusicBrainz no lo contestó: Deezer va primero (le ahorra pedidos)
    add('d.mp3', 'Sumo', 'Mañana en el Abasto', 250) // MusicBrainz lo salteó porque Deezer lo tenía igual, y lo de Deezer venció: Deezer sí
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    cache.put('musicbrainz', recKey('Sumo', 'La Rubia Tarada'), 'ok', [grab('La Rubia Tarada', 215)])
    cache.put('musicbrainz', recKey('Sumo', 'Heroína'), 'ok', [grab('Heroína', 300)])
    cache.put('musicbrainz', recKey('Sumo', 'Mañana en el Abasto'), 'skip', { title: 'Mañana en el Abasto', artists: ['Sumo'] })
    const preguntados = new Set<string>()
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('api.deezer.com')) { const q = deezerQue(url); for (const t of ['Rubia', 'Heroína', 'Divididos', 'Abasto']) if (q.includes(t)) preguntados.add(t); return res(200, { data: [] }) }
      if (url.includes('/ws/2/recording')) return res(200, { count: 0, recordings: [] })
      return res(404, {})
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    expect(s.todo(rows).deezer).toBe(3)
    const totales: number[] = []
    const p = await s.run(rows, (q) => { totales.push(q.bySource.deezer?.total ?? 0) }, () => false)
    expect([...preguntados].sort()).toEqual(['Abasto', 'Divididos', 'Heroína'])
    // sale de la cuenta al arrancar: la franja dice lo mismo que la pantalla (3), no 4
    expect(p.bySource.deezer).toMatchObject({ done: 3, total: 3 })
    expect(totales.filter((t) => t !== 4).every((t) => t === 3)).toBe(true)
    expect(p.done).toBe(p.total)
    expect(s.todo(rows).deezer).toBe(0)
    expect(s.porBuscar(rows).size).toBe(0)
  })

  it('MusicBrainz no queda esperando a Deezer por un tema que no se le va a preguntar', async () => {
    // "a" resuelto por MusicBrainz (no va a Deezer); "b" lo tiene que preguntar MusicBrainz, que espera a Deezer tema por tema
    add('a.mp3', 'Sumo', 'La Rubia Tarada', 215)
    add('b.mp3', 'Sumo', 'Heroína', 180)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    cache.put('musicbrainz', recKey('Sumo', 'La Rubia Tarada'), 'ok', [grab('La Rubia Tarada', 215)])
    let mb = 0
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('/ws/2/recording')) { mb++; return res(200, { count: 0, recordings: [] }) }
      return url.includes('api.deezer.com') ? res(200, { data: [] }) : res(404, {})
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const p = await s.run(cleanedRows(db), () => {}, () => false)
    expect(p.bySource.deezer).toMatchObject({ done: 1, total: 1 })
    expect(p.bySource.musicbrainz).toMatchObject({ done: 1, total: 1 })
    expect(mb).toBeGreaterThan(0)
  })
})
