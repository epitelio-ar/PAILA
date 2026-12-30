// Lo que se toca en Temas, una playlist y un disco: el tema que se mira (su ficha, al costado) y los elegidos con su casilla, Ctrl o Mayús
// (useElegidos.ts). Son dos cosas: mirar un tema no suelta los elegidos, ni buscar, ordenar o cambiar de pantalla.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Track } from '@paila/shared/types'
import type { TableRows } from './useBigTable'
import { useElegidosEn, useLoElegido } from './useElegidos'

/** `rows`: los temas en el orden en que se ven (Mayús elige un tramo de esa lista). `version`: sube cuando se recargan los temas. */
export function useSelection(rows: TableRows, version: number) {
  const [selected, setSelected] = useState<number | null>(null)
  const elegidos = useElegidosEn(useLoElegido(version), rows.ids), { ids, lista, sumar, anclar } = elegidos
  // editar juntos los datos de varios, al costado: los elegidos (se van sumando al tildar) u otros (el menú del tema, desde otra lista)
  const [editando, setEditando] = useState<'elegidos' | number[] | null>(null)
  const editarIds = useMemo(() => (editando === 'elegidos' ? lista : editando ?? []), [editando, lista])
  useEffect(() => { if (editando === 'elegidos' && !lista.length) setEditando(null) }, [editando, lista])

  // Esc cierra lo del costado, igual que su ✕ (figuraba en la lista de atajos y no hacía nada); los elegidos los suelta su barra
  // (BarraElegidos.tsx) cuando no hay nada al costado. No si hay una ventana abierta encima (Esc es de ella) ni si estás escribiendo en un campo (ahí Esc cancela lo que escribías).
  const juntos = useRef(false)
  juntos.current = editando != null
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // con el menú de un tema, la cola o la salida abiertos, Esc cierra eso primero (la ficha queda)
      if (e.key !== 'Escape' || e.defaultPrevented || !document.querySelector('aside.detail') || document.querySelector('.modal-back, .menu-tema, .player-pop, .pl-menu')) return
      if ((e.target as HTMLElement | null)?.closest?.('input:not([type="checkbox"]), textarea, select, [contenteditable="true"]')) return
      if (juntos.current) setEditando(null); else setSelected(null)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  /** Mirar un tema: su ficha, al costado. */
  const mirar = useCallback((id: number) => { setSelected(id); setEditando(null); anclar(id) }, [anclar])
  /** Tildar: con Ctrl, el que se está mirando también entra (como en el Explorador). */
  const elegir = (id: number, mod: { ctrl: boolean; shift: boolean }, en = elegidos) => {
    if (mod.ctrl && !ids.size && selected != null && selected !== id) sumar([selected])
    en.tocar(id, mod.shift)
  }

  // En una biblioteca grande pueden no estar todos todavía: se piden, y mientras tanto `editar` es null (cargando).
  const editar = useMemo<Track[] | null>(() => {
    const out: Track[] = []
    for (const id of editarIds) { const t = rows.get(id); if (!t) return null; out.push(t) }
    return out
  }, [editarIds, rows.tick, rows])
  useEffect(() => { if (!editar) rows.need(editarIds) }, [editar, editarIds, rows])

  /** Lo que se arrastra (o con lo que se abre el menú) desde un tema: los elegidos si es uno de ellos, si no ese solo. */
  const dragIds = (id: number) => (ids.has(id) ? lista : [id])

  return {
    selected, setSelected, elegidos, mirar, elegir, dragIds,
    /** Los que se editan juntos (null: se están pidiendo) y cuántos son; 0 = nada para editar juntos. */ editar, cuantosEditar: editarIds.length,
    editarJuntos: (xs: number[]) => setEditando(xs.length === ids.size && xs.every((id) => ids.has(id)) ? 'elegidos' : xs), cerrarEditar: () => setEditando(null),
  }
}
export type UsoSeleccion = ReturnType<typeof useSelection>

/** El panel del tema sigue lo que suena si estaba mostrando lo que sonaba antes: tocar un tema de «lo que sigue» lo hacía sonar pero el panel se quedaba con el anterior (prueba de la persona 2, 1/11). Si elegiste otro tema a propósito, no se toca. */
export function useSigueLoQueSuena(playingId: number | null, selected: number | null, setSelected: (id: number) => void) {
  const sonaba = useRef<number | null>(null)
  useEffect(() => {
    if (playingId != null && sonaba.current != null && selected === sonaba.current) setSelected(playingId)
    sonaba.current = playingId
  }, [playingId]) // eslint-disable-line react-hooks/exhaustive-deps
}
