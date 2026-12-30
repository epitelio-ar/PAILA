// «Seguí escuchando» del Inicio: qué sonaba la última vez (el tema, su lista y en qué segundo iba), guardado en esta PC. El
// reproductor lo anota mientras suena (`useAnotarLoQueSuena`); el Inicio lo ofrece con un botón: nunca suena solo. Si el tema ya no
// está, sigue por el que venía. Test: tests/seguir-donde.test.ts.
import { useEffect } from 'react'
import type { PlayQ } from '@paila/shared/playqueue'

export interface Quedo { id: number; ids: number[]; label: string; segundo: number; total: number }

const LISTA = 'paila.seguir.lista', LUGAR = 'paila.seguir.lugar'
/** Cuántos temas de la lista se guardan (con «toda tu música» son miles): unos de atrás y lo que venía. */
export const TOPE = 2000, ATRAS = 100

/** La lista que se estaba escuchando, con el que suena adentro: uno de la cola va después del último que sonó de la lista. */
export function listaDe(q: Pick<PlayQ, 'items' | 'current' | 'anchor'>): number[] {
  if (q.current == null) return []
  let ids = q.items
  if (!ids.includes(q.current)) { const k = q.anchor == null ? 0 : ids.indexOf(q.anchor) + 1; ids = [...ids.slice(0, k), q.current, ...ids.slice(k)] }
  if (ids.length <= TOPE) return ids
  const desde = Math.min(Math.max(0, ids.indexOf(q.current) - ATRAS), ids.length - TOPE)
  return ids.slice(desde, desde + TOPE)
}

const numeros = (x: unknown): x is number[] => Array.isArray(x) && x.length > 0 && x.every((n) => Number.isInteger(n))
/** Lo guardado, o null si no hay (o no se entiende). */
export function leerQuedo(): Quedo | null {
  try {
    const lista = JSON.parse(localStorage.getItem(LISTA) ?? 'null') as { ids?: unknown; label?: unknown } | null
    const lugar = JSON.parse(localStorage.getItem(LUGAR) ?? 'null') as { id?: unknown; segundo?: unknown; total?: unknown } | null
    if (!lista || !lugar || !numeros(lista.ids) || !lista.ids.includes(lugar.id as number)) return null
    return { id: lugar.id as number, ids: lista.ids, label: typeof lista.label === 'string' ? lista.label : '', segundo: Number(lugar.segundo) || 0, total: Number(lugar.total) || 0 }
  } catch { return null }
}
function guardar(clave: string, v: unknown) { try { localStorage.setItem(clave, JSON.stringify(v)) } catch { /* sin almacenamiento: no se ofrece seguir */ } }
export const anotarLista = (ids: number[], label: string) => guardar(LISTA, { ids, label })
export const anotarLugar = (id: number, segundo: number, total: number) => guardar(LUGAR, { id, segundo: Math.floor(segundo), total: Math.floor(total) })

/**
 * Por dónde se sigue: el mismo tema en su segundo; si ya no está o había terminado, el que venía después, desde el principio.
 * `esta`: ¿ese tema se puede escuchar? Null: no quedó ninguno de la lista.
 */
export function porDondeSigue(q: Quedo, esta: (id: number) => boolean): { id: number; ids: number[]; segundo: number } | null {
  const ids = q.ids.filter(esta)
  if (!ids.length) return null
  const termino = q.total > 0 && q.segundo >= q.total - 3
  if (esta(q.id) && !termino) return { id: q.id, ids, segundo: q.segundo }
  const sigue = q.ids.slice(q.ids.indexOf(q.id) + 1).find(esta)
  return { id: sigue ?? (esta(q.id) ? q.id : ids[0]), ids, segundo: 0 }
}

/** Cada cuántos segundos se anota por dónde va. */
const CADA = 5
/** El reproductor anota lo que suena. Al parar no se borra: es lo que se ofrece la próxima vez. */
export function useAnotarLoQueSuena(q: PlayQ, label: string, segundo: number, total: number) {
  useEffect(() => { if (q.current != null) anotarLista(listaDe(q), label) }, [q.items, q.current, label]) // eslint-disable-line react-hooks/exhaustive-deps
  const tramo = Math.floor(segundo / CADA)
  useEffect(() => { if (q.current != null) anotarLugar(q.current, segundo, total) }, [q.current, tramo, total]) // eslint-disable-line react-hooks/exhaustive-deps
}
