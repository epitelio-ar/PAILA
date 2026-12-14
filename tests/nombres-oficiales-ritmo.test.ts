// "Buscar nombres oficiales" repensado (11/12/2026): el autor vio el panel caer de 280 a 8,5 búsquedas por minuto y creyó que
// se había agotado algo. Un test por cada cosa que estaba mal (bitácora: docs/pruebas/2026-12-11-nombres-oficiales.md):
// - MusicBrainz rechaza pedidos con "volvé en 1 segundo" (su tope global) y PAILA esperaba 4, 8 y 12 s frenando a toda la fila;
// - se le preguntaba un tema por pedido, también los que Deezer ya tenía escritos igual (acá: el pedido de a varios y qué
//   temas ya están resueltos; la búsqueda entera está en tests/nombres-oficiales-busqueda.test.ts);
// - el panel sumaba las cuatro fuentes en un solo ritmo, que se desplomaba cuando terminaban las rápidas.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@paila/core/db'
import { mbFree, settled, stillVerbatim, verbatim } from '@paila/core/official-mb'
import { recKey, type NameRow } from '@paila/core/official-findings'
import { OnlineCache, Polite, RETRIES_TOLD, type FetchFn } from '@paila/core/online/http'
import { MusicBrainzNames } from '@paila/core/online/sources'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { fuentesDe } from '@paila/core/online/avance'
import type { ArtistHit, RecHit } from '@paila/core/online/hits'
import { EtaFuentes, EtaMeter } from '@paila/shared/eta'
import { baseDePrueba, mbRec, q, res } from './nombres-oficiales-base'

const base = baseDePrueba()
let db: Db
beforeEach(() => { db = base.db })

describe('cuando el servicio dice cuánto esperar (Retry-After)', () => {
  it('MusicBrainz rechaza con "volvé en 1 segundo": se reintenta en el próximo turno, sin frenar a los demás pedidos', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
    try {
      const t0 = Date.now(), log: string[] = []
      let rechazo = true
      const fetchFn: FetchFn = async (url) => {
        log.push(`${url} ${Date.now() - t0}`)
        if (url === 'a' && rechazo) { rechazo = false; return res(503, {}, { 'retry-after': '1' }) }
        return res(200, {})
      }
      const http = new Polite('MusicBrainz', 1100, fetchFn)
      const all = Promise.all([http.get('a'), http.get('b'), http.get('c')])
      await vi.runAllTimersAsync()
      expect((await all).map((r) => r.status)).toEqual([200, 200, 200])
      // antes "a" volvía a salir 4 s después del último turno (a los 7,3 s) y corría el turno de todos; ahora va en el primer
      // turno libre, a un pedido cada 1,1 s como siempre
      expect(log).toEqual(['a 0', 'b 1100', 'c 2200', 'a 3300'])
    } finally { vi.useRealTimers() }
  })

  it('nunca sale antes de lo que pidió el servicio, ni más seguido que su ritmo', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
    try {
      const t0 = Date.now(), log: number[] = []
      let n = 0
      const fetchFn: FetchFn = async () => { log.push(Date.now() - t0); return ++n === 1 ? res(429, {}, { 'retry-after': '5' }) : res(200, {}) }
      const done = new Polite('Prueba', 1100, fetchFn).get('a')
      await vi.runAllTimersAsync()
      expect((await done).status).toBe(200)
      expect(log).toEqual([0, 5000])
    } finally { vi.useRealTimers() }
  })

  it('si el servicio no afloja, se rinde después de unos intentos y avisa (no queda reintentando para siempre)', async () => {
    let n = 0
    const fetchFn: FetchFn = async () => { n++; return res(503, {}, { 'retry-after': '1' }) }
    await expect(new Polite('MusicBrainz', 0, fetchFn).json('a')).rejects.toThrow(/más despacio/)
    expect(n).toBe(RETRIES_TOLD + 1)
  })

  it('una espera disparatada (una hora) no se obedece: se trata como si no hubiera dicho nada', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
    try {
      const t0 = Date.now(), log: number[] = []
      let n = 0
      const fetchFn: FetchFn = async () => { log.push(Date.now() - t0); return ++n === 1 ? res(503, {}, { 'retry-after': '3600' }) : res(200, {}) }
      const done = new Polite('Prueba', 100, fetchFn).get('a')
      await vi.runAllTimersAsync()
      expect((await done).status).toBe(200)
      expect(log).toEqual([0, 4100]) // 4 s después del próximo turno, como siempre que no dice cuánto
    } finally { vi.useRealTimers() }
  })
})

