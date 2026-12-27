// E206: «Te faltan» es una sola cuenta (core/lo-que-falta.ts). Sonido decía 647 (lo anotado) y, más abajo, los discos sumaban 436: 184 de los
// anotados ya no les faltaban a los discos y NAPIA los volvía a buscar, y 27 que ya habían llegado se seguían pidiendo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { Wanted } from '@paila/core/wanted'
import { discosQueFaltan, listasQueFaltan, type DiscoSegunInternet } from '@paila/core/faltan-grupos'
import { anotarLoQueFalta, loQueFalta, porAnotar, sinLoQueYaNoFalta } from '@paila/core/lo-que-falta'
import type { Ctx } from '../apps/paila/electron/context'
import type { ResumenSonido } from '@paila/shared/types'

// Sonido de verdad (electron/ipc/sonido.ts), sin Electron: los pedidos quedan acá y se llaman a mano
const ipc = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { ipc.pedidos.set(n, f) } }))
vi.mock('../apps/paila/electron/abrirnapia', () => ({ abrirNapia: () => {} }))
const { registerSonido } = await import('../apps/paila/electron/ipc/sonido')

describe('lo que te falta: el mismo número arriba, en los discos y en lo que se manda', () => {
  let dir: string, db: Db, wanted: Wanted, req: Requests
  const falta = (title: string) => ({ disc: 1, pos: 1, title, artist: '', length: null })
  const signos = (...t: string[]): DiscoSegunInternet => ({ artist: 'Soda Stereo', album: 'Signos', status: 'faltan', missing: t.map(falta) })
  const poner = (key: string, s: string) => db.prepare('UPDATE wanted SET status = ? WHERE id = ?').run(s, Number(key.slice(1)))
  const sonido = async (discos: DiscoSegunInternet[]) => {
    registerSonido({ lib: { db }, wanted, userData: dir, send: () => {} } as unknown as Ctx, {
      flow: {} as never, carpeta: () => null, bandeja: () => ({ queue: 0, folder: null }) as never, lista: async () => null, resultados: () => [], pasan: () => 0, wanted: () => wanted.list(), discosFaltan: async () => discosQueFaltan(db, discos),
    })
    return (await ipc.pedidos.get('sonido:resumen')!()) as ResumenSonido
  }
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tefaltan-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    wanted = new Wanted(db)
    req = new Requests(db, new Playlists(db, () => null), wanted, () => null)
    for (const t of ['Prófugos', 'Persiana Americana', 'Sin Sobresaltos']) wanted.addMissing('Soda Stereo', t, null, 'Signos')
  })
  afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('Sonido no cuenta lo anotado que al disco ya no le falta, y suma lo de tus listas y lo suelto', async () => {
    req.create({ name: 'Fiesta', source: 'Texto', items: [{ position: 1, artist: 'Virus', title: 'Wadu Wadu', album: null, duration: 200, isrc: null, kind: 'none', why: '', decision: null, fileId: null }] })
    wanted.addMissing('Duki', 'Suelto', null, null)
    const discos = [signos('Prófugos')] // hoy al disco le falta uno solo; los otros dos anotados ya los tiene
    const r = await sonido(discos)
    const grupos = listasQueFaltan(req).concat(discosQueFaltan(db, discos)).reduce((s, g) => s + g.temas.length, 0)
    expect([r.faltan.n, r.faltan.van]).toEqual([3, 3])
    expect(r.faltan.n).toBe(grupos + 1) // más el suelto, que no es de una lista ni de un disco
    expect(r.faltan.ejemplos.map((e) => e.title).sort()).toEqual(['Prófugos', 'Suelto', 'Wadu Wadu'])
  })

  it('lo que ya llegó no se vuelve a pedir, aunque el disco lo siga listando', () => {
    poner(wanted.addMissing('Soda Stereo', 'Prófugos'), 'llego')
    poner(wanted.addMissing('Soda Stereo', 'Sin Sobresaltos'), 'reemplazado')
    const g = discosQueFaltan(db, [signos('Prófugos', 'Persiana Americana', 'Sin Sobresaltos')])
    expect(g.map((x) => x.temas.map((t) => t.title))).toEqual([['Persiana Americana']])
  })

  it('lo que va a NAPIA es lo que dice el número: se anota lo que el disco pide y no estaba, y lo que ya no falta no va', () => {
    const grupos = discosQueFaltan(db, [signos('Prófugos', 'En Camino')])
    expect(loQueFalta(wanted.list(), grupos).n).toBe(2)
    const x = wanted.export('napia-csv', undefined, { que: 'faltan', claves: anotarLoQueFalta(wanted, grupos) })
    expect(x.count).toBe(2)
    expect([x.text.includes('En Camino'), x.text.includes('fugos'), x.text.includes('Persiana')]).toEqual([true, true, false])
    expect(loQueFalta(wanted.list(), discosQueFaltan(db, [signos('Prófugos', 'En Camino')])).n).toBe(2) // y el número no se mueve por mandarlo
  })

  it('un tema que les falta a dos discos se cuenta y se pide para cada uno: el del vivo no es el de estudio', () => {
    wanted.addMissing('Soda Stereo', 'Final Caja Negra', null, 'Ruido Blanco')
    const vivo: DiscoSegunInternet = { artist: 'Soda Stereo', album: 'Ruido Blanco', status: 'faltan', missing: [falta('Prófugos'), falta('Final Caja Negra')] }
    expect(loQueFalta(wanted.list(), discosQueFaltan(db, [signos('Prófugos'), vivo])).n).toBe(3)
    const x = wanted.export('napia-csv', undefined, { que: 'faltan', claves: anotarLoQueFalta(wanted, discosQueFaltan(db, [signos('Prófugos'), vivo])) })
    expect(x.count).toBe(3)
    expect(x.text.split(/\r?\n/).filter((l) => l.includes('Prófugos')).map((l) => (l.includes('Ruido Blanco') ? 'vivo' : 'estudio')).sort()).toEqual(['estudio', 'vivo'])
  })

  it('«Anotados para conseguir»: sin los que el disco ya tiene', () => {
    const l = sinLoQueYaNoFalta(wanted.list(), discosQueFaltan(db, [signos('Prófugos')]))
    expect(l.map((i) => i.title)).toEqual(['Prófugos'])
  })

  it('Discos completos ofrece anotar solo lo que falta anotar', () => {
    const r = [{ ...signos('Prófugos', 'En Camino', 'Final Caja Negra'), key: 'a' }, { ...signos('En Camino'), key: 'b' }]
    expect(porAnotar(db, r)).toEqual({ a: 2, b: 0 }) // los dos son «Signos»: el mismo disco en dos carpetas
    wanted.addMissing('Soda Stereo', 'En Camino', null, 'Signos'); wanted.addMissing('Soda Stereo', 'Final Caja Negra', null, 'Signos')
    expect(porAnotar(db, r)).toEqual({ a: 0, b: 0 })
  })
})
