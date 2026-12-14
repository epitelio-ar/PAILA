// Los ajustes guardados (packages/core/datos/ajustes.ts): leer, guardar y borrar, y que un JSON roto no vuelva como
// "vacío": se avisa, queda aparte en `<clave>.roto` y el próximo guardado no lo pierde. Lo mismo para el archivo de NAPIA.
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDb } from '@paila/core/db'
import { fallasCalladas, fallasHacia } from '@paila/core/fallas'
import {
  ajusteJsonO, ajustesQueEmpiezan, archivoRoto, borrarAjuste, borrarAjustesQueEmpiezan, claveRoto, guardarAjuste, guardarAjusteJson,
  guardarAjustes, guardarArchivoJson, hayAjuste, leerAjuste, leerAjusteJson, leerArchivoJson, todosLosAjustes,
} from '@paila/core/datos/ajustes'
import { Views } from '@paila/core/views'
import { keptKeys, setKept } from '@paila/core/tidy'

let notas: string[] = []
const escuchar = () => { notas = []; fallasHacia((donde) => notas.push(donde)) }
afterEach(() => fallasCalladas())

describe('un ajuste: leer, guardar y borrar', () => {
  it('lo que no está da null; guardar reemplaza; borrar lo saca (y borrar lo que no está no falla)', () => {
    const db = openDb(':memory:')
    expect(leerAjuste(db, 'prueba.uno')).toBeNull()
    expect(hayAjuste(db, 'prueba.uno')).toBe(false)
    guardarAjuste(db, 'prueba.uno', 'a')
    guardarAjuste(db, 'prueba.uno', 'b')
    expect(leerAjuste(db, 'prueba.uno')).toBe('b')
    guardarAjuste(db, 'prueba.vacio', '')
    expect(leerAjuste(db, 'prueba.vacio')).toBe('') // vacío no es lo mismo que "no está"
    expect(hayAjuste(db, 'prueba.vacio')).toBe(true)
    borrarAjuste(db, 'prueba.uno')
    borrarAjuste(db, 'prueba.uno')
    expect(leerAjuste(db, 'prueba.uno')).toBeNull()
    db.close()
  })

  it('varios por el comienzo de la clave: el % y el _ de la clave valen como letras', () => {
    const db = openDb(':memory:')
    const antes = todosLosAjustes(db).length
    guardarAjustes(db, [{ key: 'claves.acoustid', value: '1' }, { key: 'claves.prueba.audd', value: '2' }, { key: 'clavesXotra', value: '3' }, { key: 'a_b.x', value: '4' }, { key: 'aXb.x', value: '5' }])
    expect(ajustesQueEmpiezan(db, 'claves.')).toEqual([{ key: 'claves.acoustid', value: '1' }, { key: 'claves.prueba.audd', value: '2' }])
    expect(ajustesQueEmpiezan(db, 'a_b.').map((r) => r.key)).toEqual(['a_b.x'])
    expect(todosLosAjustes(db)).toHaveLength(antes + 5)
    borrarAjustesQueEmpiezan(db, 'claves.')
    expect(ajustesQueEmpiezan(db, 'claves')).toEqual([{ key: 'clavesXotra', value: '3' }])
    db.close()
  })
})

