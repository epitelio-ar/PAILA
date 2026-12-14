// Ordenar → Nombres y tags → «Disco, año y pista» (el autor, 14/12: «Buscando en MusicBrainz», 11 temas por minuto, «falta 1 h
// 2 min» con 694 temas). Eran hasta 3 pedidos por tema a MusicBrainz (una grabación reconocida por el sonido en cada uno), de a uno
// y a un pedido por segundo. Ahora las grabaciones de toda una tanda van en un pedido (rid:(a OR b…)) y por el nombre solo va lo
// que el sonido no resolvió; la franja dice cuánto va de cada servicio. Sin reloj ni red.
import { describe, expect, it } from 'vitest'
import { LOTE, MusicBrainz } from '@paila/core/musicbrainz'
import { OnlineCache } from '@paila/core/online/http'
import { recKey } from '@paila/core/official-findings'
import type { Avance } from '@paila/core/online/avance'
import { baseConDiscos, res } from './motor-base'

const base = baseConDiscos(4) // 12 temas, sin año ni pista
const disco = (n: number) => ({ id: `rel-${n}`, title: `Disco ${n}`, date: '1999-03-01', status: 'Official', 'release-group': { id: `g-${n}`, 'primary-type': 'Album' }, media: [{ position: 1, 'track-offset': n - 1, track: [{ number: String(n), title: 't' }] }] })
const grabacion = (id: string, title: string, artist: string, n: number) => ({ id, title, score: 100, length: 200_000, 'first-release-date': '1999-03-01', 'artist-credit': [{ name: artist, artist: { name: artist } }], releases: [disco(n)], tags: [{ name: 'rock', count: 2 }] })

describe('Disco, año y pista: MusicBrainz de a muchos', () => {
  it('las grabaciones reconocidas por el sonido van todas juntas; por el nombre, solo lo que el sonido no resolvió', async () => {
    const urls: string[] = []
    const fetchFn = async (url: string) => {
      const u = decodeURIComponent(url); urls.push(u)
      const ids = u.match(/rid:\(([^)]*)\)/)?.[1].split(' OR ') ?? []
      // de los temas 1 a 8 se conoce la grabación (la del 3 tiene dos); la "rec-9" que dio el sonido MusicBrainz ya no la tiene
      return res(200, { recordings: ids.filter((id) => id !== 'rec-9').map((id) => { const k = Number(id.match(/rec-(\d+)/)![1]); return grabacion(id, `Tema ${Math.ceil(k / 3)}-${((k - 1) % 3) + 1}`, `Artista ${Math.ceil(k / 3)}`, ((k - 1) % 3) + 1) }) })
    }
    const mb = new MusicBrainz(base.db, 't', fetchFn as never, 0)
    // el sonido: del 1 al 9 lo reconoce (el 3, con dos grabaciones); 10 a 12, no
    mb.sonidoDe = async (id) => (id <= 9 ? (id === 3 ? ['rec-3', 'rec-3b'] : [`rec-${id}`]) : [])
    const avances: Avance[] = []
    const r = await mb.run((p) => avances.push(p), () => false)
    expect(r.looked).toBe(12)
    const porSonido = urls.filter((u) => u.includes('rid:(')), porNombre = urls.filter((u) => u.includes('recording:"'))
    expect(porSonido).toHaveLength(1) // antes: 10 pedidos, uno por grabación
    expect(porNombre.map((u) => u.match(/recording:"([^"]*)"/)![1])).toEqual(['Tema 3-3', 'Tema 4-1', 'Tema 4-2', 'Tema 4-3']) // el 9 y los sin sonido
    expect(mb.cached(1)).toMatchObject({ status: 'ok', result: { album: 'Disco 1', year: '1999', sonido: true, porTema: true } })
    // la franja: cuánto va de cada servicio (y lo de MusicBrainz, en pedidos)
    const fin = avances.at(-1)!
    expect(fin).toMatchObject({ done: 12, total: 12 })
    expect(fin.bySource).toEqual({ acoustid: { done: 12, total: 12 }, musicbrainz: { done: 5, total: 5 } })
    expect(LOTE).toBeGreaterThanOrEqual(12)
  })

  it('si el pedido de toda la tanda falla, esos temas quedan con error (no «sin resultado») y los demás siguen por el nombre', async () => {
    const fetchFn = async (url: string) => (decodeURIComponent(url).includes('rid:(') ? res(500, {}) : res(200, { recordings: [] }))
    const mb = new MusicBrainz(base.db, 't', fetchFn as never, 0)
    mb.sonidoDe = async (id) => (id <= 2 ? [`rec-${id}`] : [])
    const r = await mb.run(() => {}, () => false)
    expect(r).toMatchObject({ looked: 12, errors: 2, found: 0 })
    expect(mb.cached(1)?.status).toBe('error')
    expect(mb.cached(3)?.status).toBe('sin_resultado')
  })

  it('lo que Nombres oficiales ya le preguntó a MusicBrainz sin que viniera ese tema no se pregunta de nuevo', async () => {
    const cache = new OnlineCache(base.db)
    // del 4-1 vino solo otra canción; del 4-2, el mismo título con otra duración; del 4-3, el mismo (hay que preguntar)
    cache.put('musicbrainz', recKey('Artista 4', 'Tema 4-1'), 'ok', [{ source: 'musicbrainz', title: 'Otra', credit: [], length: 200 }])
    cache.put('musicbrainz', recKey('Artista 4', 'Tema 4-2'), 'ok', [{ source: 'musicbrainz', title: 'Tema 4-2', credit: [], length: 320 }])
    cache.put('musicbrainz', recKey('Artista 4', 'Tema 4-3'), 'ok', [{ source: 'musicbrainz', title: 'Tema 4-3', credit: [], length: 203 }])
    const urls: string[] = []
    const mb = new MusicBrainz(base.db, 't', (async (url: string) => { urls.push(decodeURIComponent(url)); return res(200, { recordings: [] }) }) as never, 0)
    const r = await mb.run(() => {}, () => false)
    expect(r.looked).toBe(12)
    const pedidos = urls.map((u) => u.match(/recording:"([^"]*)"/)?.[1])
    expect(pedidos).not.toContain('Tema 4-1')
    expect(pedidos).not.toContain('Tema 4-2')
    expect(pedidos).toContain('Tema 4-3')
    expect(urls).toHaveLength(10)
    expect(mb.cached(10)?.status).toBe('sin_resultado')
  })
})