describe('lo mismo en "Completar tags" (el otro lugar que le pregunta a MusicBrainz)', () => {
  it('con "volvé en 1 segundo" espera eso y no 5, 10 y 15 segundos', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
    try {
      const t0 = Date.now(), log: number[] = []
      let n = 0
      const fetchFn = async () => {
        log.push(Date.now() - t0)
        return ++n <= 2 ? { ok: false, status: 503, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0), headers: { get: (k: string) => (k.toLowerCase() === 'retry-after' ? '1' : null) } }
          : { ok: true, status: 200, json: async () => ({ recordings: [] }), arrayBuffer: async () => new ArrayBuffer(0) }
      }
      const done = new MusicBrainz(db, 'x', fetchFn as never, 1100).lookup('Sumo', 'Mañana en el Abasto', 250)
      await vi.runAllTimersAsync()
      expect(await done).toBeNull()
      expect(log).toEqual([0, 1100, 2200]) // antes: 0, 5000 y 15000
    } finally { vi.useRealTimers() }
  })
})

describe('MusicBrainz: varios temas en un pedido', () => {
  it('pide todas las palabras del título (con sus apóstrofos; las del paréntesis no son obligatorias) y reparte lo que vuelve', async () => {
    let url = ''
    const fetchFn: FetchFn = async (u) => {
      url = u
      return res(200, { count: 4, recordings: [
        mbRec('queen', 'Queen', 'Don’t Stop Me Now', 209),
        mbRec('cerati', 'Gustavo Cerati', 'Cosas imposibles', 240),
        mbRec('queen', 'Queen', 'Stop', 100), // de Queen, pero no tiene todas las palabras: de ningún tema
        mbRec('otro', 'Otro', 'Cosas imposibles', 240), // el título sí, pero no es de su artista
      ] })
    }
    const mb = new MusicBrainzNames('x', fetchFn, 0)
    const out = await mb.recordingsMany([
      { artist: 'Queen', title: "Don't Stop Me Now", arids: ['queen'] },
      { artist: 'Gustavo Cerati', title: 'Cosas Imposibles (Reworx)', arids: ['cerati', 'cerati2'] },
    ])
    expect(q(url)).toBe("(recording:(+don't +stop +me +now) AND (arid:queen)) OR (recording:(+cosas +imposibles reworx) AND (arid:cerati OR arid:cerati2))")
    expect(new URL(url).searchParams.get('limit')).toBe('100')
    expect(out.map((o) => o.hits.map((h) => h.title))).toEqual([["Don't Stop Me Now"], ['Cosas imposibles']])
    expect(out.every((o) => o.complete)).toBe(true)
  })

  it('si los 100 resultados no alcanzaron, dice de cuáles temas pueden faltar grabaciones', async () => {
    // "September" tiene 177 grabaciones en MusicBrainz: se lleva casi todos los lugares
    const muchas = Array.from({ length: 99 }, (_, i) => mbRec('ewf', 'Earth, Wind & Fire', `September (live ${i})`, 215))
    const fetchFn: FetchFn = async () => res(200, { count: 180, recordings: [...muchas, mbRec('sumo', 'Sumo', 'Mañana en el Abasto', 250)] })
    const out = await new MusicBrainzNames('x', fetchFn, 0).recordingsMany([
      { artist: 'Earth, Wind & Fire', title: 'September', arids: ['ewf'] },
      { artist: 'Sumo', title: 'Mañana en el Abasto', arids: ['sumo'] },
      { artist: 'Sumo', title: 'Heroína', arids: ['sumo'] },
    ])
    expect(out.map((o) => [o.hits.length, o.complete])).toEqual([[10, false], [1, false], [0, false]])
  })

  it('de un tema muy grabado se queda con las grabaciones que duran lo mismo que el archivo', async () => {
    // "Englishman in New York" (Sting): más de cien grabaciones con el mismo puntaje; venían diez cualesquiera y la del disco
    // (266 s) no estaba: la propuesta salía igual, pero sin la confianza de MusicBrainz (medición del 11/12)
    const otras = Array.from({ length: 30 }, (_, i) => mbRec('sting', 'Sting', 'Englishman in New York', 280 + i * 3))
    const fetchFn: FetchFn = async () => res(200, { count: 32, recordings: [...otras, mbRec('sting', 'Sting', 'Englishman In New York', 266.8), mbRec('sting', 'Sting', 'Englishman in New York', 0)] })
    const [o] = await new MusicBrainzNames('x', fetchFn, 0).recordingsMany([{ artist: 'Sting', title: 'Englishman in New York', arids: ['sting'], durations: [266] }])
    expect(o.hits).toHaveLength(10)
    expect(o.hits[0]).toMatchObject({ title: 'Englishman In New York', length: 266.8 })
    expect(o.hits.slice(1).map((h) => h.length)).toEqual(otras.slice(0, 9).map((_, i) => 280 + i * 3)) // las demás, en el orden de MusicBrainz
    expect(o.complete).toBe(true)
  })
})

