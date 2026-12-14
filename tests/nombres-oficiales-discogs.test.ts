// Discogs en "Buscar nombres oficiales" (core/official-discogs.ts), 14/12/2026: el autor la corrió con la 1.1.0 y estimaba una hora,
// toda de Discogs (60 por minuto, 3.008 temas, lo guardado vence a las 6 horas). Ahora se le pregunta solo lo que MusicBrainz,
// Deezer y AcoustID no dejaron resuelto; cada tema espera lo de esas tres, sin frenar a los demás. Fuentes simuladas, sin reloj.
import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from '@paila/core/db'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { artistKey, printKey, recKey } from '@paila/core/official-findings'
import { resueltoSinDiscogs } from '@paila/core/official-discogs'
import { OnlineCache, type FetchFn } from '@paila/core/online/http'
import { baseDePrueba, res, SIN_ESPERA } from './nombres-oficiales-base'

const base = baseDePrueba()
let db: Db
beforeEach(() => { db = base.db })
const add = base.add
const discogs = { token: 'prueba123' }
const SUMO = [{ source: 'musicbrainz', id: 'sumo', name: 'Sumo', score: 100, aliases: [] }]
const grab = (source: 'musicbrainz' | 'deezer', title: string, seg: number, artist = 'Sumo') => ({ source, title, length: seg, credit: [{ name: artist, join: '' }] })
/** Lo que se le preguntó a Discogs (el título del tema). */
const pista = (url: string) => decodeURIComponent(new URL(url).searchParams.get('track') ?? '')

describe('a Discogs, solo lo que las otras fuentes no resolvieron', () => {
  it('lo que MusicBrainz o Deezer confirman tal cual no se le pregunta; lo demás sí, y la pantalla cuenta lo mismo', async () => {
    add('a.mp3', 'Sumo', 'La Rubia Tarada', 215) // MusicBrainz lo tiene igual (ya preguntado)
    add('b.mp3', 'Sumo', 'Mañana en el Abasto', 250) // Deezer lo tiene igual
    add('c.mp3', 'Sumo', 'Divididos por la Felicidad', 240) // nadie lo tiene: Discogs sí hace falta
    add('d.mp3', 'Sumo', 'Heroína', 180) // MusicBrainz lo tiene con otra duración: no está resuelto
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    cache.put('musicbrainz', recKey('Sumo', 'La Rubia Tarada'), 'ok', [grab('musicbrainz', 'La Rubia Tarada', 215)])
    cache.put('musicbrainz', recKey('Sumo', 'Heroína'), 'ok', [grab('musicbrainz', 'Heroína', 300)])
    const preguntados: string[] = []
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('api.discogs.com')) { preguntados.push(pista(url)); return res(200, { results: [] }) }
      if (url.includes('api.deezer.com')) {
        const pedido = decodeURIComponent(new URL(url).searchParams.get('q') ?? '')
        return res(200, { data: pedido.includes('Abasto') ? [{ title: 'Mañana en el Abasto', duration: 250, artist: { name: 'Sumo' } }] : [] })
      }
      if (url.includes('/ws/2/recording/')) return res(200, { count: 0, recordings: [] })
      return res(404, {})
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs }), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    // antes de buscar: "b" todavía no lo contestó Deezer (puede hacer falta); "a" ya está resuelto
    expect(s.todo(rows).discogs).toBe(3)
    const totales: number[] = []
    const p = await s.run(rows, (q) => { totales.push(q.bySource.discogs?.total ?? 0) }, () => false)
    // «a» sale de la cuenta al arrancar, antes de que conteste nadie: la franja dice lo mismo que la pantalla (3), no 4
    expect(totales.indexOf(3)).toBeLessThan(totales.indexOf(2))
    expect(totales.indexOf(3)).toBeGreaterThanOrEqual(0)
    expect(preguntados.sort()).toEqual(['Divididos por la Felicidad', 'Heroína'])
    expect(p.bySource.discogs).toMatchObject({ done: 2, total: 2 }) // los resueltos salieron de la cuenta
    expect(p.done).toBe(p.total)
    // nada más por buscar: la pantalla y el Inicio dicen lo mismo que la búsqueda
    expect(s.todo(rows).discogs).toBe(0)
    expect(s.porBuscar(rows).size).toBe(0)
  })

  it('lo que AcoustID reconoció por el sonido (con el mismo nombre y duración) cuenta como resuelto', () => {
    const a = add('a.mp3', 'Sumo', 'La Rubia Tarada', 215)
    base.huella(a, 'AQAAHUOSA')
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    cache.put('acoustid', printKey('AQAAHUOSA'), 'ok', [{ score: 0.96, recordings: [{ id: 'r1', title: 'La rubia tarada', length: 214, credit: [{ name: 'Sumo', join: '' }] }] }])
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs, acoustid: 'CLAVE1234' }), useDeezer: () => false, fetchFn: async () => res(404, {}), gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    // MusicBrainz no hace falta (lo trae AcoustID) y Discogs tampoco: la búsqueda lo guarda como respuesta de MusicBrainz
    expect(s.todo(rows)).toMatchObject({ musicbrainz: 0, discogs: 0 })
    expect(s.porBuscar(rows).size).toBe(0)
  })

  it('un tema con dos archivos escritos distinto: resuelto solo si los dos lo están', () => {
    const a = add('a.mp3', 'Sumo', 'La Rubia Tarada', 215), b = add('b.mp3', 'Sumo', 'La Rubia Tarada', 330)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    cache.put('musicbrainz', recKey('Sumo', 'La Rubia Tarada'), 'ok', [grab('musicbrainz', 'La Rubia Tarada', 215)])
    const fila = (id: number, duration: number) => ({ id, artist: 'Sumo', title: 'La Rubia Tarada', duration })
    expect(resueltoSinDiscogs(cache, recKey('Sumo', 'La Rubia Tarada'), [fila(a, 215)])).toBe(true)
    expect(resueltoSinDiscogs(cache, recKey('Sumo', 'La Rubia Tarada'), [fila(a, 215), fila(b, 330)])).toBe(false) // otra versión: Discogs puede decir algo
    // un vivo no cuenta como resuelto
    cache.put('deezer', recKey('Sumo', 'Heroína'), 'ok', [{ ...grab('deezer', 'Heroína (En Vivo)', 180), odd: true }])
    expect(resueltoSinDiscogs(cache, recKey('Sumo', 'Heroína'), [{ id: 9, artist: 'Sumo', title: 'Heroína', duration: 180 }])).toBe(false)
  })
})

