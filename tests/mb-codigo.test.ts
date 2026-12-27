// «Disco, año y pista»: primero por el código de grabación (ISRC) que trae el archivo, antes que por el sonido (D227, 22/12;
// core/mb-codigo.ts). Con respuestas inventadas de MusicBrainz y de Deezer, con la forma de las de verdad (comprobada el 26/12 con
// códigos públicos: el buscador de MusicBrainz devuelve `isrcs`, `disambiguation` y los discos; Deezer contesta los errores con un
// 200). Sin reloj ni red, y sin música de nadie.
import { describe, expect, it } from 'vitest'
import { MusicBrainz, type MbResult } from '@paila/core/musicbrainz'
import { CODIGOS_POR_PEDIDO, conElCodigo, delCodigo, grabacionesPorCodigo, porParecida } from '@paila/core/mb-codigo'
import { OnlineCache, type HttpRes } from '@paila/core/online/http'
import { Deezer } from '@paila/core/online/sources'
import { isrcKey } from '@paila/core/listdeezer'
import { deMusicBrainz } from '@paila/core/revision-internet'
import { leerNota } from '@paila/core/changes-nota'
import { VENCE_DEEZER_MS } from '@paila/core/online/vence'
import { baseConDiscos, res } from './motor-base'

const base = baseConDiscos(2) // 6 temas de 200 s, con disco y sin año ni pista: «Artista d» - «Tema d-t», en «Disco d»
const COD = (n: number) => `ARF4118${String(n).padStart(5, '0')}`
const conCodigo = (id: number, isrc: string, size = 1000) => base.db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (?, ?, 1, ?)').run(id, size, isrc)
const disco = (n: number, titulo = `Disco ${n}`, extra: object = {}) => ({ id: `rel-${titulo}`, title: titulo, date: '1999-03-01', status: 'Official', 'release-group': { id: `g-${titulo}`, 'primary-type': 'Album' }, media: [{ position: 1, 'track-offset': n - 1, track: [{ number: String(n), title: 't' }] }], ...extra })
const grabacion = (id: string, title: string, artist: string, isrcs: string[], extra: object = {}) => ({ id, title, score: 97, length: 200_000, 'first-release-date': '1999-03-01', isrcs, 'artist-credit': [{ name: artist, artist: { name: artist } }], releases: [disco(1)], tags: [{ name: 'rock', count: 2 }], ...extra })
const temaDeezer = (title: string, artist: string, duration = 200) => ({ id: 77, title, duration, artist: { name: artist }, album: { title: 'Una recopilación' }, release_date: '2025-09-12' })

interface Internet { porCodigo?: (codigos: string[]) => HttpRes | object[]; porNombre?: (titulo: string, artista: string) => object[]; deezer?: (codigo: string) => HttpRes | object | null }
/** Un internet de mentira: anota cada pedido y contesta lo que diga el test. Por defecto, nadie conoce nada. */
function internet(i: Internet = {}) {
  const urls: string[] = []
  const fetchFn = async (url: string) => {
    const u = decodeURIComponent(url); urls.push(u)
    if (u.includes('api.deezer.com')) {
      const r = i.deezer?.(u.split('isrc:')[1]) ?? null
      return r && 'status' in r ? r as HttpRes : res(200, r ?? { error: { type: 'DataException', message: 'no data', code: 800 } })
    }
    const cods = u.match(/isrc:\(([^)]*)\)/)?.[1].split(' OR ')
    if (cods) { const r = i.porCodigo?.(cods) ?? []; return Array.isArray(r) ? res(200, { count: r.length, recordings: r }) : r }
    const m = u.match(/recording:"([^"]*)" AND artist:"([^"]*)"/)
    return res(200, { recordings: m ? i.porNombre?.(m[1], m[2]) ?? [] : [] })
  }
  const mb = new MusicBrainz(base.db, 't', fetchFn as never, 0)
  mb.deezerDe = () => new Deezer(fetchFn as never, 0)
  const sonido: number[] = []
  mb.sonidoDe = async (id) => { sonido.push(id); return [] }
  const de = (que: string) => urls.filter((u) => u.includes(que))
  return { mb, urls, sonido, porCodigo: () => de('isrc:('), porNombre: () => de('recording:"'), aDeezer: () => de('api.deezer.com') }
}
const buscar = (mb: MusicBrainz, cancelado: () => boolean = () => false) => mb.run(() => {}, cancelado)
const guardado = (id: number) => JSON.parse((base.db.prepare('SELECT result FROM mb_lookup WHERE file_id = ?').get(id) as { result: string }).result) as Partial<MbResult> & { cod?: string; sinCodigo?: boolean }
const tema = (id: number) => base.db.prepare('SELECT id, artist, title FROM files WHERE id = ?').get(id) as { id: number; artist: string; title: string }

