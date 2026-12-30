// Elegir temas (el elegidor de Temas, una playlist, un disco, Grilla y Pendrive y celular): qué queda elegido al tildar, con Mayús, con la casilla
// de arriba y al buscar u ordenar; cuánto suman; y que con 100.000 temas no se note.
import { describe, expect, it } from 'vitest'
import { openDb } from '@paila/core/db'
import { sumaTemas } from '@paila/core/suma-temas'
import type { Track } from '@paila/shared/types'
import { queryTracks } from '@paila/shared/tableview'
import { buscarNombre } from '../apps/paila/ui/src/elegidorBuscar'
import { NADA_ELEGIDO, aLaVista, enOrden, sacar, sumar, tocar, tocarTodos } from '../apps/paila/ui/src/elegidos'

const orden = [5, 3, 9, 1, 7]
const lista = (e: typeof NADA_ELEGIDO, o = orden) => enOrden(e, o)

describe('elegir temas', () => {
  it('tocar uno lo elige y tocarlo otra vez lo suelta; van en el orden en que se ven, no en el que se tocaron', () => {
    let e = tocar(tocar(NADA_ELEGIDO, 7, orden), 3, orden)
    expect(lista(e)).toEqual([3, 7])
    e = tocar(e, 7, orden)
    expect(lista(e)).toEqual([3])
  })
  it('Mayús suma el tramo desde el último tocado, para arriba o para abajo, sin perder lo que ya estaba', () => {
    const e = tocar(tocar(NADA_ELEGIDO, 5, orden), 1, orden)
    expect(lista(tocar(e, 9, orden, true))).toEqual([5, 9, 1])
    expect(lista(tocar(tocar(NADA_ELEGIDO, 3, orden), 7, orden, true))).toEqual([3, 9, 1, 7])
  })
  it('Mayús sin un último tocado a la vista elige ese solo', () => {
    expect(lista(tocar(NADA_ELEGIDO, 9, orden, true))).toEqual([9])
    expect(lista(tocar(tocar(NADA_ELEGIDO, 42, orden), 9, orden, true))).toEqual([9, 42])
  })
  it('buscar o cambiar el orden no pierde lo elegido, y se sabe cuántos no se ven', () => {
    const e = sumar(NADA_ELEGIDO, [5, 1, 7]), busqueda = [1, 2]
    expect(aLaVista(e, busqueda)).toBe(1)
    expect(lista(e, busqueda)).toEqual([1, 5, 7])
    expect(lista(e, [7, 1, 5])).toEqual([7, 1, 5])
  })
  it('la casilla de arriba suma los que se ven y, si ya están todos, suelta solo esos', () => {
    const antes = sumar(NADA_ELEGIDO, [42]), todos = tocarTodos(antes, orden)
    expect(todos.ids.size).toBe(6)
    expect([...tocarTodos(todos, orden).ids]).toEqual([42])
    expect(tocarTodos(NADA_ELEGIDO, []).ids.size).toBe(0)
  })
  it('sacar lo que ya no está en PAILA; si no había nada para sacar, no cambia nada', () => {
    const e = sumar(NADA_ELEGIDO, [5, 1])
    expect([...sacar(e, [5]).ids]).toEqual([1])
    expect(sacar(e, [99])).toBe(e)
  })
  it('con 100.000 temas, elegir todos, sacar uno y ordenar no se nota', () => {
    const muchos = Array.from({ length: 100_000 }, (_, i) => i + 1), t0 = performance.now()
    let e = tocarTodos(NADA_ELEGIDO, muchos)
    e = tocar(e, 50_000, muchos)
    expect(lista(e, muchos)).toHaveLength(99_999)
    expect(aLaVista(e, muchos)).toBe(99_999)
    expect(performance.now() - t0).toBeLessThan(1500) // tarda ~40 ms; el margen es por la PC cargada
  })
})

describe('cuánto suman los elegidos', () => {
  it('duración y peso de los que están en PAILA; los borrados se avisan para soltarlos', () => {
    const db = openDb(':memory:')
    db.exec("INSERT INTO volumes (serial, label, last_mount) VALUES ('A', 'SSD', 'D:'); INSERT INTO roots (volume_id, rel_path, added_at) VALUES (1, 'M', 'x')")
    const f = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, trashed_at, missing_at) VALUES (?, 1, ?, ?, 1, 'musica', 'mp3', ?, ?, ?)")
    f.run(1, 'a.mp3', 1000, 60, null, null); f.run(2, 'b.mp3', 500, null, null, null); f.run(3, 'c.mp3', 700, 30, '2026-01-02', null); f.run(4, 'd.mp3', 10, 5, null, '2026-01-02')
    expect(sumaTemas(db, [1, 2, 3, 4, 77])).toEqual({ temas: 3, segundos: 65, bytes: 1510, noEstan: [3, 77] })
    expect(sumaTemas(db, [])).toEqual({ temas: 0, segundos: 0, bytes: 0, noEstan: [] })
    db.close()
  })
})

describe('de dónde salen los temas para elegir', () => {
  it('una playlist o un disco se encuentran escribiendo, sin tildes, y se dice cuántos no se muestran', () => {
    const discos = [{ id: 1, nombre: 'El álbum', sub: 'Juana Molina', n: 9 }, { id: 2, nombre: 'Molina', sub: null, n: 3 }, { id: 3, nombre: 'Otro', sub: 'Ana', n: 1 }]
    expect(buscarNombre(discos, 'molina').ver.map((d) => d.id)).toEqual([2, 1]) // primero el que empieza así
    expect(buscarNombre(discos, 'album juana').ver.map((d) => d.id)).toEqual([1])
    expect(buscarNombre(discos, '', 2)).toEqual({ ver: discos.slice(0, 2), faltan: 1 })
    expect(buscarNombre(discos, 'nada')).toEqual({ ver: [], faltan: 0 })
  })
  it('varias colecciones a la vez: lo que analiza una pasada de grilla, sin los sets', () => {
    const t = (id: number, kind: string) => ({ id, kind, rel: `${id}.mp3`, title: `t${id}` }) as unknown as Track
    const q = { kind: 'musica' as const, problem: null, query: '', plIds: null, sort: { key: 'title' as const, dir: 1 as const } }
    const temas = [t(1, 'musica'), t(2, 'sets'), t(3, 'revisar'), t(4, 'produccion')]
    expect(queryTracks(temas, { ...q, clases: ['musica', 'revisar', 'proyectos'] }).map((x) => x.id)).toEqual([1, 3])
    expect(queryTracks(temas, q).map((x) => x.id)).toEqual([1])
  })
})
