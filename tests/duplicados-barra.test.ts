// Duplicados y la barra de arriba cuentan lo mismo (revisión de E200, F1). Lo que «Ordenar todo» propuso sola no está en lo que la
// barra va a aplicar: la pantalla no puede decir «Ya está en lo que vas a aplicar (N)» por eso, ni esconder el botón «Sumar». Al
// sumarlo queda elegido, y recién ahí la pantalla dice «ya está» con el mismo número que la barra («Para aplicar: N»).
// La cuenta de la pantalla es `planDeDuplicados` (duplicadosElegir.ts); la de la barra, `loQueAplicaLaBarra` (aplicarOpciones.ts).
import { describe, expect, it } from 'vitest'
import type { DupGroup, DupItem, PendingChange } from '@paila/shared/types'
import { enLaLista, planDeDuplicados, type EleccionDuplicados } from '../apps/paila/ui/src/duplicadosElegir'
import { aplicaLaBarra, loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'
import { montar } from './barra-apretar'

const item = (id: number): DupItem => ({ id, rel: `A/${id}.mp3`, ext: 'mp3', size: 1000, kbps: 128, duration: 60, grade: 'B', kind: 'musica', playlists: [] } as unknown as DupItem)
/** Un grupo de dos copias: se queda `queda` y sobra `sobra`. `propuesto`: la copia que se queda en lo que ya está en la lista. */
const grupo = (queda: number, sobra: number, enLista = true): DupGroup => ({ level: 'exact', label: 'g', why: '', items: [item(queda), item(sobra)], keep: queda, similarity: null, warning: null, ...(enLista ? { propuesto: queda } : {}) })
const papelera = (fileId: number, mas: Partial<PendingChange> = {}): PendingChange => ({ id: -fileId, fileId, rel: `A/${fileId}.mp3`, field: 'papelera', before: 'a', after: 'b', ...mas })
/** Lo que la pantalla tiene elegido al entrar: en cada grupo, la copia que se queda es la de la lista (o la que propone PAILA). */
const alEntrar = (gs: DupGroup[]): EleccionDuplicados => ({ keep: new Map(gs.map((g, i) => [i, g.propuesto ?? g.keep!])), skip: new Set(), sobran: new Map(), ocultos: new Set() })
const deLaBarra = (pending: PendingChange[]) => loQueAplicaLaBarra(pending).filter((p) => p.field === 'papelera').length

const GRUPOS = [grupo(1, 2), grupo(3, 4), grupo(5, 6)]

describe('Duplicados: «ya está en lo que vas a aplicar» cuenta solo lo que la barra de arriba va a aplicar', () => {
  it('con 2 repetidos que Ordenar propuso sola y 1 elegido: falta sumar 2 (va el botón «Sumar 3»), y la barra dice 1', () => {
    const pending = [papelera(2, { sola: true }), papelera(4, { sola: true }), papelera(6)]
    const plan = planDeDuplicados(GRUPOS, alEntrar(GRUPOS), pending)
    expect(plan.ids).toEqual([2, 4, 6]) // lo que sumaría el botón
    expect(plan.cambia).toBe(2) // no es «ya está»: la pantalla muestra el botón «Sumar»
    expect(deLaBarra(pending)).toBe(1)
    expect(montar({ pending, sinPropone: true }).dice()).toContain('Para aplicar: 1 en 1 tema')
  })

  it('después de «Sumar» quedan elegidos: la pantalla dice «ya está (3)» y la barra, «Para aplicar: 3»', () => {
    const pending = [papelera(2), papelera(4), papelera(6)] // lo que devuelve la app después de sumar: ninguno es «sola»
    const plan = planDeDuplicados(GRUPOS, alEntrar(GRUPOS), pending)
    expect(plan.cambia).toBe(0)
    expect(plan.ids.length).toBe(deLaBarra(pending))
    expect(montar({ pending, sinPropone: true }).dice()).toContain('Para aplicar: 3 en 3 temas')
  })

  it('lo que falló al aplicar tampoco «ya está»: la barra no lo aplica (va aparte, con «Probar de nuevo»)', () => {
    const pending = [papelera(2, { error: 'no se pudo' }), papelera(4), papelera(6)]
    const plan = planDeDuplicados(GRUPOS, alEntrar(GRUPOS), pending)
    expect(plan.cambia).toBe(1)
    expect(deLaBarra(pending)).toBe(2)
  })

  it('«en la lista» y «elegidas» son dos cuentas: la primera es todo (para mostrar qué copia se queda), la segunda es la de la barra', () => {
    const pending = [papelera(2, { sola: true }), papelera(4, { error: 'x' }), papelera(6), { ...papelera(8), field: 'mover' as const }]
    const { enLista, elegidas } = enLaLista(pending)
    expect([...enLista].sort()).toEqual([2, 4, 6])
    expect([...elegidas]).toEqual([6])
  })

  it('lo que Ordenar propuso sola y acá no se elige (el grupo «no tocar») no cuenta como algo para sacar de lo que vas a aplicar', () => {
    const pending = [papelera(2, { sola: true })]
    const e = alEntrar([GRUPOS[0]]); e.skip.add(0)
    expect(planDeDuplicados([GRUPOS[0]], e, pending)).toMatchObject({ ids: [], cambia: 0 })
    // y si era elegido y ahora el grupo no se toca, sí: hay que sacarlo de la lista
    expect(planDeDuplicados([GRUPOS[0]], e, [papelera(2)]).cambia).toBe(1)
  })
})

describe('lo que aplica la barra de arriba: una sola función para la barra y las pantallas', () => {
  const lista: PendingChange[] = [
    papelera(1), papelera(2, { sola: true }), papelera(3, { error: 'x' }),
    { id: -1_000_000_001, fileId: 0, rel: 'video.mp4', field: 'limpieza', before: 'a', after: 'b', sinTildar: true },
    { id: 9, fileId: 9, rel: 'A/9.mp3', field: 'replaygain', before: 'a', after: 'b' },
    { id: 10, fileId: 10, rel: 'A/10.mp3', field: 'genre', before: 'a', after: 'b' },
  ]
  it('fuera de Ordenar: lo elegido, sin lo que falló, sin lo que quedó sin tildar y sin lo que Ordenar armó sola', () => {
    expect(loQueAplicaLaBarra(lista).map((p) => p.id)).toEqual([-1, 9, 10])
  })
  it('en «Ordenar todo»: solo lo que no es de Ordenar (lo demás lo aplica esa pantalla)', () => {
    expect(loQueAplicaLaBarra(lista, true).map((p) => p.id)).toEqual([9])
    expect(aplicaLaBarra(lista[0], true)).toBe(false)
  })
  it('la barra dibujada cuenta exactamente eso, en cualquier pantalla', () => {
    expect(montar({ pending: lista, sinPropone: true }).dice()).toContain('Para aplicar: 3 en 3 temas')
    expect(montar({ pending: lista }).dice()).toContain('Para aplicar: 3 en 3 temas')
    expect(montar({ pending: lista, enOrdenar: true }).dice()).toContain('Aparte, de otras pantallas: 1 en 1 tema')
  })
})
