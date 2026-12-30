// La casilla de un tema para elegirlo, igual en la tabla de temas, en un disco y arriba de la lista (todos los que se ven). Ocupa toda su
// celda: no hay que apuntarle. Con Mayús, el tramo desde el último tocado (elegidos.ts).
import { useEffect, useRef } from 'react'

export default function Casilla({ si, algunos = false, nombre, onTocar }: { si: boolean; /** Algunos de los que se ven (la de arriba). */ algunos?: boolean; nombre: string; onTocar: (tramo: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = algunos }, [algunos])
  return (
    <input ref={ref} type="checkbox" className="elegir" checked={si} title={nombre} aria-label={nombre} tabIndex={-1} onChange={() => {}}
      onClick={(e) => { e.stopPropagation(); onTocar(e.shiftKey) }} onDoubleClick={(e) => e.stopPropagation()} />
  )
}
