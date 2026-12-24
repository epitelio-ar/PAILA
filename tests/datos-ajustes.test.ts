// Los ajustes guardados (packages/core/datos/ajustes.ts): leer, guardar y borrar, y que un JSON roto no vuelva como
// "vacío": se avisa, queda aparte en `<clave>.roto` y el próximo guardado no lo pierde. Lo mismo para el archivo de NAPIA.
import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDb } from '@paila/core/db'
import { fallasCalladas, fallasHacia } from '@paila/core/fallas'
import {
  ajusteJsonO, ajustesQueEmpiezan, borrarAjuste, borrarAjustesQueEmpiezan, claveRoto, escribirArchivo, guardarAjuste, guardarAjusteJson,
  guardarAjustes, hayAjuste, leerAjuste, leerAjusteJson, leerArchivoJson, modificarArchivo, todosLosAjustes,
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

describe('lo que vive en un archivo (los datos de NAPIA)', () => {
  const esObjeto = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
  it('leer dice si falta, está bien, está roto o está tomado, y no escribe nada', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ajustes-')), f = path.join(dir, 'datos', 'napia.json')
    expect(leerArchivoJson(f)).toEqual({ estado: 'falta' })
    escribirArchivo(f, '{"destino":"D:/Bajadas"}')
    expect(leerArchivoJson(f, esObjeto)).toEqual({ estado: 'ok', valor: { destino: 'D:/Bajadas' } })
    // a mitad de guardar, con ceros por un corte de luz, vacío, o algo que se lee pero no es un objeto
    for (const x of ['{"destino":"D:/Baj', '\0\0\0\0', '', 'null', '[]']) { fs.writeFileSync(f, x); expect(leerArchivoJson(f, esObjeto).estado).toBe('roto') }
    fs.rmSync(f); fs.mkdirSync(f) // está, pero no se deja abrir
    expect(leerArchivoJson(f).estado).toBe('tomado')
    expect(fs.readdirSync(path.dirname(f))).toEqual(['napia.json'])
    fs.rmSync(dir, { recursive: true, force: true })
  })
  it('modificar: tomado no escribe; roto queda aparte con la fecha y empieza otro; si nada cambia no guarda', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ajustes-')), f = path.join(dir, 'napia.json')
    const sumar = () => modificarArchivo<Record<string, number>>(f, (antes) => ({ ...antes, n: (antes?.n ?? 0) + 1 }), esObjeto)
    expect(sumar()).toEqual({ estado: 'guardado', valor: { n: 1 } })
    expect(modificarArchivo(f, (antes) => antes)).toEqual({ estado: 'igual', valor: { n: 1 } })
    const leer = vi.spyOn(fs, 'readFileSync').mockImplementation(() => { throw Object.assign(new Error('tomado'), { code: 'EBUSY' }) })
    try { expect(sumar().estado).toBe('tomado') } finally { leer.mockRestore() }
    expect(fs.readFileSync(f, 'utf8')).toBe('{"n":1}')

    fs.writeFileSync(f, '{"destino":"D:/Baj')
    const r = sumar()
    expect(r).toMatchObject({ estado: 'guardado', valor: { n: 1 } })
    expect(path.basename(r.aparte!)).toMatch(/^napia\.json\.roto-\d{4}-\d\d-\d\dT[\d-]+Z$/)
    expect(fs.readFileSync(r.aparte!, 'utf8')).toBe('{"destino":"D:/Baj')
    expect(fs.readdirSync(dir)).toHaveLength(2) // sin temporales
    fs.rmSync(dir, { recursive: true, force: true })
  })
  it('guardar asegura en el disco antes de renombrar, y si el nombre está tomado un instante, insiste', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ajustes-')), f = path.join(dir, 'x.json'), orden: string[] = []
    const renombrar = fs.renameSync, asegurar = fs.fsyncSync
    const a = vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => { orden.push('fsync'); asegurar(fd) })
    const b = vi.spyOn(fs, 'renameSync').mockImplementation((x, y) => { orden.push('renombrar'); if (orden.length === 2) throw Object.assign(new Error('tomado'), { code: 'EPERM' }); renombrar(x, y) })
    try { escribirArchivo(f, 'hola') } finally { a.mockRestore(); b.mockRestore() }
    expect(orden).toEqual(['fsync', 'renombrar', 'renombrar'])
    expect(fs.readFileSync(f, 'utf8')).toBe('hola')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
