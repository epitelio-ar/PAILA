// NAPIA no pierde el historial porque una vez no lo pudo leer (E211, 23/12: de 5 entradas quedaba 1). Que no exista es normal; que
// exista y esté roto o tomado por otro programa, no: lo de antes se conserva y la lista nueva tampoco se pierde. Todo en una carpeta temporal.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { historialDeNapia, leerHistorial, sacarDelHistorial, sumarAlHistorial, vaciarHistorial } from '@paila/core/sockseek/tanda'
import type { EntradaHistorial } from '@paila/shared/napia'

const entrada = (id: string) => ({ id, lista: `Lista ${id}` }) as unknown as EntradaHistorial
let dir = '', file = ''
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-historial-')); file = path.join(dir, 'historial.json')
  for (const id of ['1', '2', '3', '4', '5']) sumarAlHistorial(file, entrada(id))
})
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })
const ids = () => leerHistorial(file).map((x) => x.id).join('')
/** Mientras corre `f`, otro programa tiene tomado el historial (solo ese archivo). */
function tomado<R>(f: () => R): R {
  const leer = fs.readFileSync
  const espia = vi.spyOn(fs, 'readFileSync').mockImplementation(((a: string, ...x: never[]) => { if (a === file) throw Object.assign(new Error('tomado'), { code: 'EBUSY' }); return leer(a, ...x) }) as never)
  try { return f() } finally { espia.mockRestore() }
}

describe('el historial que no se puede leer una vez', () => {
  it('tomado: no se pisa, y las listas nuevas aparecen con las de antes apenas se deja leer', () => {
    const vistas = tomado(() => { sumarAlHistorial(file, entrada('6')); return sumarAlHistorial(file, entrada('7')) })
    expect(vistas.map((x) => x.id).join('')).toBe('7654321') // mientras tanto, lo último que se supo: no parece vacío
    expect(tomado(() => historialDeNapia(file)).map((x) => x.id).join('')).toBe('7654321')
    expect(ids()).toBe('7654321')
    sumarAlHistorial(file, entrada('8'))
    expect(ids()).toBe('87654321')
    expect(fs.readdirSync(dir)).toEqual(['historial.json'])
  })
  it('roto: el viejo queda aparte, entero, y se empieza otro con la lista nueva', () => {
    const roto = fs.readFileSync(file, 'utf8').slice(0, -20)
    fs.writeFileSync(file, roto)
    expect(leerHistorial(file)).toEqual([])
    sumarAlHistorial(file, entrada('6')); sumarAlHistorial(file, entrada('7'))
    expect(ids()).toBe('76')
    const aparte = fs.readdirSync(dir).filter((f) => f.startsWith('historial.json.roto-'))
    expect(aparte).toHaveLength(1)
    expect(fs.readFileSync(path.join(dir, aparte[0]), 'utf8')).toBe(roto)
  })
  it('la lectura falla justo una vez, en cualquier momento: no se pierde ninguna', () => {
    for (const cual of [1, 2, 3, 4]) {
      const leer = fs.readFileSync
      let n = 0
      const espia = vi.spyOn(fs, 'readFileSync').mockImplementation(((a: string, ...x: never[]) => { if (String(a).startsWith(file) && ++n === cual) throw Object.assign(new Error('tomado'), { code: 'EBUSY' }); return leer(a, ...x) }) as never)
      try { sumarAlHistorial(file, entrada('6')); sacarDelHistorial(file, '6') } finally { espia.mockRestore() }
      sacarDelHistorial(file, 'ninguna')
      expect(ids()).toBe('54321')
    }
  })
  it('sacar una entrada tampoco lo pisa: espera, y se saca cuando se puede', () => {
    tomado(() => sacarDelHistorial(file, '3'))
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toHaveLength(5)
    expect(ids()).toBe('5421')
    sacarDelHistorial(file, '4')
    expect(ids()).toBe('521')
    const roto = '[{"id":"1"'
    fs.writeFileSync(file, roto)
    expect(sacarDelHistorial(file, '1')).toEqual([])
    expect(fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))).toEqual([roto]) // aparte, entero
  })
  it('no existe todavía: es normal, empieza vacío; la misma lista dos veces queda una, arriba; borrar todo borra también lo que esperaba', () => {
    const otro = path.join(dir, 'nuevo', 'historial.json')
    expect(leerHistorial(otro)).toEqual([])
    expect(sumarAlHistorial(otro, entrada('1')).map((x) => x.id)).toEqual(['1'])
    expect(sumarAlHistorial(file, { ...entrada('3'), lista: 'Otra vez' }).map((x) => x.lista)).toEqual(['Otra vez', 'Lista 5', 'Lista 4', 'Lista 2', 'Lista 1'])
    tomado(() => sumarAlHistorial(file, entrada('6')))
    expect(vaciarHistorial(file)).toEqual([])
    expect(ids()).toBe('')
  })
})
