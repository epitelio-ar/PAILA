// Un menú colgado de su botón (Exportar la lista, las columnas de la tabla, el «⋯» de una playlist) entra siempre en lo que se ve de
// la pantalla: se abre abajo; si no entra, arriba; y si tampoco, del lado con más lugar y con su propia barra. Antes cada uno tenía
// su alto fijo y en una notebook las últimas opciones quedaban detrás del reproductor, sin forma de llegar (E161).
// El menú de un tema, que sale de una fila y flota sobre toda la ventana, tiene lo suyo: `lugarDelMenu` (MenuTema.tsx).
import { useLayoutEffect, type RefObject } from 'react'

interface Franja { top: number; bottom: number }
/** Entre el botón y el menú, y entre el menú y el borde de lo que se ve. */
const AIRE = 4

/** De qué lado del botón va y, si no entra entero, qué alto le queda. `zona`: lo que se ve de la pantalla. */
export function ladoDelMenu(alto: number, boton: Franja, zona: Franja): { arriba: boolean; maxHeight?: number } {
  const abajo = zona.bottom - boton.bottom - AIRE * 2, arriba = boton.top - zona.top - AIRE * 2
  if (alto <= abajo) return { arriba: false }
  if (alto <= arriba) return { arriba: true }
  return abajo >= arriba ? { arriba: false, maxHeight: Math.floor(abajo) } : { arriba: true, maxHeight: Math.floor(arriba) }
}

/** Cuánto hay que correrlo a la izquierda para que no se salga por la derecha, sin pasarse del borde izquierdo. */
export const correrlo = (menu: { left: number; right: number }, zona: { left: number; right: number }): number =>
  Math.round(Math.max(0, Math.min(menu.right + AIRE - zona.right, menu.left - zona.left - AIRE)))

/** Lo que se ve alrededor del menú: la ventana sin la zona del reproductor (`.main`) y sin lo que recorta cada caja que lo contiene. */
function zonaVisible(el: HTMLElement): Franja & { left: number; right: number } {
  let top = 0, bottom = window.innerHeight, left = 0, right = window.innerWidth
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!p.classList.contains('main') && getComputedStyle(p).overflowY === 'visible') continue
    const r = p.getBoundingClientRect()
    top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom); left = Math.max(left, r.left); right = Math.min(right, r.right)
  }
  return { top, bottom, left, right }
}

/** Para un menú `position: absolute` adentro de la caja de su botón: lo acomoda antes de que se vea, y si cambia lo de adentro o la ventana, o si baja la página. */
export function useMenuEntra(menu: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = menu.current, boton = el?.offsetParent
    if (!el || !boton) return
    const acomodar = () => {
      const donde = el.scrollTop
      // se mide como lo deja su CSS, sin lo que se le puso la vez anterior
      Object.assign(el.style, { top: '', bottom: '', maxHeight: '', overflowY: '', marginLeft: '' })
      const zona = zonaVisible(el), mide = el.getBoundingClientRect(), correr = correrlo(mide, zona)
      const { arriba, maxHeight } = ladoDelMenu(mide.height, boton.getBoundingClientRect(), zona)
      if (correr) el.style.marginLeft = `${-correr}px`
      if (arriba) Object.assign(el.style, { top: 'auto', bottom: `calc(100% + ${AIRE}px)` })
      if (maxHeight != null) Object.assign(el.style, { maxHeight: `${maxHeight}px`, overflowY: 'auto' })
      el.scrollTop = donde
    }
    acomodar()
    const alBajar = (e: Event) => { if (e.target !== el) acomodar() } // la barra propia del menú no lo mueve
    // lo de adentro que llega después (con qué se analiza la grilla) lo cambia sin volver a dibujar el menú
    const cambia = new MutationObserver(acomodar)
    cambia.observe(el, { childList: true, subtree: true })
    window.addEventListener('resize', acomodar); document.addEventListener('scroll', alBajar, true)
    return () => { cambia.disconnect(); window.removeEventListener('resize', acomodar); document.removeEventListener('scroll', alBajar, true) }
  })
}