describe('un ajuste en JSON', () => {
  it('falta, está bien o vino roto: tres respuestas distintas', () => {
    escuchar()
    const db = openDb(':memory:')
    expect(leerAjusteJson(db, 'prueba.lista', 'leer la prueba')).toEqual({ estado: 'falta' })
    guardarAjusteJson(db, 'prueba.lista', [1, 2])
    expect(leerAjusteJson(db, 'prueba.lista', 'leer la prueba')).toEqual({ estado: 'ok', valor: [1, 2] })
    expect(notas).toEqual([])
    guardarAjuste(db, 'prueba.lista', '[1, 2')
    expect(leerAjusteJson(db, 'prueba.lista', 'leer la prueba')).toEqual({ estado: 'roto', crudo: '[1, 2' })
    expect(notas).toEqual(['leer la prueba'])
    expect(leerAjuste(db, claveRoto('prueba.lista'))).toBe('[1, 2')
    expect(leerAjuste(db, 'prueba.lista')).toBe('[1, 2') // leer no toca lo guardado
    db.close()
  })

  it('un JSON que se lee pero no tiene la forma esperada también es roto (una lista que vino como objeto)', () => {
    escuchar()
    const db = openDb(':memory:')
    guardarAjuste(db, 'prueba.lista', '{"a":1}')
    expect(leerAjusteJson(db, 'prueba.lista', 'leer la prueba', Array.isArray).estado).toBe('roto')
    expect(ajusteJsonO(db, 'prueba.lista', 'leer la prueba', ['de fábrica'], Array.isArray)).toEqual(['de fábrica'])
    expect(ajusteJsonO(db, 'prueba.lista', 'leer la prueba', null)).toEqual({ a: 1 })
    expect(leerAjuste(db, claveRoto('prueba.lista'))).toBe('{"a":1}')
    db.close()
  })

  it('guardar arriba de algo roto que nadie leyó: lo roto queda aparte antes de pisarlo, y un rescate anterior no se pisa', () => {
    const db = openDb(':memory:')
    guardarAjuste(db, 'prueba.lista', '["primera rotura",')
    guardarAjusteJson(db, 'prueba.lista', ['nuevo'])
    expect(leerAjuste(db, 'prueba.lista')).toBe('["nuevo"]')
    expect(leerAjuste(db, claveRoto('prueba.lista'))).toBe('["primera rotura",')
    guardarAjuste(db, 'prueba.lista', '{segunda')
    guardarAjusteJson(db, 'prueba.lista', [])
    expect(leerAjuste(db, claveRoto('prueba.lista'))).toBe('["primera rotura",')
    guardarAjusteJson(db, 'prueba.sano', { a: 1 })
    guardarAjusteJson(db, 'prueba.sano', { a: 2 })
    expect(hayAjuste(db, claveRoto('prueba.sano'))).toBe(false)
    db.close()
  })

  it('con la base de solo lectura, leer algo roto avisa igual y no falla', () => {
    escuchar()
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ajustes-'))
    const f = path.join(dir, 'paila.db')
    const db = openDb(f)
    guardarAjuste(db, 'prueba.lista', 'no es JSON')
    db.exec('PRAGMA query_only = ON')
    expect(leerAjusteJson(db, 'prueba.lista', 'leer la prueba').estado).toBe('roto')
    expect(notas).toEqual(['leer la prueba'])
    db.exec('PRAGMA query_only = OFF')
    expect(hayAjuste(db, claveRoto('prueba.lista'))).toBe(false)
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('los que antes pisaban con vacío', () => {
  it('las vistas guardadas: rotas, la lista sale vacía, pero guardar una nueva no pierde las de antes', () => {
    escuchar()
    const db = openDb(':memory:')
    const rotas = '[{"id":"a","name":"Para el sáb'
    guardarAjuste(db, 'tabla.vistas', rotas)
    const views = new Views(db)
    expect(views.list()).toEqual([])
    expect(views.save({ name: 'Nueva', query: '', problem: null, columns: null } as Parameters<Views['save']>[0]).map((v) => v.name)).toEqual(['Nueva'])
    expect(leerAjuste(db, claveRoto('tabla.vistas'))).toBe(rotas)
    expect(notas[0]).toBe('leer las vistas guardadas')
    db.close()
  })

  it('lo que se dejó como está en «para mirar a mano»: roto, queda aparte al guardar de nuevo', () => {
    escuchar()
    const db = openDb(':memory:')
    guardarAjuste(db, 'tidy.dejar', '["clave1",')
    setKept(db, ['clave2']) // sin leer antes
    expect(leerAjuste(db, claveRoto('tidy.dejar'))).toBe('["clave1",')
    expect(keptKeys(db)).toEqual(new Set(['clave2']))
    db.close()
  })
})

describe('un ajuste que vive en un archivo (napia.json)', () => {
  it('no está, está bien o vino roto; el roto se copia aparte y guardar encima no lo pierde', () => {
    escuchar()
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ajustes-'))
    const f = path.join(dir, 'datos', 'napia.json')
    const esObjeto = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
    expect(leerArchivoJson(f, 'leer napia.json')).toEqual({ estado: 'falta' })
    expect(notas).toEqual([]) // que no exista es lo normal la primera vez
    guardarArchivoJson(f, { destino: 'D:/Bajadas' })
    expect(leerArchivoJson(f, 'leer napia.json', esObjeto)).toEqual({ estado: 'ok', valor: { destino: 'D:/Bajadas' } })
    expect(fs.existsSync(archivoRoto(f))).toBe(false)

    fs.writeFileSync(f, '{"destino":"D:/Baj') // se cortó la luz a mitad de guardar
    expect(leerArchivoJson(f, 'leer napia.json', esObjeto).estado).toBe('roto')
    expect(notas).toEqual(['leer napia.json'])
    expect(path.basename(archivoRoto(f))).toBe('napia.roto.json')
    expect(fs.readFileSync(archivoRoto(f), 'utf8')).toBe('{"destino":"D:/Baj')

    fs.rmSync(archivoRoto(f))
    guardarArchivoJson(f, { cuentaAuto: true }) // guardar sin haber leído: igual lo aparta
    expect(fs.readFileSync(archivoRoto(f), 'utf8')).toBe('{"destino":"D:/Baj')
    expect(leerArchivoJson(f, 'leer napia.json', esObjeto)).toEqual({ estado: 'ok', valor: { cuentaAuto: true } })

    fs.writeFileSync(f, 'null') // se lee, pero no es un objeto
    expect(leerArchivoJson(f, 'leer napia.json', esObjeto).estado).toBe('roto')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
