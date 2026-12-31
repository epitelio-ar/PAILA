// «Quedan así» de Arreglar (30/12): mostraba el disco genérico habiendo tapa. En repetidos pedía la de la copia que SE VA (casi siempre
// la bajada, sin tapa) y en lo que se mueve, solo la del primer tema de la carpeta. apps/paila/ui/src/arreglarTapas.ts
import { describe, expect, it } from 'vitest'
import type { FilaParte } from '@paila/shared/arreglar-partes'
import { candidatasRepetido, elegirTapas } from '../apps/paila/ui/src/arreglarTapas'

const fila = (x: Partial<FilaParte>): FilaParte => ({ clave: 'c', id: -1, fileId: 2, rel: 'Descargas/a.mp3', campo: 'papelera', antes: 'Disco/a.mp3', despues: null, on: true, quedaId: 1, ...x })
const conTapa = (...ids: number[]) => async (id: number) => (ids.includes(id) ? 'data:' : null)

describe('la tapa de «Quedan así»', () => {
  it('en repetidos es la de la copia que queda, no la de la que se va', () => {
    expect(candidatasRepetido(fila({}), [])).toEqual([1])
  })
  it('si la que queda toma la tapa de la otra, sirve la de la otra', () => {
    expect(candidatasRepetido(fila({}), [fila({ fileId: 1, campo: 'cover', hereda: true })])).toEqual([1, 2])
    expect(candidatasRepetido(fila({}), [fila({ fileId: 1, campo: 'cover', hereda: true, on: false })])).toEqual([1])
  })
  it('sin saber cuál queda, la del renglón', () => {
    expect(candidatasRepetido(fila({ quedaId: undefined }), [])).toEqual([2])
  })
  it('de una carpeta usa el primer tema que tenga tapa, y muestra primero las que tienen', async () => {
    const r = await elegirTapas([{ g: 'sin', tapas: [1, 2] }, { g: 'segundo', tapas: [3, 4] }, { g: 'primero', tapas: [5] }], conTapa(4, 5))
    expect(r.map((x) => [x.g, x.tapa])).toEqual([['segundo', 4], ['primero', 5], ['sin', 1]])
  })
})
