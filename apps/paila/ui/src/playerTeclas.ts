// Los atajos de teclado del reproductor (Player.tsx): espacio, siguiente/anterior, volumen, adelantar, aleatorio, repetir,
// silencio, la cola (Q, E, Mayús + E) y Esc. No se activan mientras se escribe en un campo. Esc cierra primero lo que esté
// abierto arriba (el menú de un tema, una ventana, la cola o la salida) y recién después vuelve de Escuchando.
import { useEffect } from 'react'
import { escribiendo, espacioEsDelControl } from '@paila/shared/teclas'

export interface TeclasReproductor {
  selected: number | null; suena: () => number | null
  onPlaySelected: () => void; toggle: () => void; goNext: (manual: boolean) => void; goBack: () => void
  volumen: (delta: number) => void; seekBy: (s: number) => void
  aleatorio: () => void; repetir: () => void; silencio: () => void
  cola: () => void; onEnqueueSelected: (where: 'next' | 'end') => void
  /** Hay un recuadro del reproductor abierto (la cola o la salida): Esc lo cierra. */
  panel: boolean; cerrarPanel: () => void
  expanded?: boolean; onExpand?: (open: boolean) => void
}

/** ¿Hay algo encima que se lleva el Esc (una ventana o el menú de un tema)? */
const otroSeLlevaEsc = () => !!document.querySelector('.modal-back, .menu-tema')

export function useTeclasReproductor(t: TeclasReproductor) {
  const { selected, toggle, goNext, goBack, onPlaySelected, onEnqueueSelected, expanded, onExpand, panel } = t
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (otroSeLlevaEsc()) return
        if (panel) t.cerrarPanel()
        else if (expanded) onExpand?.(false)
        return
      }
      if (escribiendo(e.target)) return
      const ctrl = e.ctrlKey || e.metaKey
      const plain = !ctrl && !e.altKey
      const k = e.key
      const act = (fn: () => void) => { e.preventDefault(); fn() }
      if (e.code === 'Space' && !ctrl && !e.altKey) { if (espacioEsDelControl(e.target)) return; act(() => { if (selected && selected !== t.suena() && !(expanded && t.suena() != null)) onPlaySelected(); else toggle() }); return } // en Escuchando pausa lo que suena: lo elegido en la tabla no está a la vista
      if (ctrl && !e.shiftKey && k === 'ArrowRight') return act(() => goNext(true))
      if (ctrl && !e.shiftKey && k === 'ArrowLeft') return act(goBack)
      if (ctrl && k === 'ArrowUp') return act(() => t.volumen(0.05))
      if (ctrl && k === 'ArrowDown') return act(() => t.volumen(-0.05))
      if (e.shiftKey && !ctrl && k === 'ArrowRight') return act(() => t.seekBy(10))
      if (e.shiftKey && !ctrl && k === 'ArrowLeft') return act(() => t.seekBy(-10))
      if (!plain && !(e.shiftKey && !ctrl && !e.altKey)) return
      const low = k.toLowerCase()
      if (low === 's' && !e.shiftKey) act(t.aleatorio)
      else if (low === 'r' && !e.shiftKey) act(t.repetir)
      else if (low === 'm' && !e.shiftKey) act(t.silencio)
      else if (low === 'q' && !e.shiftKey) act(t.cola)
      else if (low === 'e') act(() => onEnqueueSelected(e.shiftKey ? 'next' : 'end'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, toggle, goNext, goBack, onPlaySelected, onEnqueueSelected, expanded, onExpand, panel]) // eslint-disable-line react-hooks/exhaustive-deps -- el resto son funciones que leen refs o setters
}
