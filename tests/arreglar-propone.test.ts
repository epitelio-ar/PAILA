// Qué propone Arreglar (shared/arreglar-propone.ts): la primera que valga, sin insistir y sin inventar.
import { describe, expect, it } from 'vitest'
import { decirAhoraNo, decirNoMeInteresa, leerDicho, NADA_DICHO, queProponer, quedaAlgo, type ParaProponer } from '@paila/shared/arreglar-propone'
import type { FilaParte, Parte, ParteConCambios } from '@paila/shared/arreglar-partes'

const parte = (claves: string[], decidir = 0): Parte => ({ filas: [], letras: [], cartas: [], decidir, aplica: claves.map((clave) => ({ clave }) as FilaParte), esperan: 0, hereda: [], n: claves.length + decidir })
const con = (x: Partial<Record<ParteConCambios, Parte>>, mal: number | null = 0, sinForma?: number): ParaProponer => ({ partes: { llego: parte([]), repetidos: parte([]), nombres: parte([]), carpetas: parte([]), ...x }, mal, sinForma })
const todo = con({ llego: parte(['a', 'b']), repetidos: parte(['r']), nombres: parte(['n']), carpetas: parte(['c']) }, 1182)

describe('qué propone', () => {
  it('la primera que valga, en orden; «Ahora no» pasa a la siguiente hasta que no queda ninguna', () => {
    let d = NADA_DICHO; const van: (string | null)[] = []
    for (let i = 0; i < 6; i++) { const q = queProponer(todo, d); van.push(q); if (q) d = decirAhoraNo(d, todo, q) }
    expect(van).toEqual(['llego', 'repetidos', 'nombres', 'carpetas', 'mal', null])
    expect(quedaAlgo(todo, d)).toBe(true) // no propone más, pero no dice que está todo al día
  })
  it('no insiste con lo mismo ni con menos; vuelve cuando hay algo nuevo', () => {
    const d = decirAhoraNo(NADA_DICHO, con({ llego: parte(['a', 'b']) }), 'llego')
    expect(queProponer(con({ llego: parte(['b']) }), d)).toBe(null)
    expect(queProponer(con({ llego: parte(['b', 'c']) }), d)).toBe('llego')
    const m = decirAhoraNo(NADA_DICHO, con({}, 10), 'mal')
    expect([queProponer(con({}, 9), m), queProponer(con({}, 11), m)]).toEqual([null, 'mal'])
  })
  it('los repetidos que decide la persona no se proponen: solo las copias idénticas', () => expect(queProponer(con({ repetidos: parte([], 22) }))).toBe(null))
  it('sin elegir la forma de las carpetas, propone guardar lo que está en Recibidos', () => expect(queProponer(con({}, 0, 7))).toBe('llego'))
  it('«No me interesa» la saca, y al volver cuenta de nuevo', () => {
    const d = decirNoMeInteresa(decirAhoraNo(NADA_DICHO, todo, 'llego'), 'llego', true)
    expect(queProponer(todo, d)).toBe('repetidos'); expect(queProponer(todo, decirNoMeInteresa(d, 'llego', false))).toBe('llego')
  })
  it('sin nada, no inventa', () => { expect(queProponer(con({}, null))).toBe(null); expect(quedaAlgo(con({}))).toBe(false) })
  it('lo guardado que no se entiende es como si no hubiera dicho nada', () => {
    for (const x of [null, 'no', '{"ahoraNo":3}', '{"noMeInteresa":["x"],"ahoraNo":{"llego":"a","z":1}}']) expect(leerDicho(x)).toEqual(NADA_DICHO)
    const d = decirNoMeInteresa(decirAhoraNo(NADA_DICHO, todo, 'nombres'), 'mal', true); expect(leerDicho(JSON.stringify(d))).toEqual(d)
  })
})