describe('Disco, año y pista: primero por el código de grabación', () => {
  it('código bueno: confirma lo que encuentra el nombre, se manda solo el código y la nota dice cuál grabación es', async () => {
    conCodigo(1, COD(1))
    const n = internet({ porCodigo: (c) => c.includes(COD(1)) ? [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1), 'GBXXX0000001'])] : [], porNombre: (t, a) => (t === 'Tema 1-1' ? [grabacion('rec-1', t, a, [], { score: 100 })] : []) })
    const r = await buscar(n.mb)
    expect(r).toMatchObject({ looked: 6, found: 1, errors: 0 })
    expect(n.porCodigo()).toHaveLength(1)
    expect(n.porCodigo()[0]).not.toMatch(/Tema|Artista|Disco|mp3/) // ni el nombre del archivo ni el del tema
    expect(n.sonido).toEqual([1, 2, 3, 4, 5, 6]) // el código no reemplaza al sonido ni al nombre: se suma
    expect(n.porNombre().map((u) => u.match(/recording:"([^"]*)"/)![1])).toContain('Tema 1-1')
    expect(n.aDeezer().join()).not.toContain(COD(1)) // MusicBrainz tiene el código: a Deezer no se le pregunta por él
    expect(n.mb.cached(1)).toMatchObject({ status: 'ok', result: { codigo: true, mbid: 'rec-1', year: '1999', confidence: 'alta', grabacion: { artist: 'Artista 1', title: 'Tema 1-1' } } })
    expect(guardado(1).soloCodigo).toBeUndefined()
    expect(guardado(1).cod).toBe(COD(1))
    // todo va a Cambios pendientes con su motivo, en palabras
    const p = n.mb.proposals().find((x) => x.fileId === 1)!
    expect(p.codigo).toBe(true)
    const { seguros } = deMusicBrainz([p])
    expect(seguros.map((s) => s.field).sort()).toEqual(['genre', 'track', 'year'])
    expect(seguros.every((s) => s.nota?.tipo === 'codigo')).toBe(true)
    const nota = leerNota(JSON.stringify(seguros[0].nota))!
    expect(nota.texto).toBe('Por el nombre; el código de grabación lo confirma') // dice lo que pasó: el disco lo eligió el nombre
    expect(nota.tip).toContain('Grabación del código: Artista 1 - Tema 1-1.') // se ve cuál encontró
  })

  it('código equivocado: lo que dice el código es otra canción, no se usa y el tema sigue por el sonido y por el nombre', async () => {
    conCodigo(1, COD(1)); conCodigo(2, COD(2)); conCodigo(3, COD(3))
    const n = internet({
      // el 1: otro título; el 2: el mismo título, de otro artista; el 3: mismo título y artista, pero dura un minuto más (otra versión)
      porCodigo: () => [grabacion('x1', 'Otra canción', 'Artista 1', [COD(1)]), grabacion('x2', 'Tema 1-2', 'Otro Artista', [COD(2)]), grabacion('x3', 'Tema 1-3', 'Artista 1', [COD(3)], { length: 260_000 })],
      deezer: (c) => (c === COD(1) ? temaDeezer('Otra canción', 'Artista 1') : null),
      porNombre: (t, a) => (t === 'Tema 1-1' ? [grabacion('n1', t, a, [], { score: 100 })] : []),
    })
    await buscar(n.mb)
    expect(n.sonido).toEqual([1, 2, 3, 4, 5, 6]) // código distinto no descarta: se sigue buscando como antes
    expect(n.mb.cached(1)).toMatchObject({ status: 'ok', result: { mbid: 'n1' } })
    expect(guardado(1).codigo).toBeUndefined() // salió del nombre, no del código
    expect(n.mb.cached(2)?.status).toBe('sin_resultado')
    expect(n.mb.cached(3)?.status).toBe('sin_resultado')
    // y no se vuelve a preguntar por ese código: ya se preguntó
    expect([guardado(1).cod, guardado(2).cod, guardado(3).cod]).toEqual([COD(1), COD(2), COD(3)])
    const otra = internet()
    expect(await buscar(otra.mb)).toMatchObject({ looked: 0 })
    expect(otra.urls).toHaveLength(0)
  })

  it('código repetido: dos temas distintos con el mismo código, solo el que coincide lo usa; dos grabaciones iguales se juntan', async () => {
    conCodigo(1, COD(1)); conCodigo(2, COD(1))
    base.db.prepare("UPDATE files SET title = 'Zamba del adiós' WHERE id = 2").run()
    const n = internet({ porCodigo: () => [grabacion('a', 'Tema 1-1', 'Artista 1', [COD(1)]), grabacion('b', 'Tema 1-1', 'Artista 1', [COD(1)], { 'first-release-date': '1975-11-21', releases: [disco(1, 'Disco 1', { date: '1975-11-21' })] })] })
    await buscar(n.mb)
    expect(n.porCodigo()).toHaveLength(1) // el código va una sola vez
    expect(n.mb.cached(1)).toMatchObject({ status: 'ok', result: { codigo: true, anioOriginal: '1975' } })
    expect(guardado(1).variasPorCodigo).toBeUndefined() // se llaman igual y MusicBrainz no las distingue: es la misma
    expect(n.mb.cached(2)?.status).toBe('sin_resultado') // «Zamba del adiós» no es esa grabación
  })

  it('dos mezclas con el mismo código (mono y estéreo): se propone, pero nada va tildado', async () => {
    conCodigo(1, COD(1))
    const n = internet({ porCodigo: () => [grabacion('mono', 'Tema 1-1', 'Artista 1', [COD(1)], { disambiguation: 'original mono studio mix' }), grabacion('estereo', 'Tema 1-1', 'Artista 1', [COD(1)], { disambiguation: 'stereo' })] })
    await buscar(n.mb)
    expect(guardado(1)).toMatchObject({ codigo: true, variasPorCodigo: true })
    const p = n.mb.proposals().find((x) => x.fileId === 1)!
    expect(p.fills.length).toBeGreaterThan(0)
    expect(p.fills.every((f) => f.dudoso)).toBe(true)
    const r = deMusicBrainz([p])
    expect(r.seguros).toHaveLength(0)
    expect(r.dudosos.length).toBe(p.fills.length)
  })

  it('vivo y estudio: la que se llama igual va aparte de la que se llama parecido, que es el último recurso y nunca va tildada', () => {
    const t = { title: 'Tema 1-1', artist: 'Artista 1', duration: 200 }
    const vivo = grabacion('v', 'Tema 1-1 (Live)', 'Artista 1', [COD(1)]), estudio = grabacion('e', 'Tema 1-1', 'Artista 1', [COD(1)])
    const paso = (recs: object[], tema = t) => ({ codigo: COD(1), ...delCodigo(tema, recs as never) })
    expect(paso([vivo, estudio]).iguales.map((r) => r.id)).toEqual(['e'])
    expect(paso([estudio], { ...t, artist: null as never })).toMatchObject({ iguales: [], parecidas: [] }) // sin artista no se puede comprobar
    // una parecida no cambia lo que encontró el sonido o el nombre, pero no lo confirma: sin tildar y dicho; sola, se ofrece sin tildar
    expect(conElCodigo([estudio as never], paso([vivo]), 'nombre')).toMatchObject({ mbid: 'e', dudosoPorCodigo: true, desacuerdo: { codigo: { v: { clase: 'vivo' } }, otro: { v: { clase: 'estudio' } } } })
    if (paso([vivo]).parecidas.length) expect(porParecida(paso([vivo]))).toMatchObject({ mbid: 'v', codigo: 'parecida', dudosoPorCodigo: true, confidence: 'media', grabacion: { title: 'Tema 1-1 (Live)' } })
    expect(porParecida(paso([]))).toBeNull()
  })

  it('tema con disco puesto: no se le propone otro disco, y el número sale solo del disco que ya dice su tag', async () => {
    conCodigo(1, COD(1))
    // la grabación está en «Otro disco» (pista 7) y en «Disco 1» (pista 3): el tema ya dice «Disco 1»
    const n = internet({ porCodigo: () => [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1)], { releases: [disco(7, 'Otro disco', { date: '1990-01-01' }), disco(3, 'Disco 1')] })] })
    await buscar(n.mb)
    const p = n.mb.proposals().find((x) => x.fileId === 1)!
    expect(p.fills.find((f) => f.field === 'album')).toBeUndefined()
    expect(p.fills.find((f) => f.field === 'track')).toMatchObject({ value: '3', desdeTag: true })
  })

  it('MusicBrainz no conoce el código y Deezer sí: con el nombre oficial de Deezer se encuentra en MusicBrainz; de Deezer no se propone nada', async () => {
    base.db.prepare("UPDATE files SET artist = 'Artista 1 y los Otros' WHERE id = 1").run()
    conCodigo(1, COD(1))
    const n = internet({
      deezer: (c) => (c === COD(1) ? temaDeezer('Tema 1-1 (Remastered 2011)', 'Artista 1') : null),
      porNombre: (t, a) => (t === 'Tema 1-1' && a === 'Artista 1' ? [grabacion('n1', t, a, [], { score: 100 })] : []),
    })
    await buscar(n.mb)
    expect(n.aDeezer()).toEqual([`https://api.deezer.com/2.0/track/isrc:${COD(1)}`]) // solo el código
    expect(n.mb.cached(1, tema(1))).toMatchObject({ status: 'ok', result: { codigo: 'deezer', mbid: 'n1', album: 'Disco 1', grabacion: { artist: 'Artista 1', title: 'Tema 1-1' } } })
    const nota = leerNota(JSON.stringify(deMusicBrainz(n.mb.proposals().filter((x) => x.fileId === 1)).dudosos[0]?.nota ?? deMusicBrainz(n.mb.proposals().filter((x) => x.fileId === 1)).seguros[0]?.nota))!
    expect(nota.texto).toBe('Por el código de grabación del archivo, con Deezer') // se nombra a Deezer, y no dice que MusicBrainz tenga el código
    expect(nota.tip).toMatch(/MusicBrainz no tiene el código/)
    expect(n.mb.proposals().find((x) => x.fileId === 1)?.confidence).toBe('media') // nada va tildado: no dice «alta»
    expect(JSON.stringify(guardado(1))).not.toMatch(/recopilaci|2025/) // el disco y la fecha de Deezer no se guardan
    // lo de Deezer queda 24 h y después es como si no estuviera
    const cache = (ahora: number) => new OnlineCache(base.db, () => ahora).get('deezer', isrcKey(COD(1)))
    expect(cache(Date.now())?.status).toBe('ok')
    expect(cache(Date.now() + VENCE_DEEZER_MS + 1000)).toBeNull()
  })

  it('desconocido en los dos: sigue por el sonido y por el nombre, queda anotado el código y no se pregunta de nuevo', async () => {
    conCodigo(1, COD(1))
    const n = internet()
    await buscar(n.mb)
    expect(n.porCodigo()).toHaveLength(1); expect(n.aDeezer()).toHaveLength(1)
    expect(n.sonido).toContain(1)
    expect(n.mb.cached(1, tema(1))?.status).toBe('sin_resultado')
    expect(guardado(1)).toMatchObject({ cod: COD(1) })
    const otra = internet()
    await buscar(otra.mb)
    expect(otra.urls).toHaveLength(0)
  })

  it('con Deezer apagado no se le pregunta nada', async () => {
    conCodigo(1, COD(1))
    const n = internet()
    n.mb.deezerDe = () => null
    await buscar(n.mb)
    expect(n.porCodigo()).toHaveLength(1)
    expect(n.aDeezer()).toHaveLength(0)
    expect(guardado(1)).toMatchObject({ cod: COD(1) })
  })

  it('el archivo cambió desde que se leyó su código: ese código no se usa', async () => {
    conCodigo(1, COD(1), 999) // otro tamaño: el archivo de hoy no es el que se leyó
    const n = internet({ porCodigo: () => [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1)])] })
    await buscar(n.mb)
    expect(n.porCodigo()).toHaveLength(0)
    expect(guardado(1).cod).toBeUndefined()
  })
})

