// De dónde salen los temas para elegir en una pantalla que hace algo con ellos (Grilla, Pendrive y celular): los que no tienen grilla,
// una playlist, un disco, toda la música o los que ya se eligieron en otra pantalla. Trae la lista a la vista (la misma tabla de Temas) y lo elegido, que son de esa pantalla.
// Al pedir una playlist o un disco (o toda la música, para copiarla) quedan elegidos todos sus temas; con lo demás, nada, y lo que ya estaba tildado sigue.
import { useState } from 'react'
import { TODA_LA_MUSICA, type CollectionKind } from '@paila/shared/types'
import type { DeDonde } from './useDiscos'
import { useElegidos } from './useElegidos'
import { useTableView } from './useTableView'

export type Fuente =
  | { tipo: 'sin-grilla' } | { tipo: 'sueltos' } | { tipo: 'todos' }
  | { tipo: 'playlist'; id: number; nombre: string; ids: number[] }
  | { tipo: 'disco' | 'toda'; id: number; nombre: string; ids: number[] }
  /** Los que se eligieron en otra pantalla: se ven solo esos. */ | { tipo: 'estos'; ids: number[] }

/** `clases`: qué colecciones se ofrecen cuando no es una playlist ni un disco. `busca`: lo escrito en el buscador de arriba. */
export function useElegidor(lib: DeDonde, o: { inicial: 'sin-grilla' | 'sueltos'; clases: CollectionKind[]; busca: string }) {
  const [fuente, setFuente] = useState<Fuente>({ tipo: o.inicial })
  const vista = useTableView(lib, 'ids' in fuente ? fuente.ids : null, { clases: o.clases, problem: fuente.tipo === 'sin-grilla' ? 'no_grid' : null, query: o.busca })
  const elegidos = useElegidos(vista.rows.ids, lib.version)
  /** El tema donde quedaron las flechas. */
  const [mirado, setMirado] = useState<number | null>(null)
  const lista = (f: Fuente & { ids: number[] }) => { setFuente(f); vista.setSort({ key: 'order', dir: 1 }); elegidos.elegirSolo(f.ids) }
  return {
    fuente, vista, elegidos, mirado,
    mirar: (id: number) => { setMirado(id); if (!elegidos.cuantos) elegidos.anclar(id) },
    poner: (tipo: 'sin-grilla' | 'sueltos' | 'todos') => { setFuente({ tipo }); vista.setSort((s) => (s.key === 'order' ? { key: 'artist', dir: 1 } : s)) },
    playlist: async (id: number, nombre: string) => lista({ tipo: 'playlist', id, nombre, ids: await window.paila.playlistTracks(id) }),
    estos: (ids: number[]) => lista({ tipo: 'estos', ids }),
    toda: async (nombre: string) => lista({ tipo: 'toda', id: TODA_LA_MUSICA, nombre, ids: await window.paila.playlistTracks(TODA_LA_MUSICA) }),
    disco: (d: { id: number; titulo: string; ids: number[] }) => lista({ tipo: 'disco', id: d.id, nombre: d.titulo, ids: d.ids }),
  }
}
export type UsoElegidor = ReturnType<typeof useElegidor>
