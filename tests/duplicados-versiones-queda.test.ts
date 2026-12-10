// Versiones en Duplicados: elegir cuál se queda manda las demás a la papelera (el autor, 09/12: «si estoy eligiendo con
// Se queda…»). Antes, con tres o más, elegir la que se queda no mandaba nada hasta tildar una por una.
import { describe, expect, it } from 'vitest'
import type { DupGroup, DupItem } from '@paila/shared/types'
import { sobranAlElegir, vanDelGrupo } from '../apps/paila/ui/src/duplicadosElegir'

const item = (id: number) => ({ id, size: 1 }) as DupItem
const grupo = (ids: number[], level: DupGroup['level'] = 'version') => ({ level, items: ids.map(item), keep: null }) as unknown as DupGroup
const ids = (xs: DupItem[]) => xs.map((x) => x.id)

describe('versiones: lo que se queda y lo que va a la papelera', () => {
  it('con tres (Será.flac, Será Las Pelotas.mp3, Será.opus): elegir el FLAC manda los otros dos', () => {
    const g = grupo([2484, 2518, 5423])
    expect(ids(vanDelGrupo(g, 2484, sobranAlElegir(g, 2484), new Set()))).toEqual([2518, 5423])
  })
  it('destildar una (en vivo) la deja', () => {
    const g = grupo([5173, 2722, 2699]), t = sobranAlElegir(g, 5173)
    t.delete(2722)
    expect(ids(vanDelGrupo(g, 5173, t, new Set()))).toEqual([2699])
  })
  it('cambiar cuál se queda vuelve a tildar todas las demás', () => {
    const g = grupo([1, 2, 3])
    expect([...sobranAlElegir(g, 3)]).toEqual([1, 2])
  })
  it('sin elegir cuál se queda no va nada', () => {
    expect(vanDelGrupo(grupo([1, 2, 3]), null, undefined, new Set([2]))).toEqual([])
  })
  it('con dos, la otra; y lo que ya estaba en la lista se respeta si no tocaste el grupo', () => {
    expect(ids(vanDelGrupo(grupo([1, 2]), 1, undefined, new Set()))).toEqual([2])
    expect(ids(vanDelGrupo(grupo([1, 2, 3]), 1, undefined, new Set([3])))).toEqual([3])
  })
})