describe('Discogs espera a las otras fuentes, tema por tema', () => {
  it('no pregunta un tema antes de que Deezer conteste (Deezer lo resolvía)', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    add('b.mp3', 'Sumo', 'Divididos por la Felicidad', 240)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    for (const t of ['Mañana en el Abasto', 'Divididos por la Felicidad']) cache.put('musicbrainz', recKey('Sumo', t), 'ok', [])
    const preguntados: string[] = []
    // Deezer tarda en contestar "a" (unas vueltas del bucle de eventos): si Discogs no esperara, lo preguntaría
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('api.discogs.com')) { preguntados.push(pista(url)); return res(200, { results: [] }) }
      if (url.includes('api.deezer.com')) {
        const pedido = decodeURIComponent(new URL(url).searchParams.get('q') ?? '')
        if (!pedido.includes('Abasto')) return res(200, { data: [] })
        for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r))
        return res(200, { data: [{ title: 'Mañana en el Abasto', duration: 250, artist: { name: 'Sumo' } }] })
      }
      return res(404, {})
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs }), fetchFn, gapMs: SIN_ESPERA })
    await s.run(cleanedRows(db), () => {}, () => false)
    expect(preguntados).toEqual(['Divididos por la Felicidad'])
  })

  it('un tema que Deezer todavía no contestó no frena a los demás', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    add('b.mp3', 'Sumo', 'Divididos por la Felicidad', 240)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    for (const t of ['Mañana en el Abasto', 'Divididos por la Felicidad']) cache.put('musicbrainz', recKey('Sumo', t), 'ok', [])
    // Deezer no contesta "a" hasta que Discogs haya preguntado "b": si Discogs esperara a todos, esto no terminaría
    let soltar: () => void = () => {}
    const suelto = new Promise<void>((r) => { soltar = r })
    const orden: string[] = []
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('api.discogs.com')) { orden.push(`discogs ${pista(url)}`); soltar(); return res(200, { results: [] }) }
      if (url.includes('api.deezer.com')) {
        const pedido = decodeURIComponent(new URL(url).searchParams.get('q') ?? '')
        if (pedido.includes('Abasto')) { await suelto; if (!orden.includes('deezer Abasto')) orden.push('deezer Abasto') } // Deezer prueba dos maneras
        return res(200, { data: [] })
      }
      return res(404, {})
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs }), fetchFn, gapMs: SIN_ESPERA })
    const p = await s.run(cleanedRows(db), () => {}, () => false)
    expect(orden).toEqual(['discogs Divididos por la Felicidad', 'deezer Abasto', 'discogs Mañana en el Abasto'])
    expect(p.bySource.discogs).toMatchObject({ done: 2, total: 2 })
  })

  it('sin internet MusicBrainz se corta y Discogs no queda esperándolo', async () => {
    add('a.mp3', 'Sumo', 'Divididos por la Felicidad', 240)
    const sinRed: FetchFn = async (url) => { if (url.includes('musicbrainz')) throw new TypeError('fetch failed'); return url.includes('discogs') ? res(200, { results: [] }) : res(200, { data: [] }) }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs }), fetchFn: sinRed, gapMs: SIN_ESPERA })
    const p = await s.run(cleanedRows(db), () => {}, () => false)
    expect(p.bySource.discogs).toMatchObject({ done: 1, total: 1 })
  })
})

describe('de qué depende cuánto tarda', () => {
  it('la fuente más lenta: Discogs con muchos temas sin resolver, MusicBrainz con muchos artistas', () => {
    for (let i = 0; i < 30; i++) add(`t${i}.mp3`, 'Sumo', `Tema ${i}`, 200)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', SUMO)
    for (let i = 0; i < 30; i++) { cache.put('musicbrainz', recKey('Sumo', `Tema ${i}`), 'ok', []); cache.put('deezer', recKey('Sumo', `Tema ${i}`), 'ok', []) }
    const rows = cleanedRows(db)
    const con = new OfficialSearch(db, { ua: 'x', keys: () => ({ discogs }), fetchFn: async () => res(404, {}), gapMs: SIN_ESPERA })
    expect(con.todo(rows)).toMatchObject({ discogs: 30, limita: 'discogs' })
    const sin = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn: async () => res(404, {}), gapMs: SIN_ESPERA })
    expect(sin.todo(rows)).toMatchObject({ discogs: 0, seconds: 0, limita: null })
  })
})
