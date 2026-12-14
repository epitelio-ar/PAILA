// El motor común de internet (docs/pruebas/2026-12-12-motor-internet.md), un test por cada cosa que estaba mal:
// - ningún pedido tenía tiempo límite: uno colgado trababa su fila, y Cancelar no lo cortaba;
// - el ritmo era de cada búsqueda y no del servicio: dos a la vez le pedían a MusicBrainz o a Discogs el doble de lo permitido;
// - "5 fallas seguidas y se corta" estaba escrito cinco veces, con reglas distintas.
import { describe, expect, it, vi } from 'vitest'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import { Covers } from '@paila/core/covers'
import { GenreSearch } from '@paila/core/genres-run'
import { lookupIsrcs } from '@paila/core/listdeezer'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { KeyError, OnlineCache, Polite, sinConexion, type FetchFn } from '@paila/core/online/http'
import { Cancelado, Fila, SEGUIDAS, Seguidas, type Pedido } from '@paila/core/online/motor'
import { pedirJson } from '@paila/core/online/pedir'
import { SERVICIOS, TIEMPO_LIMITE_MS, Tardo } from '@paila/core/online/ritmo'
import { Deezer } from '@paila/core/online/sources'
import { baseConDiscos, internetFalso, res, separacionMinima } from './motor-base'

const base = baseConDiscos(3)
const discogs = { token: 'prueba' }
/** Nadie contesta nunca, ni le hace caso a la señal de corte (el peor caso). */
const colgado: FetchFn = () => new Promise(() => {})
const reloj = async <T>(fn: () => Promise<T>): Promise<T> => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] })
  try { return await fn() } finally { vi.useRealTimers() }
}
/** Deja correr el reloj simulado hasta que `p` termine. */
const hasta = async <T>(p: Promise<T>): Promise<T> => {
  let listo = false
  p.then(() => { listo = true }, () => { listo = true })
  for (let i = 0; i < 600 && !listo; i++) await vi.advanceTimersByTimeAsync(500)
  return p
}

describe('tiempo límite', () => {
  it('un pedido que no contesta se corta solo, y el pedido de verdad se aborta', () => reloj(async () => {
    let señal: AbortSignal | undefined
    const t0 = Date.now()
    const p = new Polite('Deezer', 0, (_u, init) => { señal = init?.signal; return new Promise(() => {}) }).get('https://api.deezer.com/x')
    const fin = p.then(() => null, (e) => e)
    await vi.advanceTimersByTimeAsync(TIEMPO_LIMITE_MS + 10)
    const e = await fin
    expect(e).toBeInstanceOf(Tardo)
    expect((e as Error).message).toMatch(/Deezer no contestó en 20 segundos/)
    expect(Date.now() - t0).toBeLessThan(TIEMPO_LIMITE_MS + 1000)
    expect(señal?.aborted).toBe(true)
    // es como un corte de internet: no dice nada del tema, se pregunta de nuevo la próxima vez
    expect(sinConexion(e)).toBe(true)
  }))

  it('una respuesta que llega a tiempo no se toca', () => reloj(async () => {
    const p = new Polite('Deezer', 0, async () => res(200, { ok: 1 })).json('https://api.deezer.com/x')
    await vi.advanceTimersByTimeAsync(TIEMPO_LIMITE_MS * 2)
    expect(await p).toEqual({ ok: 1 })
  }))
})

