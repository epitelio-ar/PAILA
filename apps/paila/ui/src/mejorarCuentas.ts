// Las cuentas de «Mejorar calidad» por tema (WantedList.tsx), aparte para probarlas: qué muestra cada opción del filtro y cuántos van a
// NAPIA. La lista abre en «Por mejorar» (pendiente y pedido): el mismo número del Inicio y de «Suenan mal» en Sonido. Antes abría en
// «Todos», que suma los que ya cambiaste: con 1.065 cambiados decía 2.195 y no bajaba nunca (E206). Tests: tests/numeros-mejorar.test.tsx.
import { siguePorMejorar, type WantedItem, type WantedStatus } from '@paila/shared/types'

export type FiltroMejorar = 'mejorar' | WantedStatus | 'todos'
export const FILTRO_DE_ENTRADA: FiltroMejorar = 'mejorar'

export const pasaFiltro = (i: Pick<WantedItem, 'status'>, f: FiltroMejorar): boolean =>
  f === 'todos' || (f === 'mejorar' ? siguePorMejorar(i.status) : i.status === f)

export const cuantos = (xs: Pick<WantedItem, 'status'>[], f: FiltroMejorar): number => xs.filter((i) => pasaFiltro(i, f)).length

/** Los que entran al exportar (`total`) y, de esos, los que se le mandan a NAPIA (`napia`): los demás no se pueden buscar así. */
export function paraMandar(xs: Pick<WantedItem, 'status' | 'noSeManda'>[], soloNuevos: boolean): { total: number; napia: number } {
  const van = xs.filter((i) => pasaFiltro(i, soloNuevos ? 'pendiente' : 'mejorar'))
  return { total: van.length, napia: van.filter((i) => !i.noSeManda).length }
}
