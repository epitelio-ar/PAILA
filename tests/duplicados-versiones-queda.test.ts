// Versiones en Duplicados: elegir cuál se queda manda las demás a la papelera (el autor, 09/12: «si estoy eligiendo con
// Se queda…»). Antes, con tres o más, elegir la que se queda no mandaba nada hasta tildar una por una.
// Qué va lo dice core/repetidos-mirar.ts con lo que manda cada clic (duplicadosElegir.ts): acá, los clics de verdad, sin base.
import { describe, expect, it } from 'vitest'
import { mirarGrupos, type DichoDe } from '@paila/core/repetidos-mirar'
import type { DupGroup, DupItem, GrupoAlDia } from '@paila/shared/types'
import { alElegir, alTildar } from '../apps/paila/ui/src/duplicadosElegir'

const grupo = (ids: number[], level: DupGroup['level'] = 'version') => ({ level, items: ids.map((id) => ({ id, size: 1 }) as DupItem), keep: null }) as unknown as DupGroup
type Clic = ReturnType<typeof alElegir>
/** Las que van a la papelera después de esos clics, cada uno sobre el grupo como quedó con los de antes. `lista`: lo que ya estaba sumado, [la que va, la que se queda]. */
const van = (g: DupGroup, clics: ((g: GrupoAlDia) => Clic)[], lista: [number, number][] = []) => {
  const dicho = new Map<number, DichoDe>()
  const hoy = () => mirarGrupos([{ g, hoy: g.items }], { dicho, lista: new Map(lista), dejados: new Set(), esta: () => true, juntos: () => true, sonLosDeEntonces: () => true })[0]
  for (const clic of clics) { const c = clic(hoy()); for (const [id, que] of c) if (!que) dicho.delete(id); else dicho.set(id, que === 'va' ? { que, por: c.find((x) => x[1] === 'queda')![0] } : { que: que as 'queda' | 'deja' }) }
  return hoy().van.map((v) => v.id)
}

describe('versiones: lo que se queda y lo que va a la papelera', () => {
  it('con tres (Será.flac, Será Las Pelotas.mp3, Será.opus): elegir el FLAC manda los otros dos', () => {
    const g = grupo([2484, 2518, 5423])
    expect(van(g, [(h) => alElegir(h, 2484)])).toEqual([2518, 5423])
  })
  it('destildar una (en vivo) la deja', () => {
    const g = grupo([5173, 2722, 2699])
    expect(van(g, [(h) => alElegir(h, 5173), (h) => alTildar(h, 5173, new Set([2722, 2699]), 2722, false)])).toEqual([2699])
  })
  it('cambiar cuál se queda manda la que antes se quedaba, no la que destildó: ni tocando otra, ni con «cambiar» de por medio', () => {
    const g = grupo([1, 2, 3]), antes: ((g: GrupoAlDia) => Clic)[] = [(h) => alElegir(h, 1), (h) => alTildar(h, 1, new Set([2, 3]), 2, false)]
    expect(van(g, [...antes, (h) => alElegir(h, 1)])).toEqual([3])
    expect(van(g, [...antes, (h) => alElegir(h, 3)])).toEqual([1])
    expect(van(g, [...antes, (h) => alElegir(h, null), (h) => alElegir(h, 3)])).toEqual([1])
    expect(van(g, [...antes, (h) => alElegir(h, 2)])).toEqual([1, 3]) // y si la que destildó es la que ahora elige, se queda ella
  })
  it('sin elegir cuál se queda no va nada', () => {
    expect(van(grupo([1, 2, 3]), [])).toEqual([])
    expect(van(grupo([1, 2, 3]), [(h) => alElegir(h, 1), (h) => alElegir(h, null)])).toEqual([])
  })
  it('con dos, la otra; y lo que ya estaba en la lista se respeta si no tocaste el grupo', () => {
    expect(van(grupo([1, 2]), [(h) => alElegir(h, 1)])).toEqual([2])
    expect(van(grupo([1, 2, 3]), [], [[3, 1]])).toEqual([3])
  })
})