describe('Cancelar', () => {
  it('corta el pedido en camino, sin esperar al tiempo límite', async () => {
    let señal: AbortSignal | undefined
    const http = new Polite('Deezer', 0, (_u, init) => { señal = init?.signal; return new Promise(() => {}) })
    const c = new AbortController()
    http.corte = c.signal
    const t0 = performance.now()
    const p = http.get('https://api.deezer.com/x')
    setTimeout(() => c.abort(), 30)
    await expect(p).rejects.toBeInstanceOf(Cancelado)
    expect(performance.now() - t0).toBeLessThan(500)
    expect(señal?.aborted).toBe(true)
  })

  it('corta también la espera del turno (MusicBrainz, un pedido por segundo)', async () => {
    const http = new Polite('MusicBrainz', 5000, async () => res(200, {}))
    const c = new AbortController()
    http.corte = c.signal
    await http.get('a')
    const t0 = performance.now()
    const p = http.get('b') // le toca recién en 5 s
    setTimeout(() => c.abort(), 30)
    await expect(p).rejects.toBeInstanceOf(Cancelado)
    expect(performance.now() - t0).toBeLessThan(500)
  })

  // cada búsqueda con un pedido colgado: Cancelar la tiene que soltar en menos de un segundo
  const busquedas: Record<string, (cancelado: () => boolean) => Promise<unknown>> = {
    'nombres oficiales': (c) => new OfficialSearch(base.db, { ua: 't', keys: () => ({ discogs, acoustid: 'k' }), fetchFn: colgado }).run(cleanedRows(base.db), () => {}, c),
    géneros: (c) => new GenreSearch(base.db, { ua: 't', keys: () => ({ discogs }), fetchFn: colgado }).run(cleanedRows(base.db), () => {}, c),
    'Completar desde internet': (c) => new MusicBrainz(base.db, 't', colgado).run(() => {}, c),
    Discos: (c) => new AlbumCheck(base.db, new AlbumSources(base.db, { ua: 't', discogs, fetchFn: colgado })).run(() => {}, c),
    tapas: (c) => new Covers(base.db, null as never, () => null, new AlbumCheck(base.db, new AlbumSources(base.db, { ua: 't', fetchFn: colgado })), { ua: 't', fetchFn: colgado }).scan(() => {}, c),
    'los ISRC de una lista': (c) => lookupIsrcs(base.db, ['ARF411800001', 'ARF411800002'], new Deezer(colgado), undefined, c),
  }
  for (const [nombre, correr] of Object.entries(busquedas)) {
    it(`${nombre}: con un pedido colgado, corta en menos de 1 s y no anota nada`, async () => {
      let cancelado = false
      const p = correr(() => cancelado)
      await new Promise((r) => setTimeout(r, 150))
      const t0 = performance.now()
      cancelado = true
      await p
      expect(performance.now() - t0).toBeLessThan(1000)
      // un pedido cortado no dice nada del tema: no queda guardado como error
      expect((base.db.prepare("SELECT COUNT(*) AS n FROM online_cache WHERE status = 'error'").get() as { n: number }).n).toBe(0)
      expect((base.db.prepare("SELECT COUNT(*) AS n FROM mb_lookup WHERE status = 'error'").get() as { n: number }).n).toBe(0)
    })
  }
})

describe('el ritmo es del servicio, no de cada búsqueda', () => {
  it('dos clientes del mismo servicio comparten la fila', () => reloj(async () => {
    const { fetchFn, salidas } = internetFalso()
    const a = new Polite('MusicBrainz', undefined, fetchFn), b = new Polite('MusicBrainz', undefined, fetchFn)
    await hasta(Promise.all([a.get('https://musicbrainz.org/1'), b.get('https://musicbrainz.org/2'), a.get('https://musicbrainz.org/3'), b.get('https://musicbrainz.org/4')]))
    expect(salidas.get('MusicBrainz')!.length).toBe(4)
    expect(separacionMinima(salidas.get('MusicBrainz'))).toBeGreaterThanOrEqual(SERVICIOS.MusicBrainz.gapMs)
  }))

  it('nombres, géneros, Completar y Discos a la vez: MusicBrainz y Discogs reciben un pedido por segundo en total', () => reloj(async () => {
    const { fetchFn, salidas } = internetFalso()
    const filas = cleanedRows(base.db), nunca = () => false
    await hasta(Promise.all([
      new OfficialSearch(base.db, { ua: 't', keys: () => ({ discogs }), fetchFn }).run(filas, () => {}, nunca),
      new GenreSearch(base.db, { ua: 't', keys: () => ({ discogs }), fetchFn }).run(filas, () => {}, nunca),
      new MusicBrainz(base.db, 't', fetchFn).run(() => {}, nunca),
      new AlbumCheck(base.db, new AlbumSources(base.db, { ua: 't', discogs, fetchFn })).run(() => {}, nunca),
    ]))
    for (const s of ['MusicBrainz', 'Discogs', 'Deezer'] as const) {
      expect(salidas.get(s)!.length, s).toBeGreaterThan(5)
      expect(separacionMinima(salidas.get(s)), s).toBeGreaterThanOrEqual(SERVICIOS[s].gapMs)
    }
  }))

  it('la caja de búsqueda: MusicBrainz por la misma fila; Deezer sale ya (lo espera alguien mirando)', () => reloj(async () => {
    const { fetchFn, salidas } = internetFalso((url) => (url.includes('/falla') ? res(500, {}) : undefined))
    const pedir = pedirJson(() => 'PAILA-test', fetchFn)
    const mb = new Polite('MusicBrainz', undefined, fetchFn)
    await hasta(Promise.all([mb.get('https://musicbrainz.org/a'), pedir('https://musicbrainz.org/b'), pedir('https://api.deezer.com/1'), pedir('https://api.deezer.com/2')]))
    expect(separacionMinima(salidas.get('MusicBrainz'))).toBeGreaterThanOrEqual(SERVICIOS.MusicBrainz.gapMs)
    expect(separacionMinima(salidas.get('Deezer'))).toBe(0)
    await expect(pedir('https://api.deezer.com/falla')).rejects.toThrow('HTTP 500')
  }))
})