describe('lo que ya está resuelto sin MusicBrainz', () => {
  const dz = (title: string, artist: string, length: number): RecHit => ({ source: 'deezer', title, length, credit: [{ name: artist, join: '' }] })
  it('Deezer lo tiene letra por letra igual, con la misma duración: no hace falta preguntar', () => {
    const t = { artist: 'Sumo', title: 'Mañana en el Abasto', duration: 250 }
    expect(verbatim(t, [dz('Mañana en el Abasto', 'Sumo', 251)])).toEqual({ title: 'Mañana en el Abasto', artists: ['Sumo'] })
    // con otras mayúsculas, sin el acento o con otra duración, MusicBrainz todavía puede decir algo
    expect(verbatim(t, [dz('Mañana en el abasto', 'Sumo', 250)])).toBeNull()
    expect(verbatim({ ...t, title: 'Manana en el Abasto' }, [dz('Mañana en el Abasto', 'Sumo', 250)])).toBeNull()
    expect(verbatim(t, [dz('Mañana en el Abasto', 'Sumo', 300)])).toBeNull()
    expect(verbatim({ ...t, artist: 'SUMO' }, [dz('Mañana en el Abasto', 'Sumo', 250)])).toBeNull()
    // dos versiones en Deezer y una lo escribe distinto: se pregunta
    expect(verbatim(t, [dz('Mañana en el Abasto', 'Sumo', 250), dz('Mañana En El Abasto', 'Sumo', 250)])).toBeNull()
    // el invitado no cambia nada: lo que se compara es el artista principal
    expect(verbatim({ artist: 'Emilia feat. TINI', title: 'La_Original.mp3', duration: 150 }, [dz('La_Original.mp3', 'Emilia', 150)])).toEqual({ title: 'La_Original.mp3', artists: ['Emilia'] })
  })

  it('si después el tema queda escrito distinto, lo guardado deja de valer', () => {
    const v = { title: 'Mañana en el Abasto', artists: ['Sumo'] }
    expect(stillVerbatim({ artist: 'Sumo', title: 'Mañana en el Abasto' }, v)).toBe(true)
    expect(stillVerbatim({ artist: 'Sumo', title: 'mañana en el abasto' }, v)).toBe(false)
    expect(stillVerbatim({ artist: 'Zumo', title: 'Mañana en el Abasto' }, v)).toBe(false)
    expect(stillVerbatim({ artist: 'Sumo', title: 'Mañana en el Abasto' }, null)).toBe(false)
  })

  it('un artista con coma se pregunta igual: de MusicBrainz sale que "Earth, Wind & Fire" es uno solo y su carpeta no se corta (Organizar)', () => {
    const cache = new OnlineCache(db)
    const tema = (artist: string, title: string) => {
      const row = { id: 1, artist, title, duration: 215, chromaprint: null, hasPrint: false } as NameRow
      cache.put('deezer', recKey(artist, title), 'ok', [dz(title, artist, 215)])
      return mbFree(cache, recKey(artist, title), [row], () => new Map(), true)
    }
    expect(tema('Sumo', 'La Rubia Tarada')).toEqual({ skip: { title: 'La Rubia Tarada', artists: ['Sumo'] } })
    expect(tema('Earth, Wind & Fire', 'September')).toBeNull()
  })

  it('una grabación de MusicBrainz con el mismo artista, título y duración ya resuelve el tema; una en vivo o de otra duración, no', () => {
    const t = { id: 1, artist: 'Sumo', title: 'Mañana en el Abasto', duration: 250 }
    const artistas: ArtistHit[] = [{ source: 'musicbrainz', id: 'sumo', name: 'Sumo', score: 100, aliases: [] }]
    const rec = (title: string, length: number | null, odd = false): RecHit => ({ source: 'musicbrainz', title, length, credit: [{ name: 'Sumo', join: '' }], odd })
    expect(settled(t, [rec('Mañana en el Abasto', 252)], artistas)).toBe(true)
    expect(settled(t, [rec('Mañana en el Abasto', 252, true)], artistas)).toBe(false)
    expect(settled(t, [rec('Mañana en el Abasto', null)], artistas)).toBe(false)
    expect(settled(t, [rec('Mañana en el Abasto (demo)', 250)], artistas)).toBe(false)
    expect(settled(t, [], artistas)).toBe(false)
  })
})

