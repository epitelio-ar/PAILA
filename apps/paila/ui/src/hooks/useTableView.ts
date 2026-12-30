// Qué muestra la tabla: colección, filtro de problema, búsqueda, playlist abierta y orden. Devuelve las filas a la vista:
// con una biblioteca chica las filtra y ordena acá; con una grande las pide al proceso principal (useBigTable).
import { useDeferredValue, useMemo, useState } from 'react'
import type { CollectionKind, Track } from '@paila/shared/types'
import { queryTracks, type TableQuery } from '@paila/shared/tableview'
import { ordenDeDiscos } from '@paila/shared/orden-discos'
import type { SortKey } from '../TrackTable'
import type { ProblemKey } from '../problems'
import { useBigTable, type TableRows } from './useBigTable'
import { useNotaDesde } from './useEstado'

const noop = () => {}

/** `lib`: lo que devuelve useLibrary. `plIds`: los temas de la playlist abierta, en orden (null = no hay playlist abierta).
 * `manda`: lo que decide la pantalla en vez de esta tabla (dónde se eligen temas, hooks/useElegidor.ts). */
export function useTableView(lib: { tracks: Track[]; big: boolean; version: number }, plIds: number[] | null, manda?: { clases: CollectionKind[]; problem: ProblemKey | null; query: string }) {
  const [kind, setKind] = useState<CollectionKind | 'todo'>('musica')
  const [elProblema, setProblem] = useState<ProblemKey | null>(null)
  const [laBusqueda, setQuery] = useState('')
  const problem = manda ? manda.problem : elProblema, query = manda ? manda.query : laBusqueda, clases = manda?.clases
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'artist', dir: 1 })
  const deferredQuery = useDeferredValue(query)
  const desde = useNotaDesde()
  const q: TableQuery = { kind, clases, problem, query: lib.big ? query : deferredQuery, plIds, sort, desde }

  // Biblioteca chica: todo acá, como siempre.
  const byId = useMemo(() => new Map(lib.tracks.map((t) => [t.id, t])), [lib.tracks])
  // en el orden de los discos: lo que empata en la columna elegida (el mismo artista, el mismo disco…) va por disco y pista
  const enOrden = useMemo(() => (lib.big ? [] : ordenDeDiscos(lib.tracks)), [lib.tracks, lib.big])
  const visible = useMemo(() => (lib.big ? [] : queryTracks(enOrden, q).map((t) => t.id)),
    [enOrden, lib.big, kind, clases?.join(), deferredQuery, sort, problem, plIds, desde])
  const small = useMemo<TableRows>(() => ({ ids: visible, get: (id) => byId.get(id), need: noop, tick: 0, loading: false }), [visible, byId])

  // Biblioteca grande: el proceso principal filtra, ordena y manda solo lo que se ve.
  const big = useBigTable(lib.big, q, lib.version)

  return { kind, setKind, problem, setProblem, query, setQuery, sort, setSort, rows: lib.big ? big : small }
}
