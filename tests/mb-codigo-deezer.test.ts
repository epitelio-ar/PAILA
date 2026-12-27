// Deezer en «Disco, año y pista» (core/mb-codigo.ts): es una ayuda para lo que ni el sonido ni el nombre encontraron y tiene
// código. Caído o lento no puede dar por preguntado lo que no se preguntó ni tener parada la búsqueda, y la barra dice qué hace
// (revisión del 26/12). Con un internet de mentira.
import { describe, expect, it } from 'vitest'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { Deezer } from '@paila/core/online/sources'
import type { Avance } from '@paila/core/online/avance'
import { baseConDiscos, res } from './motor-base'

const base = baseConDiscos(2) // 6 temas: «Artista d» - «Tema d-t»
const COD = (n: number) => `ARF4118${String(n).padStart(5, '0')}`
const todosConCodigo = () => { for (let id = 1; id <= 6; id++) base.db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (?, 1000, 1, ?)').run(id, COD(id)) }
const guardado = (id: number) => JSON.parse((base.db.prepare('SELECT result FROM mb_lookup WHERE file_id = ?').get(id) as { result: string }).result) as { cod?: string; sinCodigo?: boolean; mbid?: string }
const grabacion = (id: string, title: string, artist: string) => ({ id, title, score: 100, length: 200_000, 'first-release-date': '1999-03-01', 'artist-credit': [{ name: artist, artist: { name: artist } }], releases: [{ id: 'r', title: 'Disco', date: '1999-03-01', status: 'Official', 'release-group': { id: 'g', 'primary-type': 'Album' } }] })

function internet(deezer: (codigo: string) => Promise<unknown> | unknown, porNombre: (t: string, a: string) => object[] = () => []) {
  const aDeezer: string[] = [], orden: string[] = []
  const fetchFn = async (url: string) => {
    const u = decodeURIComponent(url)
    if (u.includes('api.deezer.com')) { const c = u.split('isrc:')[1]; aDeezer.push(c); orden.push(`deezer ${c}`); const r = await deezer(c); return r && typeof r === 'object' && 'status' in r ? r : res(200, r ?? { error: { type: 'DataException', message: 'no data', code: 800 } }) }
    if (u.includes('isrc:(')) return res(200, { count: 0, recordings: [] })
    const m = u.match(/recording:"([^"]*)" AND artist:"([^"]*)"/)
    if (m) orden.push(`nombre ${m[1]}`)
    return res(200, { recordings: m ? porNombre(m[1], m[2]) : [] })
  }
  const mb = new MusicBrainz(base.db, 't', fetchFn as never, 0)
  mb.deezerDe = () => new Deezer(fetchFn as never, 0)
  return { mb, aDeezer, orden }
}

describe('Deezer por el código: caído o lento', () => {
  it('caído: después de 3 fallas seguidas no se le pregunta más, y NINGUNO queda como preguntado (tampoco del 4.º en adelante)', async () => {
    todosConCodigo()
    const caido = internet(() => res(500, {}))
    await caido.mb.run(() => {}, () => false)
    expect(new Set(caido.aDeezer).size).toBe(3) // tres temas, y no insiste con los demás
    for (let id = 1; id <= 6; id++) { expect(guardado(id).sinCodigo).toBe(true); expect(guardado(id).cod).toBeUndefined() }
    // vuelve Deezer: se retoma solo, se les pregunta a los 6 y no se repite la búsqueda por el nombre
    const vuelve = internet(() => null)
    expect(await vuelve.mb.run(() => {}, () => false)).toMatchObject({ looked: 6 })
    expect(new Set(vuelve.aDeezer).size).toBe(6)
    expect(vuelve.orden.filter((x) => x.startsWith('nombre'))).toHaveLength(0)
    for (let id = 1; id <= 6; id++) expect(guardado(id)).toMatchObject({ cod: COD(id) })
  })

  it('lento: se lo espera poco, a la tercera se deja de preguntar, y lo que el nombre encuentra no espera a Deezer', async () => {
    todosConCodigo()
    const lento = internet(() => new Promise(() => {}), (t, a) => (t === 'Tema 1-1' || t === 'Tema 2-3' ? [grabacion(`n-${t}`, t, a)] : []))
    lento.mb.esperaDeezerMs = 30
    const avisos: Avance[] = []
    const t0 = Date.now()
    const r = await lento.mb.run((p) => avisos.push({ ...p }), () => false)
    expect(Date.now() - t0).toBeLessThan(3000)
    expect(r).toMatchObject({ looked: 6, found: 2, errors: 0 })
    expect(lento.aDeezer).toEqual([COD(2), COD(3), COD(4)]) // por el 1 no se pregunta (lo encontró el nombre); después del tercero, basta
    expect(guardado(1)).toMatchObject({ mbid: 'n-Tema 1-1', cod: COD(1) })
    expect(guardado(6)).toMatchObject({ mbid: 'n-Tema 2-3', cod: COD(6) }) // el último salió igual, sin esperar a Deezer
    expect(guardado(5).sinCodigo).toBe(true)
    // a cada tema se le pregunta a Deezer recién después de buscarlo por el nombre
    expect(lento.orden.indexOf('nombre Tema 1-2')).toBeLessThan(lento.orden.indexOf(`deezer ${COD(2)}`))
    // y la barra dice qué está haciendo
    expect(avisos.some((a) => a.current === 'Deezer: Artista 1 - Tema 1-2')).toBe(true)
  })

  it('la barra muestra a Deezer con sus pedidos cuando se le preguntó', async () => {
    todosConCodigo()
    const n = internet(() => null)
    const avisos: Avance[] = []
    await n.mb.run((p) => avisos.push({ ...p }), () => false)
    expect(avisos.at(-1)?.bySource?.deezer).toEqual({ done: 6, total: 6 })
    expect(avisos[0].bySource?.deezer).toBeUndefined()
  })
})
