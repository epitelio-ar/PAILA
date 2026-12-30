// «Seguí escuchando» del Inicio (apps/paila/ui/src/seguirDonde.ts): se guarda la lista, el tema y el segundo; se vuelve ahí, y si el
// tema ya no está se saltea al que venía.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyQ } from '@paila/shared/playqueue'
import { ATRAS, anotarLista, anotarLugar, leerQuedo, listaDe, porDondeSigue, TOPE } from '../apps/paila/ui/src/seguirDonde'

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) })
beforeEach(() => guardado.clear())
const todos = () => true

describe('lo que se guarda', () => {
  it('la lista, el tema y el segundo, y se lee igual', () => {
    expect(leerQuedo()).toBeNull()
    anotarLista([1, 2, 3], 'el disco «X»'); anotarLugar(2, 61.7, 200.4)
    expect(leerQuedo()).toEqual({ id: 2, ids: [1, 2, 3], label: 'el disco «X»', segundo: 61, total: 200 })
  })
  it('si no se entiende, o el tema no es de esa lista, no se ofrece nada', () => {
    anotarLista([1, 2], ''); anotarLugar(9, 1, 2); expect(leerQuedo()).toBeNull()
    guardado.set('paila.seguir.lista', '{mal'); expect(leerQuedo()).toBeNull()
    guardado.set('paila.seguir.lista', '{"ids":["a"]}'); expect(leerQuedo()).toBeNull()
  })
  it('un tema de la cola va después del último que sonó de la lista', () => {
    expect(listaDe({ ...emptyQ, items: [1, 2, 3], current: 9, anchor: 2 })).toEqual([1, 2, 9, 3])
    expect(listaDe({ ...emptyQ, items: [1, 2, 3], current: 2, anchor: 2 })).toEqual([1, 2, 3])
    expect(listaDe({ ...emptyQ, current: 7 })).toEqual([7])
    expect(listaDe(emptyQ)).toEqual([])
  })
  it('con miles de temas guarda unos de atrás y lo que venía', () => {
    const items = Array.from({ length: 100_000 }, (_, i) => i + 1)
    const ids = listaDe({ ...emptyQ, items, current: 50_000, anchor: 50_000 })
    expect([ids.length, ids[ATRAS], ids.includes(50_001)]).toEqual([TOPE, 50_000, true])
    expect(listaDe({ ...emptyQ, items, current: 100_000, anchor: 100_000 }).at(-1)).toBe(100_000)
  })
})

describe('por dónde se sigue', () => {
  const q = { id: 2, ids: [1, 2, 3, 4], label: '', segundo: 61, total: 200 }
  it('el mismo tema, en su segundo', () => expect(porDondeSigue(q, todos)).toEqual({ id: 2, ids: [1, 2, 3, 4], segundo: 61 }))
  it('si ya no está, el que venía, desde el principio', () => {
    expect(porDondeSigue(q, (id) => id !== 2)).toEqual({ id: 3, ids: [1, 3, 4], segundo: 0 })
    expect(porDondeSigue(q, (id) => id === 4)).toEqual({ id: 4, ids: [4], segundo: 0 })
    expect(porDondeSigue(q, (id) => id === 1)).toEqual({ id: 1, ids: [1], segundo: 0 })
    expect(porDondeSigue(q, () => false)).toBeNull()
  })
  it('si había terminado, el que venía; si era el último, ese mismo desde el principio', () => {
    expect(porDondeSigue({ ...q, segundo: 199 }, todos)).toMatchObject({ id: 3, segundo: 0 })
    expect(porDondeSigue({ ...q, id: 4, segundo: 199 }, todos)).toMatchObject({ id: 4, segundo: 0 })
  })
})
