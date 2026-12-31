// Los temas elegidos (@paila/shared/elegidos): cuáles son, cuánto duran y ocupan, y vistos desde una pantalla: en qué orden van y cuántos no se ven.
// Los de Temas, una playlist y un disco son los mismos (viven en App); Grilla y Pendrive y celular tienen los suyos. Lo que se borra de PAILA
// deja de estar elegido solo.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SumaTemas } from '@paila/shared/types'
import { NADA_ELEGIDO, aLaVista, enOrden, sacar, sumar, tocar, tocarTodos, type Elegidos } from '@paila/shared/elegidos'

const VACIA: SumaTemas = { temas: 0, segundos: 0, bytes: 0, noEstan: [] }

/** Lo elegido, sin pantalla. `version`: sube cuando se recargan los temas. */
export function useLoElegido(version: number) {
  const [e, setE] = useState<Elegidos>(NADA_ELEGIDO)
  const [suma, setSuma] = useState<SumaTemas>(VACIA)
  useEffect(() => {
    if (!e.ids.size) { setSuma(VACIA); return }
    let vivo = true
    // un respiro: tildando seguido (o con Mayús + flecha) se pide una sola vez
    const t = setTimeout(() => {
      window.paila.sumaTemas([...e.ids]).then((s) => { if (!vivo) return; setSuma(s); if (s.noEstan.length) setE((x) => sacar(x, s.noEstan)) }, () => {})
    }, 60)
    return () => { vivo = false; clearTimeout(t) }
  }, [e.ids, version])
  return { e, setE, suma }
}
export type LoElegido = ReturnType<typeof useLoElegido>

/** Lo elegido visto desde una pantalla. `orden`: los temas a la vista, en orden (Mayús elige un tramo de esa lista). */
export function useElegidosEn(base: LoElegido, orden: number[]) {
  const { e, setE, suma } = base
  const lista = useMemo(() => enOrden(e, orden), [e, orden])
  const vistos = useMemo(() => aLaVista(e, orden), [e, orden])
  return {
    base, ids: e.ids, lista, cuantos: e.ids.size, suma,
    /** Cuántos elegidos no están a la vista (una búsqueda, otra playlist). */ ocultos: e.ids.size - vistos,
    /** De los que se ven, están elegidos todos, o solo algunos (la casilla de arriba). */ todos: vistos > 0 && vistos === orden.length, algunos: vistos > 0 && vistos < orden.length,
    tocar: useCallback((id: number, tramo = false) => setE((x) => tocar(x, id, orden, tramo)), [orden, setE]),
    tocarTodos: useCallback(() => setE((x) => tocarTodos(x, orden)), [orden, setE]),
    sumar: useCallback((ids: number[]) => setE((x) => sumar(x, ids)), [setE]),
    /** Que queden elegidos estos y ninguno más (una playlist entera). */ elegirSolo: useCallback((ids: number[]) => setE({ ids: new Set(ids), ancla: null }), [setE]),
    /** Desde dónde elige Mayús: el tema que se está mirando. */ anclar: useCallback((id: number) => setE((x) => ({ ...x, ancla: id })), [setE]),
    soltar: useCallback(() => setE(NADA_ELEGIDO), [setE]),
  }
}
export type UsoElegidos = ReturnType<typeof useElegidosEn>

/** Una pantalla con sus propios elegidos (nada tildado al abrirla). */
export const useElegidos = (orden: number[], version: number): UsoElegidos => useElegidosEn(useLoElegido(version), orden)
