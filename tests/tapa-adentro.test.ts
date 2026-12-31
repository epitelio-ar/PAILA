// Lo que se muestra puede ser la imagen de la carpeta; lo que se AFIRMA («ponele tapa», el «antes» de una tapa nueva) se pide aparte,
// solo lo de adentro del archivo, y no se mezcla con lo otro. apps/paila/ui/src/thumbs.ts
import { beforeAll, describe, expect, it } from 'vitest'
import { thumb } from '../apps/paila/ui/src/thumbs'

const pedidos: [number, boolean][] = []
beforeAll(() => {
  Object.assign(globalThis, {
    window: { paila: { coverThumb: async (id: number, soloAdentro?: boolean) => { pedidos.push([id, !!soloAdentro]); return soloAdentro ? null : 'data:x' } } },
    Image: class { naturalWidth = 1; onload = () => {}; set src(_: string) { queueMicrotask(() => this.onload()) } },
  })
})

describe('la tapa chica: la que se ve y la de adentro', () => {
  it('son dos pedidos y dos respuestas, cada una recordada por su lado', async () => {
    expect([await thumb(7), await thumb(7, false, true), await thumb(7), await thumb(7, false, true)]).toEqual(['data:x', null, 'data:x', null])
    expect(pedidos).toEqual([[7, false], [7, true]])
  })
})
