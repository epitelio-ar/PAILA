// La ficha de un tema desde cualquier pantalla (el autor, 08/12: «paila no deja editar o entrar a la ficha de los temas cuando estás
// trabajando duplicados»). El mismo gesto en todas: un clic en el nombre del tema abre su ficha al costado, la misma de la biblioteca,
// con la edición de los tags, sin salir de la pantalla en la que estás. App.tsx escucha el pedido (useAbrirFicha).
// Cada pantalla que muestra temas usa <TemaFicha>: tests/ficha-en-todas.test.ts falla si una nueva se olvida.
import { useEffect, useRef, type ReactNode } from 'react'
import { textos } from '@paila/shared/idioma'
import { DEJA_DOBLE } from '@paila/diseno'
import { abrirMenuTema } from './pedidosTema'

const T = textos({
  verFicha: { es: 'Clic: ver y editar la ficha del tema · Clic derecho: reproducir, la cola y más', en: 'Click: see and edit the track details · Right-click: play, queue and more' },
})
const EVENTO = 'paila:ficha'

/** Abre la ficha del tema al costado, en la pantalla en la que estás. */
export const abrirFicha = (id: number) => window.dispatchEvent(new CustomEvent<number>(EVENTO, { detail: id }))

/** Lo usa App.tsx: qué hacer cuando una pantalla pide la ficha de un tema. */
export function useAbrirFicha(alPedir: (id: number) => void) {
  const f = useRef(alPedir)
  f.current = alPedir
  useEffect(() => {
    const h = (e: Event) => { const id = (e as CustomEvent<number>).detail; if (typeof id === 'number') f.current(id) }
    window.addEventListener(EVENTO, h)
    return () => window.removeEventListener(EVENTO, h)
  }, [])
}

/**
 * El nombre de un tema que abre su ficha con un clic. Sin `id` (un archivo que todavía no está en tu Música, uno de la papelera)
 * es texto común. `title`: lo que se muestra al pasar el mouse (la ruta, por ejemplo); se le suma el "Clic: ver y editar".
 */
export function TemaFicha({ id, children, className, title }: { id: number | null | undefined; children: ReactNode; className?: string; title?: string }) {
  if (id == null) return <span className={className} title={title}>{children}</span>
  return (
    <button type="button" {...DEJA_DOBLE} className={`tema-ficha ${className ?? ''}`} title={title ? `${title}\n${T.verFicha}` : T.verFicha}
      onClick={(e) => { e.stopPropagation(); abrirFicha(id) }}
      // el clic derecho abre el mismo menú del tema que en Tu música (que suene, la cola, el disco, una playlist…: MenuTema.tsx)
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids: [id], desde: 'pantalla', de: e.currentTarget }) }}>{children}</button>
  )
}