describe('el panel con varias fuentes', () => {
  // la búsqueda del autor del 11/12, segundo a segundo: tres fuentes rápidas que terminan a los 3 minutos y MusicBrainz a 12 por minuto
  const corrida = (seg: number) => {
    const rapida = (total: number, porSeg: number) => ({ done: Math.min(total, Math.floor(seg * porSeg)), total })
    return [
      { nombre: 'MusicBrainz', ...rapida(170, 12 / 60) },
      { nombre: 'Deezer', ...rapida(124, 1.3) },
      { nombre: 'Discogs', ...rapida(124, 0.9) },
      { nombre: 'AcoustID', ...rapida(166, 2.3) },
    ]
  }
  it('lo que falta es lo de la fuente más lenta, y no cambia de golpe cuando terminan las rápidas', () => {
    const todo = new EtaMeter(), porFuente = new EtaFuentes()
    const a: Record<number, { suma: number | null; fuentes: number | null }> = {}
    for (let seg = 0; seg <= 300; seg++) {
      const f = corrida(seg), done = f.reduce((n, x) => n + x.done, 0), total = f.reduce((n, x) => n + x.total, 0)
      todo.add(seg * 1000, done); porFuente.add(seg * 1000, f)
      a[seg] = { suma: todo.estimate(total - done).minutes, fuentes: porFuente.falta(f) }
    }
    // la cuenta vieja (todo sumado): al minuto prometía menos de 2 minutos; faltaban más de 13
    expect(a[60].suma!).toBeLessThan(2)
    // la nueva dice desde el principio lo que le falta a MusicBrainz (170 a 12 por minuto: 14 min), y baja de a poco
    expect(a[60].fuentes!).toBeGreaterThan(11)
    expect(a[60].fuentes!).toBeLessThan(15)
    expect(a[170].fuentes! - a[190].fuentes!).toBeLessThan(1) // cuando terminan las rápidas no pega ningún salto
    expect(a[300].fuentes!).toBeGreaterThan(7)
    expect(a[300].fuentes!).toBeLessThan(11)
    // y el ritmo de MusicBrainz es el suyo de siempre, no "se desplomó"
    const mb = corrida(300)[0]
    expect(porFuente.de(mb)!.perMinute!).toBeGreaterThan(10)
    expect(porFuente.de(mb)!.perMinute!).toBeLessThan(14)
    // las que terminaron no tienen nada que estimar
    expect(porFuente.de(corrida(300)[1])).toBeNull()
  })

  it('mientras una fuente que sigue no se pueda estimar, no promete nada', () => {
    const m = new EtaFuentes()
    const f = [{ nombre: 'MusicBrainz', done: 0, total: 50 }, { nombre: 'Deezer', done: 40, total: 1000 }]
    m.add(0, [{ ...f[0] }, { ...f[1], done: 0 }]); m.add(30_000, f)
    expect(m.de(f[1])!.minutes).not.toBeNull()
    expect(m.falta(f)).toBeNull() // MusicBrainz todavía no hizo nada: no se sabe
    // una fuente cortada (la clave, internet) no cuenta para lo que falta
    expect(m.falta([{ ...f[0], cortada: 'sin clave' }, f[1]])).not.toBeNull()
  })

  it('una fuente a la que le falta menos de un minuto (y todavía no se dice) no deja al panel sin tiempo', () => {
    // captura del 11/12 a los 50 s: Deezer 58 de 124 sin tiempo todavía, y arriba no decía cuánto faltaba (MusicBrainz: 5 min)
    const m = new EtaFuentes()
    const en = (seg: number) => [{ nombre: 'MusicBrainz', done: Math.floor(seg * 0.4), total: 137 }, { nombre: 'Deezer', done: Math.floor(seg * 1.16), total: 124 }]
    for (let seg = 0; seg <= 50; seg++) m.add(seg * 1000, en(seg))
    const f = en(50)
    expect(m.de(f[1])!.minutes).toBeNull()
    expect(m.de(f[1])!.perMinute).not.toBeNull()
    expect(m.falta(f)!).toBeGreaterThan(4)
    expect(m.falta(f)!).toBeLessThan(6)
  })

  it('lo que se calcula que no va a hacer falta preguntar no cuenta para el tiempo (sí para "X de Y", que es lo seguro)', () => {
    const con = new EtaFuentes(), sin = new EtaFuentes()
    const mb = (seg: number, sobran?: number) => [{ nombre: 'MusicBrainz', done: Math.floor(seg / 2.5), total: 141, sobran }]
    for (let seg = 0; seg <= 50; seg++) { con.add(seg * 1000, mb(seg, 45)); sin.add(seg * 1000, mb(seg)) }
    // a 24 por minuto: con las 121 que quedan, 5 minutos; sin las 45 que se calcula que sobran, 3
    expect(Math.round(sin.falta(mb(50))!)).toBe(5)
    expect(Math.round(con.falta(mb(50, 45))!)).toBe(3)
    expect(Math.round(con.de(mb(50, 45)[0])!.minutes!)).toBe(3)
  })

  it('cada fuente con su nombre, siempre en el mismo orden; la que tiene una regla que la frena, la explica', () => {
    const f = fuentesDe({ deezer: { done: 5, total: 5 }, musicbrainz: { done: 1, total: 9 }, acoustid: { done: 0, total: 0 }, discogs: { done: 2, total: 5, stopped: 'Discogs no aceptó la clave' } })
    expect(f.map((x) => x.nombre)).toEqual(['MusicBrainz', 'Deezer', 'Discogs']) // AcoustID no tenía nada para preguntar
    expect(f[0].regla).toMatch(/un solo pedido por segundo/)
    expect(f[1].regla).toBeUndefined()
    expect(f[2].cortada).toBe('Discogs no aceptó la clave')
    // lo mismo en «Buscar géneros» (solo Discogs desde que Last.fm salió, D213): su propia cuenta
    expect(fuentesDe({ discogs: { done: 12, total: 61 } }).map((x) => `${x.nombre} ${x.done}/${x.total}`)).toEqual(['Discogs 12/61'])
  })
})
