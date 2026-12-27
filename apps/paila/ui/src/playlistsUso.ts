// Qué playlists fijaste en el costado y cuáles usaste último (abiertas, recién hechas o con temas soltados). El costado muestra solo las
// fijadas; las últimas usadas van primero en la pantalla Playlists, en «Agregar a una playlist…» y en Escuchando. Se acuerda en este
// equipo (localStorage).
import { useCallback, useEffect, useRef, useState } from 'react'
import { tr } from '@paila/shared/idioma'
import type { PlaylistNode } from '@paila/shared/types'

const FIJADAS = 'paila.pl.fijadas', RECIENTES = 'paila.pl.recientes'

const leer = (k: string): number[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : [] } catch { return [] } }
const guardar = (k: string, v: number[]) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }

/** Las del costado: las fijadas, en el orden en que se fijaron; solo las que siguen existiendo (una carpeta no se fija). */
export function fijadasDelCostado(fijadas: number[], nodos: PlaylistNode[]): number[] {
  const hay = new Set(nodos.filter((x) => x.kind !== 'folder').map((x) => x.id))
  return fijadas.filter((id, i) => hay.has(id) && fijadas.indexOf(id) === i)
}

/** Cómo se dice fijar o soltar una: en la página de una playlist, en la pantalla con todas y en el costado. */
const FIJAR = tr({ es: 'Fijar en el costado', en: 'Pin to the sidebar' }), SOLTAR = tr({ es: 'Sacar del costado', en: 'Remove from the sidebar' })
export const diceFijar = (fija: boolean) => (fija ? SOLTAR : FIJAR)

export function usePlaylistsUso(nodos: PlaylistNode[]) {
  const [fijadas, setFijadas] = useState(() => leer(FIJADAS))
  const [recientes, setRecientes] = useState(() => leer(RECIENTES))
  /** Anota que se usó (primero en la lista de recientes). */
  const usada = useCallback((id: number) => setRecientes((r) => { if (r[0] === id) return r; const v = [id, ...r.filter((x) => x !== id)].slice(0, 20); guardar(RECIENTES, v); return v }), [])
  const fijar = useCallback((id: number) => setFijadas((f) => { const v = f.includes(id) ? f.filter((x) => x !== id) : [...f, id]; guardar(FIJADAS, v); return v }), [])
  // una recién hecha (acá, con «Traer una lista» o importada) queda entre las últimas usadas
  const conocidas = useRef<Set<number> | null>(null)
  useEffect(() => {
    const antes = conocidas.current, ids = nodos.filter((x) => x.kind !== 'folder').map((x) => x.id)
    conocidas.current = ids.length || antes ? new Set(ids) : null
    if (antes) for (const id of ids.filter((x) => !antes.has(x)).slice(-3)) usada(id)
  }, [nodos, usada])
  return { fijadas, recientes, usada, fijar }
}