describe('una sola regla de fallas seguidas', () => {
  const pedido = (key: string, ask: () => Promise<unknown>): Pedido => ({ area: 'deezer', key, label: key, item: key, ask })
  const armar = () => {
    const cache = new OnlineCache(base.db), tablero = { done: 0, total: 10, current: '' }, hallados: string[] = []
    const fila = new Fila({ done: 0, total: 10 }, { cache, tablero, avisar: () => {}, hallado: (i) => hallados.push(i) })
    return { cache, tablero, fila, hallados }
  }

  it(`${SEGUIDAS} fallas seguidas cortan; una que sale bien vuelve la cuenta a cero; Cancelar no cuenta`, () => {
    const s = new Seguidas()
    for (let i = 0; i < SEGUIDAS - 1; i++) expect(s.falla(new Error('x'))).toBe(false)
    s.ok()
    for (let i = 0; i < SEGUIDAS - 1; i++) expect(s.falla(new Error('x'))).toBe(false)
    expect(s.falla(new Cancelado())).toBe(false)
    expect(s.falla(new Error('x'))).toBe(true)
  })

  it('la fila se corta a las 5 seguidas y lo que falta sale de la cuenta; lo que contestó mal queda anotado', async () => {
    const { cache, tablero, fila } = armar()
    await fila.correr(Array.from({ length: 10 }, (_, i) => pedido(`k${i}`, async () => { throw new Error('Deezer respondió 500') })), undefined, 1)
    expect(fila.carril).toMatchObject({ done: 5, total: 10, stopped: 'Se cortó: Deezer respondió 500' })
    expect(tablero).toMatchObject({ done: 5, total: 5 })
    expect(cache.get('deezer', 'k0')?.status).toBe('error')
    expect(cache.get('deezer', 'k5')).toBeNull()
  })

  it('con dos pedidos en camino, el que vuelve después del corte no descuadra la cuenta (nunca "6 de 5")', async () => {
    const { tablero, fila } = armar()
    const lento = () => new Promise((_r, rej) => setTimeout(() => rej(new Error('Deezer respondió 500')), 5))
    await fila.correr(Array.from({ length: 10 }, (_, i) => pedido(`k${i}`, lento)))
    expect(fila.carril.stopped).toBeTruthy()
    expect(tablero.total).toBe(tablero.done)
    expect(tablero.done).toBe(fila.carril.done)
  })

  it('sin internet o sin respuesta a tiempo: cuenta para cortar, pero no queda guardado (se pregunta de nuevo)', async () => {
    const { cache, fila } = armar()
    await fila.correr(Array.from({ length: 10 }, (_, i) => pedido(`k${i}`, async () => { throw i % 2 ? new Tardo('Deezer', 20_000) : new TypeError('fetch failed') })), undefined, 1)
    expect(fila.carril.stopped).toMatch(/Se cortó internet/)
    expect(cache.get('deezer', 'k0')).toBeNull()
    expect(cache.get('deezer', 'k1')).toBeNull()
  })

  it('un servicio que pide ir más despacio y después contesta no es una falla', async () => {
    const { cache, fila, hallados } = armar()
    let n = 0
    const http = new Polite('Deezer', 0, async () => (++n % 2 ? res(429, {}, { 'retry-after': '0' }) : res(200, { data: [1] })))
    await fila.correr(Array.from({ length: 8 }, (_, i) => pedido(`k${i}`, async () => (await http.json<{ data: number[] }>('https://api.deezer.com/x')).data)))
    expect(fila.carril).toEqual({ done: 8, total: 10 })
    expect(n).toBe(16)
    expect(hallados.length).toBe(8)
    expect(cache.get('deezer', 'k7')?.status).toBe('ok')
  })

  it('la clave que no anda corta la fuente al primer pedido, y Cancelar la suelta sin contar nada', async () => {
    const a = armar()
    await a.fila.correr([pedido('k0', async () => { throw new KeyError('Discogs no aceptó la clave') }), pedido('k1', async () => 1)], undefined, 1)
    expect(a.fila.carril).toMatchObject({ done: 0, clave: true, stopped: 'Discogs no aceptó la clave' })
    const b = armar()
    await b.fila.correr([pedido('k0', async () => { throw new Cancelado() }), pedido('k1', async () => { throw new Cancelado() })])
    expect(b.fila.carril).toEqual({ done: 0, total: 10 })
    expect(b.cache.get('deezer', 'k0')).toBeNull()
  })
})
