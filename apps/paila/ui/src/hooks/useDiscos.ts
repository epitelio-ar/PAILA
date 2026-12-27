// Los discos y los artistas de la Música, y la pantalla de uno (o de un artista): las cuentas son las de packages/shared/discos.ts. Con una biblioteca
// chica se hacen acá, con los temas que ya están; con una grande las hace el hilo que tiene los temas (core/tableindex.ts).
import { useEffect, useMemo, useState } from 'react'
import type { Track } from '@paila/shared/types'
import { listaDeArtistas, listaDeDiscos, paginaDe, type ArtistaEnLista, type DiscoEnLista, type Pagina, type PedidoPagina } from '@paila/shared/discos'

/** Los temas de la interfaz, o que los tiene el hilo. `version` sube con cada recarga: lo pedido al hilo se pide de nuevo. */
export interface DeDonde { tracks: Track[]; big: boolean; version: number }

/** Lo que contesta el hilo. Mientras llega lo nuevo de lo mismo (una recarga) queda lo que se estaba viendo; de otra cosa, null. */
function useLejos<R>(clave: string | null, version: number, pedir: () => Promise<R>): R | null {
  const [r, setR] = useState<{ clave: string; v: R } | null>(null)
  useEffect(() => {
    if (clave == null) return
    let vivo = true
    // si falla (se estaba recargando), queda lo de antes hasta la próxima carga
    pedir().then((v) => { if (vivo) setR({ clave, v }) }, () => {})
    return () => { vivo = false }
  }, [clave, version]) // eslint-disable-line react-hooks/exhaustive-deps
  return r && r.clave === clave ? r.v : null
}

/** Todos los discos, en el orden de la grilla (null: todavía en camino). */
export function useDiscos({ tracks, big, version }: DeDonde): DiscoEnLista[] | null {
  const cerca = useMemo(() => (big ? null : listaDeDiscos(tracks)), [big, tracks])
  const lejos = useLejos(big ? 'discos' : null, version, () => window.paila.tableDiscos())
  return big ? lejos : cerca
}

/** Todos los artistas, por nombre (null: todavía en camino). */
export function useArtistas({ tracks, big, version }: DeDonde): ArtistaEnLista[] | null {
  const cerca = useMemo(() => (big ? null : listaDeArtistas(tracks)), [big, tracks])
  const lejos = useLejos(big ? 'artistas' : null, version, () => window.paila.tableArtistas())
  return big ? lejos : cerca
}

/** Un disco o un artista con sus temas (null: todavía en camino, o nada pedido). */
export function usePagina(p: PedidoPagina | null, { tracks, big, version }: DeDonde): Pagina | null {
  const cerca = useMemo(() => (p && !big ? paginaDe(tracks, p) : null), [p, big, tracks])
  const lejos = useLejos(p && big ? JSON.stringify(p) : null, version, () => window.paila.tablePagina(p!))
  return big ? lejos : cerca
}
