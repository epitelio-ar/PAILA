// La casilla «Borrar definitivo» hace lo que dice en los dos lugares (E190): desde la barra de arriba, cuando se aplica una lista de
// cambios elegidos, no borraba nada aunque la pantalla dijera «no vuelve» (desde el 11/12). Acá: aplicar con lista y con la casilla
// borra lo que ESE Aplicar mandó a la papelera y nada más (ni lo que ya estaba en la papelera ni lo que no se eligió); sin la casilla
// no borra; y «Probar de nuevo» nunca borra. Y si el Aplicar se cancela a la mitad, tampoco borra: queda en la papelera (revisión de
// E192). Con archivos de verdad en una carpeta temporal (core/aplicar-borrar.ts).
import fs from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { opcionesAplicar } from '../apps/paila/ui/src/aplicarOpciones'
import { armar, foto, sin, type Bib, type Foto } from './deshacer-borrado-base'

describe('«Borrar definitivo» con una lista de cambios elegidos', () => {
  let b: Bib, original: Foto
  const papelera = (nombre: string) => proponerPapelera(b.lib.db, [{ id: b.id(nombre), kept: null }], 'Prueba')
  /** El número, en la lista única, del cambio de ese tema (el que manda la pantalla al aplicar «solo esos»). */
  const enLista = (nombre: string, field: string) => paraAplicar(b.lib.db, b.changes).find((p) => p.rel.endsWith(nombre) && p.field === field)!.id

  beforeAll(async () => {
    b = await armar()
    original = foto(b.M())
    // algo que ya estaba en la papelera de antes: «Borrar definitivo» de otro Aplicar no lo toca
    papelera('tres.mp3')
    await b.aplicar()
    expect(b.enPapelera()).toBe(1)
  }, 60_000)
  afterAll(() => b.cerrar())

  it('borra lo que ese Aplicar mandó a la papelera, y nada más: ni lo de antes ni lo que no se eligió', async () => {
    papelera('uno (1).mp3'); papelera('dos.mp3')
    b.changes.stage([b.id('uno.mp3')], 'genre', 'Cumbia')
    const ids = [enLista('uno (1).mp3', 'papelera'), enLista('uno.mp3', 'genre')]
    const r = await aplicarYBorrar(b.deps, b.roots, { ids, borrar: true })
    expect(r.failed).toEqual([])
    expect(r.partes).toMatchObject({ papelera: 1, tags: 1 })
    expect(r.borrado).toMatchObject({ deleted: 1 })
    expect(r.sinBorrar).toBeUndefined()
    expect(fs.existsSync(b.M('Descargas/uno (1).mp3'))).toBe(false)
    expect(b.enPapelera()).toBe(1) // sigue «tres», el de antes; la copia de «uno» ya no está en ningún lado
    // lo que no se eligió sigue en la lista y en su lugar
    expect(paraAplicar(b.lib.db, b.changes).map((p) => [p.rel, p.field])).toEqual([['Descargas/dos.mp3', 'papelera']])
    expect(fs.existsSync(b.M('Descargas/dos.mp3'))).toBe(true)
    // y el Historial lo sabe: se puede deshacer lo demás, y dice que un archivo no vuelve
    expect(b.entrada(r.tanda!)).toMatchObject({ canUndo: true, borrados: 1 })
    expect(await b.hist.undo('aplicar', r.tanda!)).toMatchObject({ failed: [], borrados: 1 })
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3', 'Otros/tres.mp3'))
  }, 60_000)

  it('sin la casilla, con la misma lista, no borra nada: queda en la papelera', async () => {
    const r = await aplicarYBorrar(b.deps, b.roots, { ids: [enLista('dos.mp3', 'papelera')] })
    expect(r.failed).toEqual([])
    expect(r.borrado).toBeUndefined()
    expect(b.enPapelera()).toBe(2)
    expect((await b.hist.undo('aplicar', r.tanda!)).failed).toEqual([])
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3', 'Otros/tres.mp3'))
  }, 60_000)

  it('sin lista (todo lo que hay) también borra, como siempre', async () => {
    papelera('dos.mp3')
    const r = await aplicarYBorrar(b.deps, b.roots, { borrar: true })
    expect(r.borrado).toMatchObject({ deleted: 1 })
    expect(b.enPapelera()).toBe(1)
    expect(foto(b.M())).toEqual(sin(original, 'Descargas/uno (1).mp3', 'Otros/tres.mp3', 'Descargas/dos.mp3'))
  }, 60_000)
})

describe('«Borrar definitivo» y cancelar a la mitad', () => {
  it('si se cancela después de mandar a la papelera, NO se borra nada: queda en la papelera, el resultado lo dice y se puede deshacer', async () => {
    const b = await armar()
    try {
      const original = foto(b.M())
      proponerPapelera(b.lib.db, [{ id: b.id('uno (1).mp3'), kept: b.id('Descargas/uno.mp3') }], 'Duplicados')
      b.changes.stage([b.id('dos.mp3')], 'genre', 'Cumbia')
      let preguntas = 0 // se cancela recién cuando la papelera ya se hizo (la primera vez que el Aplicar pregunta)
      const r = await aplicarYBorrar(b.deps, b.roots, { borrar: true, isCancelled: () => ++preguntas > 0 })
      expect(preguntas).toBeGreaterThan(0)
      expect(r.partes).toMatchObject({ papelera: 1, tags: 0 }) // se canceló: los tags no se escribieron
      expect(r.borrado).toBeUndefined()
      expect(r.sinBorrar).toBe(1)
      expect(r.failed).toEqual([])
      expect(b.enPapelera()).toBe(1) // el repetido sigue en la papelera
      expect(b.entrada(r.tanda!)).toMatchObject({ canUndo: true })
      expect(b.entrada(r.tanda!).borrados).toBeUndefined()
      expect(await b.hist.undo('aplicar', r.tanda!)).toMatchObject({ done: 1, failed: [] })
      expect(foto(b.M())).toEqual(original) // y vuelve: no se perdió nada
    } finally { b.cerrar() }
  }, 60_000)
})

describe('qué manda la barra de arriba al aplicar (la casilla)', () => {
  it('con la casilla tildada manda «borrar», haya o no una lista de cambios elegidos', () => {
    expect(opcionesAplicar(true, false)).toEqual({ borrar: true })
  })
  it('sin la casilla no manda nada', () => {
    expect(opcionesAplicar(false, false)).toBeUndefined()
  })
  it('«Probar de nuevo» nunca manda «borrar», aunque la casilla haya quedado tildada', () => {
    expect(opcionesAplicar(true, true)).toBeUndefined()
    expect(opcionesAplicar(false, true)).toBeUndefined()
  })
})
