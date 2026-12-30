// El botón «⋯» con lo que no está a la vista de una pantalla (la página de un disco, Temas, una playlist): una sola manera de abrir,
// recorrer con las flechas y cerrar (un clic afuera, Esc o elegir algo). El menú de un tema es otro: MenuTema.tsx.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Boton } from '@paila/diseno'
import { useMenuEntra } from './menuEntra'

/** `children` recibe cómo cerrarlo: lo que se elige lo llama; una casilla o una pregunta lo dejan abierto. */
export default function MenuMas({ tip, clase, cara, pedido, children }: { tip: string; clase?: string; /** Otro botón en vez del «⋯». */ cara?: { clase: string; texto: ReactNode }; /** Cada vez que sube, se abre (otro botón de la pantalla lleva acá). */ pedido?: number; children: (cerrar: () => void) => ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null)
  const cerrar = () => setAbierto(false)
  useEffect(() => { if (pedido) setAbierto(true) }, [pedido])
  useEffect(() => {
    if (!abierto) return
    const clic = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) cerrar() }
    document.addEventListener('mousedown', clic)
    return () => document.removeEventListener('mousedown', clic)
  }, [abierto])
  const tecla = (e: KeyboardEvent) => {
    if (!abierto) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); caja.current?.querySelector<HTMLElement>('button')?.focus(); return }
    const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!paso || (e.target as HTMLElement).matches('input:not([type="checkbox"], [type="search"]), select')) return
    e.preventDefault(); e.stopPropagation()
    const cosas = [...caja.current!.querySelectorAll<HTMLElement>('.pl-menu :is(button, input, select):not(:disabled)')], i = cosas.indexOf(document.activeElement as HTMLElement)
    cosas[i < 0 ? (paso > 0 ? 0 : cosas.length - 1) : (i + paso + cosas.length) % cosas.length]?.focus()
  }
  return (
    <span className="menu-mas" ref={caja} onKeyDown={tecla}>
      {cara ? <button type="button" className={cara.clase} onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} aria-haspopup="menu">{cara.texto}</button>
        : <Boton variant="ghost" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto} aria-haspopup="menu" title={tip} aria-label={tip}>⋯</Boton>}
      {abierto && <Abierto clase={clase}>{children(cerrar)}</Abierto>}
    </span>
  )
}

function Abierto({ clase, children }: { clase?: string; children: ReactNode }) {
  const menu = useRef<HTMLDivElement>(null)
  useMenuEntra(menu)
  return <div className={`pl-menu${clase ? ` ${clase}` : ''}`} ref={menu}>{children}</div>
}