describe('Por el código: cuando el servicio no contesta, no se da por buscado', () => {
  it('MusicBrainz caído para los códigos: el tema sigue por el nombre, queda a medias y la próxima búsqueda prueba el código de nuevo', async () => {
    conCodigo(1, COD(1))
    const caido = internet({ porCodigo: () => res(500, {}), porNombre: (t, a) => (t === 'Tema 1-1' ? [grabacion('n1', t, a, [], { score: 100 })] : []) })
    await buscar(caido.mb)
    expect(caido.mb.cached(1)).toMatchObject({ status: 'ok', result: { mbid: 'n1' } })
    expect(guardado(1)).toMatchObject({ sinCodigo: true })
    expect(guardado(1).cod).toBeUndefined()
    expect(caido.aDeezer()).toHaveLength(0) // sin saber qué dijo MusicBrainz no se sigue con Deezer
    // sigue caído: no cambia nada, y no se repite la búsqueda por el nombre
    const igual = internet({ porCodigo: () => res(500, {}) })
    expect(await buscar(igual.mb)).toMatchObject({ looked: 1, found: 0, errors: 0 })
    expect(igual.porNombre()).toHaveLength(0)
    expect(igual.mb.cached(1)).toMatchObject({ status: 'ok', result: { mbid: 'n1' } })
    // vuelve: ahora sí, por el código
    const vuelve = internet({ porCodigo: () => [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1)])] })
    expect(await buscar(vuelve.mb)).toMatchObject({ looked: 1, found: 1 })
    expect(vuelve.mb.cached(1)).toMatchObject({ status: 'ok', result: { codigo: true, mbid: 'rec-1' } })
    expect(await buscar(internet().mb)).toMatchObject({ looked: 0 })
  })

  it('límite de pedidos: MusicBrainz pide ir más despacio y no afloja (503), y Deezer se queda sin cupo; nada queda como «no lo conoce»', async () => {
    conCodigo(1, COD(1))
    const mb503 = internet({ porCodigo: () => res(503, {}) })
    await buscar(mb503.mb)
    expect(mb503.porCodigo().length).toBeGreaterThan(1) // esperó y reintentó antes de darse por vencido
    expect(guardado(1)).toMatchObject({ sinCodigo: true })
    // Deezer contesta el cupo agotado con un 200 y un error adentro
    const sinCupo = internet({ deezer: () => ({ error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } }) })
    await buscar(sinCupo.mb)
    expect(sinCupo.aDeezer()).toHaveLength(1)
    expect(new OnlineCache(base.db).get('deezer', isrcKey(COD(1)))).toBeNull() // no se guardó como «Deezer no lo tiene»
    expect(guardado(1)).toMatchObject({ sinCodigo: true })
    // con cupo de nuevo, se pregunta y queda anotado
    const bien = internet()
    await buscar(bien.mb)
    expect(bien.aDeezer()).toHaveLength(1)
    expect(guardado(1)).toMatchObject({ cod: COD(1) })
    expect(guardado(1).sinCodigo).toBeUndefined()
  })

  it('sin internet: no se anota nada de ningún tema y la próxima búsqueda los pregunta a todos', async () => {
    conCodigo(1, COD(1))
    const mb = new MusicBrainz(base.db, 't', (async () => { throw new TypeError('fetch failed') }) as never, 0)
    await expect(buscar(mb)).rejects.toThrow(/internet/i)
    expect((base.db.prepare('SELECT COUNT(*) AS n FROM mb_lookup').get() as { n: number }).n).toBe(0)
    const n = internet({ porCodigo: () => [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1)])] })
    expect(await buscar(n.mb)).toMatchObject({ looked: 6, found: 1 })
  })

  it('corte y retomada: Cancelar en el medio no da por buscado lo que faltaba, y al retomar se completa', async () => {
    for (const id of [1, 2, 3, 4, 5, 6]) conCodigo(id, COD(id))
    let cancelado = false
    const todas = (c: string[]) => c.map((x) => { const id = Number(x.slice(-5)); return grabacion(`rec-${id}`, tema(id).title, tema(id).artist, [x]) })
    const n = internet({ porCodigo: (c) => { cancelado = true; return todas(c) } }) // se aprieta Cancelar mientras contesta MusicBrainz
    const r = await buscar(n.mb, () => cancelado)
    expect(r.looked).toBe(0)
    expect((base.db.prepare('SELECT COUNT(*) AS n FROM mb_lookup').get() as { n: number }).n).toBe(0)
    const sigue = internet({ porCodigo: todas })
    expect(await buscar(sigue.mb)).toMatchObject({ looked: 6, found: 6 })
  })

  it('el código se leyó después (el disco estaba desenchufado): un «sin resultado» viejo vuelve a estar pendiente y se busca por el código', async () => {
    const antes = internet()
    await buscar(antes.mb) // nadie tiene código todavía
    expect(antes.mb.cached(1, tema(1))?.status).toBe('sin_resultado')
    conCodigo(1, COD(1))
    const n = internet({ porCodigo: () => [grabacion('rec-1', 'Tema 1-1', 'Artista 1', [COD(1)])] })
    expect(n.mb.cached(1, tema(1))).toBeNull() // para la pantalla, falta buscarlo
    expect(n.mb.cached(2, tema(2))?.status).toBe('sin_resultado') // los que no tienen código quedan como estaban
    expect(await buscar(n.mb)).toMatchObject({ looked: 1, found: 1 })
    expect(n.mb.cached(1, tema(1))).toMatchObject({ status: 'ok', result: { codigo: true } })
  })

  it('un «sin resultado» viejo con un código que nadie conoce: se pregunta el código y no se repite la búsqueda por el nombre', async () => {
    await buscar(internet().mb)
    conCodigo(1, COD(1))
    const n = internet()
    expect(await buscar(n.mb)).toMatchObject({ looked: 1, found: 0 })
    expect(n.porCodigo()).toHaveLength(1); expect(n.aDeezer()).toHaveLength(1)
    expect(n.porNombre()).toHaveLength(0) // ya se había buscado con este nombre
    expect(guardado(1)).toMatchObject({ cod: COD(1) })
    expect(n.mb.cached(1, tema(1))?.status).toBe('sin_resultado')
  })
})

