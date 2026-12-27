// Nombres oficiales: el tema de Deezer que tiene el código de grabación (ISRC) del archivo, como evidencia (D227, paso 4;
// core/official-codigo.ts). Con un internet inventado: nadie conoce nada por el nombre, y Deezer contesta por código lo que diga
// cada test. Sin reloj ni red.
import { describe, expect, it } from 'vitest'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { officialFindings } from '@paila/core/official-findings'
import { OnlineCache } from '@paila/core/online/http'
import { isrcKey } from '@paila/core/listdeezer'
import { baseConDiscos, internetFalso, res } from './motor-base'

const base = baseConDiscos(1) // «Artista 1» - «Tema 1-1», «Tema 1-2» y «Tema 1-3», de 200 s
const COD = 'ARF411800001'
const SIN_ESPERA = { musicbrainz: 0, deezer: 0, discogs: 0, acoustid: 0, audd: 0 }
const conCodigo = (id: number, isrc = COD) => base.db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (?, 1000, 1, ?)').run(id, isrc)
const tema = (title: string, artist: string, duration = 200) => ({ id: 77, title, duration, artist: { name: artist } })

/** La búsqueda con Deezer contestando eso por código; devuelve también a qué direcciones de Deezer se pidió por código. */
function buscador(porCodigo: (codigo: string) => object | null, deezer = true) {
  const pedidos: string[] = []
  const { fetchFn } = internetFalso((url, s) => {
    const u = decodeURIComponent(url)
    if (s !== 'Deezer' || !u.includes('/track/isrc:')) return undefined
    pedidos.push(u)
    return res(200, porCodigo(u.split('isrc:')[1]) ?? { error: { type: 'DataException', message: 'no data', code: 800 } })
  })
  const s = new OfficialSearch(base.db, { ua: 't', fetchFn, gapMs: SIN_ESPERA, useDeezer: () => deezer, keys: () => ({}) })
  return { s, pedidos, correr: () => s.run(cleanedRows(base.db), () => {}, () => false) }
}

describe('Nombres oficiales: el tema de Deezer por el código de grabación', () => {
  it('se pregunta por el código de los temas que lo traen, solo el código, y cuenta en lo que falta buscar', async () => {
    conCodigo(1)
    const b = buscador(() => tema('Tema 1-1', 'Artista 1'))
    const antes = b.s.todo(cleanedRows(base.db))
    expect(antes.deezer).toBe(4) // los tres temas por el nombre y un código
    expect(b.s.porBuscar(cleanedRows(base.db)).has(1)).toBe(true)
    await b.correr()
    expect(b.pedidos).toEqual([`https://api.deezer.com/2.0/track/isrc:${COD}`])
    expect(new OnlineCache(base.db).get('deezer', isrcKey(COD))).toMatchObject({ status: 'ok', data: { title: 'Tema 1-1', length: 200 } })
    // las tres cuentas dicen lo mismo: no queda nada
    expect(b.s.todo(cleanedRows(base.db)).deezer).toBe(0)
    expect(b.s.porBuscar(cleanedRows(base.db)).size).toBe(0)
    // y no se pregunta de nuevo
    const otra = buscador(() => tema('Tema 1-1', 'Artista 1'))
    await otra.correr()
    expect(otra.pedidos).toHaveLength(0)
  })

  it('el tema del código confirma el nombre: propone cómo lo escribe Deezer, con el mismo filtro de siempre', async () => {
    conCodigo(1)
    await buscador(() => tema('Tema 1-1', 'Ártista 1')).correr()
    const f = officialFindings(base.db, cleanedRows(base.db)).get(1) ?? []
    expect(f).toMatchObject([{ field: 'artist', to: 'Ártista 1', sources: ['deezer'] }])
    // los demás temas del artista lo heredan del confirmado, como siempre (official-findings.ts): no dicen que lo confirmó Deezer
    expect(officialFindings(base.db, cleanedRows(base.db)).get(2)).toMatchObject([{ field: 'artist', to: 'Ártista 1', conf: 'media', sources: ['musicbrainz'] }])
  })

  it('un código equivocado (otra canción, otro artista u otra duración) no confirma ni cambia nada', async () => {
    conCodigo(1, 'ARF411800001'); conCodigo(2, 'ARF411800002'); conCodigo(3, 'ARF411800003')
    await buscador((c) => (c.endsWith('1') ? tema('Zamba del adiós', 'Ártista 1') : c.endsWith('2') ? tema('Tema 1-2', 'Otra Banda') : tema('Tema 1-3', 'Ártista 1', 320))).correr()
    expect(officialFindings(base.db, cleanedRows(base.db)).size).toBe(0)
  })

  it('con Deezer apagado no se le pregunta nada', async () => {
    conCodigo(1)
    const b = buscador(() => tema('Tema 1-1', 'Ártista 1'), false)
    expect(b.s.todo(cleanedRows(base.db)).deezer).toBe(0)
    await b.correr()
    expect(b.pedidos).toHaveLength(0)
    expect(officialFindings(base.db, cleanedRows(base.db)).size).toBe(0)
  })

  it('dos temas con el mismo código: se pregunta una vez', async () => {
    conCodigo(1); conCodigo(2)
    const b = buscador(() => tema('Tema 1-1', 'Ártista 1'))
    await b.correr()
    expect(b.pedidos).toHaveLength(1)
    // solo confirma al que es ese tema: al otro, «Tema 1-2», ese código no le dice nada (hereda del confirmado, como siempre)
    const f = officialFindings(base.db, cleanedRows(base.db))
    expect(f.get(1)).toMatchObject([{ sources: ['deezer'] }])
    expect(f.get(2)).toMatchObject([{ sources: ['musicbrainz'] }])
  })

  it('lo de Deezer vale 24 horas: después es como si no estuviera, y no se propone desde algo vencido', async () => {
    conCodigo(1)
    await buscador(() => tema('Tema 1-1', 'Ártista 1')).correr()
    base.db.prepare("UPDATE online_cache SET looked_at = '2020-01-01T00:00:00.000Z' WHERE source = 'deezer'").run()
    expect(officialFindings(base.db, cleanedRows(base.db)).size).toBe(0)
  })
})
