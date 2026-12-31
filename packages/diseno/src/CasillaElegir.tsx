// La casilla de un tema para elegirlo, igual en las dos apps: en la tabla de temas, en un disco, arriba de la lista (todos los
// que se ven) y en Buscar de NAPIA. Ocupa toda su
// celda: no hay que apuntarle. Con Mayús, el tramo desde el último tocado (@paila/shared/elegidos). Los estilos, en elegir.css.
import { useEffect, useRef } from 'react'

export function CasillaElegir({ si, algunos = false, nombre, conTab, onTocar }: { si: boolean; /** Algunos de los que se ven (la de arriba). */ algunos?: boolean; nombre: string; /** Se llega con Tab (en una tabla que se recorre con las flechas, no). */ conTab?: boolean; onTocar: (tramo: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = algunos }, [algunos])
  return (
    <input ref={ref} type="checkbox" className="elegir" checked={si} title={nombre} aria-label={nombre} tabIndex={conTab ? undefined : -1} onChange={() => {}}
      onClick={(e) => { e.stopPropagation(); onTocar(e.shiftKey) }} onDoubleClick={(e) => e.stopPropagation()} />
  )
}