describe('Por el código: los pedidos', () => {
  it('los códigos van de a varios por pedido; un código basura con más de 100 grabaciones no deja sin respuesta a los otros de su pedido', async () => {
    const pedidos: string[][] = []
    const basura = Array.from({ length: 100 }, (_, i) => grabacion(`b${i}`, 'x', 'y', [COD(1).toLowerCase()]))
    const get = async (url: string) => {
      const cods = decodeURIComponent(url).match(/isrc:\(([^)]*)\)/)![1].split(' OR '); pedidos.push(cods)
      // el código 1 está en 150 grabaciones: cualquier pedido que lo lleve viene cortado y solo trae las suyas
      if (cods.includes(COD(1))) return res(200, { count: 150 + (cods.includes(COD(2)) ? 1 : 0), recordings: basura })
      return res(200, cods.includes(COD(2)) ? { count: 1, recordings: [grabacion('buena', 'Tema', 'Artista', [COD(2)])] } : { count: 0, recordings: [] })
    }
    const codigos = Array.from({ length: CODIGOS_POR_PEDIDO + 2 }, (_, i) => COD(i + 1))
    const r = await grabacionesPorCodigo(get, [...codigos, COD(1)])
    expect(r.get(COD(1))).toHaveLength(100) // aunque MusicBrainz lo escriba en minúsculas; cortado y solo: se usa lo que vino
    expect(r.get(COD(2))?.map((x) => x.id)).toEqual(['buena']) // el vecino del basura tiene su respuesta
    expect(codigos.every((c) => r.has(c))).toBe(true) // nadie queda pendiente para siempre
    expect(r.get(COD(CODIGOS_POR_PEDIDO + 1))).toEqual([])
    expect(pedidos.filter((p) => p.length === 1 && p[0] === COD(1))).toHaveLength(1)
    expect(pedidos.length).toBeLessThanOrEqual(12) // de a mitades: 1 + 2 por cada vez que se parte, más la tanda que sigue
  })

  it('Deezer por código: «no data» es que no lo tiene; cualquier otro error es que no se pudo preguntar', async () => {
    const dz = (cuerpo: object) => new Deezer((async () => res(200, cuerpo)) as never, 0)
    expect(await dz({ error: { type: 'DataException', message: 'no data', code: 800 } }).byIsrc(COD(1))).toBeNull()
    expect(await dz(temaDeezer('Tema', 'Artista'))?.byIsrc(COD(1))).toMatchObject({ title: 'Tema', length: 200 })
    await expect(dz({ error: { type: 'Exception', message: 'Quota limit exceeded', code: 4 } }).byIsrc(COD(1))).rejects.toThrow(/Deezer/)
  })
})
