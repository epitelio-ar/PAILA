// "Buscar nombres oficiales", la búsqueda entera con las fuentes simuladas (11/12/2026): qué se le pregunta a MusicBrainz y
// qué no, de a cuántos temas por pedido, cuándo arranca y que la cuenta de la pantalla diga lo mismo que la búsqueda. Un test
// por cada error encontrado (bitácora: docs/pruebas/2026-12-11-nombres-oficiales.md). El resto: tests/nombres-oficiales-ritmo.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@paila/core/db'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { artistKey, officialFindings, printKey, recKey } from '@paila/core/official-findings'
import { OnlineCache, type FetchFn, type HttpRes } from '@paila/core/online/http'
import type { RecHit } from '@paila/core/online/hits'
import { fuentesDe } from '@paila/core/online/avance'
import { baseDePrueba, mbRec, q, res, SIN_ESPERA } from './nombres-oficiales-base'

const base = baseDePrueba()
let db: Db
beforeEach(() => { db = base.db })
const add = base.add, huella = base.huella

describe('la búsqueda entera (fuentes simuladas)', () => {
  /** MusicBrainz conoce a Sumo y a sus temas `temas` (título → segundos); Deezer contesta lo que diga `deezer`. */
  const fuentes = (temas: Record<string, number>, deezer: (q: string) => unknown[], log: string[] = [], mas: (url: string) => HttpRes | null = () => null): FetchFn => async (url, init) => {
    const extra = mas(url)
    if (extra) return extra
    if (url.includes('/ws/2/artist/')) return res(200, { artists: [{ id: 'sumo', name: 'Sumo', score: 100, aliases: [] }] })
    if (url.includes('/ws/2/recording/')) {
      const pedido = q(url)
      log.push(pedido)
      const recordings = Object.entries(temas).filter(([t]) => t.toLowerCase().split(' ').every((w) => pedido.includes(w))).map(([t, seg]) => mbRec('sumo', 'Sumo', t, seg))
      return res(200, { count: recordings.length, recordings })
    }
    if (url.includes('api.deezer.com')) return res(200, { data: deezer(decodeURIComponent(new URL(url).searchParams.get('q') ?? '')) })
    if (url.includes('acoustid')) return res(200, { status: 'ok', results: [] })
    void init
    return res(404, {})
  }

  it('lo que Deezer tiene igual no se le pregunta a MusicBrainz, y la pantalla lo da por buscado', async () => {
    const a = add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250), b = add('b.mp3', 'Sumo', 'La Rubia Tarada', 215)
    const log: string[] = []
    // Deezer tiene "a" igual; "b" con otras mayúsculas
    const deezer = (pedido: string) => (pedido.includes('Abasto') ? [{ title: 'Mañana en el Abasto', duration: 250, artist: { name: 'Sumo' } }] : [{ title: 'La rubia tarada', duration: 215, artist: { name: 'Sumo' } }])
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn: fuentes({ 'La rubia tarada': 215, 'Mañana en el Abasto': 250 }, deezer, log), gapMs: SIN_ESPERA })
    let rows = cleanedRows(db)
    expect(s.todo(rows)).toMatchObject({ musicbrainz: 3, deezer: 2 }) // todavía no se sabe qué dice Deezer: 1 artista + 2 temas
    expect(s.todo(rows).seconds).toBe(4) // lo de la fuente más lenta: MusicBrainz, 1 artista (2 s) y 2 temas (1 s cada uno)
    const totales: number[] = []
    const p = await s.run(rows, (x) => totales.push(x.bySource.musicbrainz?.total ?? -1), () => false)
    expect(log).toEqual(['(recording:(+la +rubia +tarada) AND (arid:sumo))'])
    expect(p.bySource.musicbrainz).toEqual({ done: 2, total: 2 }) // el artista y "b": el total se achicó al saber que "a" no hacía falta
    expect(totales[0]).toBe(3)
    expect(new OnlineCache(db).get('musicbrainz', recKey('Sumo', 'Mañana en el Abasto'))).toEqual({ status: 'skip', data: { title: 'Mañana en el Abasto', artists: ['Sumo'] } })
    // nada por buscar: la cuenta de la pantalla y la del Inicio dicen lo mismo, y lo salteado no cuenta como búsqueda hecha
    expect(s.todo(rows)).toMatchObject({ musicbrainz: 0, deezer: 0, seconds: 0 })
    expect(s.porBuscar(rows).size).toBe(0)
    expect(new OnlineCache(db).counts().musicbrainz).toEqual({ ok: 2, error: 0 })
    // lo salteado no propone nada raro: "a" queda como está
    expect(officialFindings(db, rows).get(a)).toBeUndefined()
    expect(officialFindings(db, rows).get(b)).toEqual([expect.objectContaining({ field: 'title', to: 'La rubia tarada' })])
    // aparece otro archivo del mismo tema escrito distinto: ahí MusicBrainz sí tiene algo para decir, y se le pregunta
    const c = add('c.mp3', 'Sumo', 'mañana en el abasto', 250)
    rows = cleanedRows(db)
    expect(s.todo(rows).musicbrainz).toBe(1)
    expect([...s.porBuscar(rows)].sort()).toEqual([a, c])
    log.length = 0
    await s.run(rows, () => {}, () => false)
    expect(log).toEqual(['(recording:(+mañana +en +el +abasto) AND (arid:sumo))'])
    expect(new OnlineCache(db).get('musicbrainz', recKey('Sumo', 'Mañana en el Abasto'))?.status).toBe('ok')
  })

  it('una búsqueda cortada a la mitad: lo que AcoustID y Deezer ya habían contestado se guarda al retomar, sin pedírselo a MusicBrainz', async () => {
    // el error: esos temas no se contaban como pendientes (bien), pero tampoco se guardaba su respuesta, y Arreglar nombres se
    // quedaba sin lo de MusicBrainz para ellos (validación del 11/12: 40 propuestas distintas)
    const a = add('a.mp3', 'Sumo', 'La Rubia Tarada', 215), b = add('b.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    huella(a, 'AQAAHUOSA')
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', [{ source: 'musicbrainz', id: 'sumo', name: 'Sumo', score: 100, aliases: [] }])
    cache.put('acoustid', printKey('AQAAHUOSA'), 'ok', [{ score: 0.96, recordings: [{ id: 'rec-1', title: 'La rubia tarada', length: 214, credit: [{ name: 'Sumo', join: '' }] }] }])
    for (const [t, seg] of [['La Rubia Tarada', 215], ['Mañana en el Abasto', 250]] as const) cache.put('deezer', recKey('Sumo', t), 'ok', [{ source: 'deezer', title: t, length: seg, credit: [{ name: 'Sumo', join: '' }] }])
    const pedidos: string[] = []
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ acoustid: 'CLAVE1234' }), fetchFn: async (url) => { pedidos.push(url); return res(404, {}) }, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    expect(s.todo(rows)).toMatchObject({ musicbrainz: 0, deezer: 0, acoustid: 0 })
    const p = await s.run(rows, () => {}, () => false)
    expect(pedidos).toEqual([])
    expect(p.total).toBe(0)
    // "a": lo que reconoció AcoustID por el sonido queda como la respuesta de MusicBrainz (son sus grabaciones); "b": salteado
    expect(new OnlineCache(db).get('musicbrainz', recKey('Sumo', 'La Rubia Tarada'))).toMatchObject({ status: 'ok', data: [{ title: 'La rubia tarada', source: 'musicbrainz' }] })
    expect(new OnlineCache(db).get('musicbrainz', recKey('Sumo', 'Mañana en el Abasto'))?.status).toBe('skip')
    expect(officialFindings(db, rows).get(a)).toEqual([expect.objectContaining({ field: 'title', to: 'La rubia tarada' })])
    expect(officialFindings(db, rows).get(b)).toBeUndefined()
  })

  it('lo que las otras fuentes resuelven se descuenta apenas se sabe, también mientras MusicBrainz busca los artistas', async () => {
    // en el panel MusicBrainz decía "17 de 170 · falta unos 6 min" y terminaba en 3: recién descontaba al terminar con los artistas
    for (let i = 1; i <= 6; i++) add(`${i}.mp3`, `Artista${i}`, 'Mañana en el Abasto', 250)
    let soltar = () => {}, frenado = false
    const espera = new Promise<void>((r) => { soltar = r })
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('/ws/2/artist/')) {
        if (decodeURIComponent(url).includes('Artista6')) { frenado = true; await espera } // el último artista tarda
        return res(200, { artists: [] })
      }
      if (url.includes('api.deezer.com')) { const a = /Artista\d/.exec(decodeURIComponent(url))![0]; return res(200, { data: [{ title: 'Mañana en el Abasto', duration: 250, artist: { name: a } }] }) }
      return res(200, { recordings: [] })
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const vistos: { done: number; total: number }[] = []
    const fin = s.run(cleanedRows(db), (p) => vistos.push({ ...p.bySource.musicbrainz! }), () => false)
    // con un artista todavía sin contestar, MusicBrainz ya sabe que los 6 temas no hace falta preguntarlos: le quedan los artistas
    await vi.waitFor(() => { expect(frenado).toBe(true); expect(vistos.at(-1)).toEqual({ done: 5, total: 6 }) }, { timeout: 5000 })
    soltar()
    expect((await fin).bySource.musicbrainz).toEqual({ done: 6, total: 6 })
    expect(vistos[0]).toEqual({ done: 0, total: 12 })
  })

  it('de lo que Deezer todavía no contestó, calcula cuánto va a sobrar (para el tiempo): el panel decía "6 min" y eran 3', async () => {
    for (let i = 1; i <= 12; i++) { const n = String(i).padStart(2, '0'); add(`${n}.mp3`, `Artista${n}`, 'Mañana en el Abasto', 250) }
    let soltar = () => {}, frenado = false
    const espera = new Promise<void>((r) => { soltar = r })
    const fetchFn: FetchFn = async (url) => {
      if (url.includes('/ws/2/artist/')) return res(200, { artists: [] })
      if (url.includes('api.deezer.com')) {
        const a = /Artista\d\d/.exec(decodeURIComponent(url))![0]
        if (Number(a.slice(-2)) > 6) { frenado = true; await espera } // Deezer contesta 6 temas (los tiene igual) y se queda pensando
        return res(200, { data: [{ title: 'Mañana en el Abasto', duration: 250, artist: { name: a } }] })
      }
      return res(200, { recordings: [] })
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const vistos: { done: number; total: number; sobran?: number }[] = []
    const fin = s.run(cleanedRows(db), (p) => vistos.push({ ...p.bySource.musicbrainz! }), () => false)
    // 12 artistas hechos; de los 6 temas que faltan saber, se calcula que sobran los 6 (los 6 que se supieron, sobraron)
    await vi.waitFor(() => { expect(frenado).toBe(true); expect(vistos.at(-1)).toEqual({ done: 12, total: 18, sobran: 6 }) }, { timeout: 5000 })
    expect(fuentesDe({ musicbrainz: vistos.at(-1) })[0]).toMatchObject({ done: 12, total: 18, sobran: 6 })
    soltar()
    expect((await fin).bySource.musicbrainz).toEqual({ done: 12, total: 12 })
  })

  it('con Deezer apagado no se saltea nada (aunque haya respuestas viejas guardadas)', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    new OnlineCache(db).put('deezer', recKey('Sumo', 'Mañana en el Abasto'), 'ok', [{ source: 'deezer', title: 'Mañana en el Abasto', length: 250, credit: [{ name: 'Sumo', join: '' }] }])
    const log: string[] = []
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), useDeezer: () => false, fetchFn: fuentes({ 'Mañana en el Abasto': 250 }, () => [], log), gapMs: SIN_ESPERA })
    await s.run(cleanedRows(db), () => {}, () => false)
    expect(log).toHaveLength(1)
  })

  it('doce temas van en dos pedidos (antes, doce), y cada uno queda guardado con sus grabaciones', async () => {
    const temas: Record<string, number> = {}
    for (let i = 1; i <= 12; i++) { const t = `Tema numero${i} unico${i}`; temas[t] = 200 + i; add(`${i}.mp3`, 'Sumo', t.toUpperCase(), 200 + i) }
    const log: string[] = []
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn: fuentes(temas, () => [], log), gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    const p = await s.run(rows, () => {}, () => false)
    expect(log).toHaveLength(2)
    expect(log[0].split(' OR ')).toHaveLength(10)
    expect(p.bySource.musicbrainz).toEqual({ done: 13, total: 13 })
    expect(p.found).toBe(12)
    const cache = new OnlineCache(db)
    for (const r of rows) expect(cache.lista<RecHit>('musicbrainz', recKey(r.artist!, r.title!)).map((h) => h.title.toUpperCase())).toEqual([r.title])
  })

  it('si a un tema no le llegaron todas sus grabaciones y con esas no alcanza, se pide ese tema solo (una vez)', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    add('b.mp3', 'Sumo', 'La Rubia Tarada', 215)
    const log: string[] = []
    const fetchFn = fuentes({}, () => [], log, (url) => {
      if (!url.includes('/ws/2/recording/')) return null
      const pedido = q(url)
      log.push(pedido)
      // juntos: de "Mañana en el Abasto" llegan solo versiones en vivo (más largas) y el pedido quedó cortado
      if (pedido.includes(' OR (recording')) return res(200, { count: 300, recordings: [mbRec('sumo', 'Sumo', 'Mañana en el Abasto', 400), mbRec('sumo', 'Sumo', 'La rubia tarada', 215)] })
      return res(200, { count: 2, recordings: [mbRec('sumo', 'Sumo', 'Mañana en el Abasto', 400), mbRec('sumo', 'Sumo', 'Mañana en el Abasto', 251)] })
    })
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    const p = await s.run(rows, () => {}, () => false)
    expect(log.map((x) => x.split(' OR (recording').length)).toEqual([2, 1])
    expect(log[1]).toBe('(recording:(+mañana +en +el +abasto) AND (arid:sumo))')
    // la de la duración del archivo queda primera
    expect(new OnlineCache(db).lista<RecHit>('musicbrainz', recKey('Sumo', 'Mañana en el Abasto')).map((h) => h.length)).toEqual([251, 400])
    expect(p.bySource.musicbrainz).toEqual({ done: 3, total: 3 })
  })

  it('lo que no aparece con todas sus palabras se pregunta solo, como antes (trae también lo escrito parecido)', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    add('b.mp3', 'Sumo', 'Dont Stop', 200) // MusicBrainz lo tiene como "Don't Stop": con "dont" no aparece
    const log: string[] = []
    const fetchFn = fuentes({ 'Mañana en el Abasto': 250 }, () => [], log, (url) => (url.includes('/ws/2/recording/') && url.includes('limit=10&') === false && url.endsWith('limit=10') ? res(200, { recordings: [mbRec('sumo', 'Sumo', "Don't Stop", 200)] }) : null))
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    const p = await s.run(rows, () => {}, () => false)
    expect(log).toEqual(['(recording:(+mañana +en +el +abasto) AND (arid:sumo)) OR (recording:(+dont +stop) AND (arid:sumo))'])
    expect(new OnlineCache(db).lista<RecHit>('musicbrainz', recKey('Sumo', 'Dont Stop')).map((h) => h.title)).toEqual(["Don't Stop"])
    expect(p.bySource.musicbrainz).toEqual({ done: 3, total: 3 })
    expect(s.todo(rows).musicbrainz).toBe(0)
  })

  it('si el pedido de a varios falla, cada tema se pregunta solo y no se pierde ninguno', async () => {
    add('a.mp3', 'Sumo', 'Mañana en el Abasto', 250)
    add('b.mp3', 'Sumo', 'La Rubia Tarada', 215)
    const solos: string[] = []
    const fetchFn = fuentes({}, () => [], [], (url) => {
      if (!url.includes('/ws/2/recording/')) return null
      if (url.endsWith('limit=100')) return res(500, {})
      solos.push(q(url))
      return res(200, { recordings: [mbRec('sumo', 'Sumo', 'Mañana en el Abasto', 250)] })
    })
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({}), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    const p = await s.run(rows, () => {}, () => false)
    expect(solos).toHaveLength(2)
    expect(p.bySource.musicbrainz).toEqual({ done: 3, total: 3 })
    expect(s.todo(rows).musicbrainz).toBe(0)
  })

  it('MusicBrainz empieza con los temas que ya se pueden preguntar: no espera a que AcoustID termine con todos', async () => {
    // once temas con huella; AcoustID tarda con la del último. Antes MusicBrainz no pedía ningún tema hasta que terminara AcoustID.
    const temas: Record<string, number> = {}
    for (let i = 1; i <= 11; i++) { const t = `Tema numero${i} unico${i}`; temas[t] = 200 + i; huella(add(`${String(i).padStart(2, '0')}.mp3`, 'Sumo', t, 200 + i), `AQAA${i}`) }
    const log: string[] = []
    let soltar = () => {}, frenado = false
    const espera = new Promise<void>((r) => { soltar = r })
    const base = fuentes(temas, () => [], log)
    const fetchFn: FetchFn = async (url, init) => {
      if (url.includes('acoustid') && (init?.body as string ?? '').includes('fingerprint=AQAA11')) { frenado = true; await espera }
      return base(url, init)
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ acoustid: 'CLAVE1234' }), fetchFn, gapMs: SIN_ESPERA })
    const fin = s.run(cleanedRows(db), () => {}, () => false)
    await vi.waitFor(() => { expect(frenado).toBe(true); expect(log).toHaveLength(1) }, { timeout: 5000 })
    expect(log[0].split(' OR ')).toHaveLength(10) // los diez que AcoustID ya contestó; el once espera su respuesta
    soltar()
    const p = await fin
    expect(log).toHaveLength(2)
    expect(p.bySource.musicbrainz).toEqual({ done: 12, total: 12 })
  })

  it('cancelar mientras MusicBrainz espera a otra fuente termina la búsqueda (no queda colgada) y lo que faltaba queda para retomar', async () => {
    const temas: Record<string, number> = {}
    for (let i = 1; i <= 3; i++) { const t = `Tema numero${i} unico${i}`; temas[t] = 200 + i; huella(add(`${i}.mp3`, 'Sumo', t, 200 + i), `AQAA${i}`) }
    const log: string[] = []
    let soltar = () => {}, frenado = false, cancelada = false
    const espera = new Promise<void>((r) => { soltar = r })
    const base2 = fuentes(temas, () => [], log)
    const fetchFn: FetchFn = async (url, init) => {
      if (url.includes('acoustid') && (init?.body as string ?? '').includes('fingerprint=AQAA3')) { frenado = true; await espera }
      return base2(url, init)
    }
    const s = new OfficialSearch(db, { ua: 'x', keys: () => ({ acoustid: 'CLAVE1234' }), fetchFn, gapMs: SIN_ESPERA })
    const rows = cleanedRows(db)
    const fin = s.run(rows, () => {}, () => cancelada)
    await vi.waitFor(() => expect(frenado).toBe(true), { timeout: 5000 })
    await new Promise((r) => setTimeout(r, 30)) // MusicBrainz ya buscó al artista y espera a AcoustID para armar el grupo
    cancelada = true
    soltar()
    const p = await fin
    expect(log).toEqual([]) // no llegó a preguntar ningún tema
    expect(p.bySource.musicbrainz).toEqual({ done: 1, total: 4 })
    expect(s.todo(rows).musicbrainz).toBe(3)
  })
})
