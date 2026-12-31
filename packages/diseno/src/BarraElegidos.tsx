// La barra de abajo cuando hay temas elegidos: cuántos, el dato que importa (cuánto tarda, cuánto ocupa), si hay elegidos que no están a la
// vista, y lo que se puede hacer con ellos. La misma en PAILA (Temas, una playlist, un disco, Grilla y Pendrive y celular) y en
// NAPIA (Buscar): cada pantalla pone sus botones. Los estilos, en elegir.css.
import { useEffect, useRef, type ReactNode } from 'react'
import { Boton } from './Boton'
import { cant, num, textos } from '@paila/shared/idioma'

const T = textos({
  elegidos: { es: (k: number) => cant(k, 'tema elegido', 'temas elegidos'), en: (k: number) => `${cant(k, 'track', 'tracks')} selected` },
  ocultos: { es: (k: number) => (k === 1 ? '1 no se ve acá' : `${num(k)} no se ven acá`), en: (k: number) => (k === 1 ? "1 isn't in view" : `${num(k)} aren't in view`) },
  soltar: { es: 'Soltar', en: 'Clear' },
  soltarTip: { es: 'Soltar todo lo elegido (Esc)', en: 'Clear the whole selection (Esc)' },
})

/** `soltar`: cómo se llama soltar todo, si no es «Soltar». `titulo`: qué decir en vez de «N temas elegidos» (cuando no salen de las casillas). `onSoltar`: sin esto no hay nada para soltar. */
export function BarraElegidos({ cuantos, ocultos = 0, titulo, dato, soltar: palabra, onSoltar, children }: { cuantos: number; soltar?: string; ocultos?: number; titulo?: string; dato?: ReactNode; onSoltar?: () => void; children: ReactNode }) {
  const soltar = useRef(onSoltar)
  soltar.current = onSoltar
  // Esc cierra primero lo que esté encima (la ficha, un menú, una ventana); si no hay nada, suelta lo elegido
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('aside.detail, .modal-back, .menu-tema, .player-pop, .pl-menu')) return
      if ((e.target as HTMLElement | null)?.closest?.('input:not([type="checkbox"]), textarea, select')) return
      soltar.current?.()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  return (
    <div className="barra-elegidos">
      <div className="barra-elegidos-que" role="status">
        <b>{titulo ?? T.elegidos(cuantos)}</b>
        <span className="muted">{dato}{dato && ocultos ? ' · ' : ''}{ocultos ? T.ocultos(ocultos) : ''}</span>
      </div>
      <div className="barra-elegidos-botones">{children}{onSoltar && <Boton variant="ghost" onClick={onSoltar} title={T.soltarTip}>{palabra ?? T.soltar}</Boton>}</div>
    </div>
  )
}
