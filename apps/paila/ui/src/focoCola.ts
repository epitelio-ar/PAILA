// El foco en la cola (PlayerQueue.tsx) con teclado: al sacar un tema va a la × del que queda en ese lugar, y al subirlo o bajarlo sigue
// con él. Antes se perdía, y el segundo Espacio pausaba la música en vez de sacar otro.
import { useEffect, useRef } from 'react'

type Boton = 'sacar' | 'subir' | 'bajar'
interface Con { querySelector(sel: string): unknown }
/** El botón que toma el foco: ese mismo en el renglón `i` (o en el último). Arriba de todo no se sube más: el de bajar, y al revés. */
export function botonDeLaCola<B extends { disabled: boolean }>(filas: ArrayLike<Con>, i: number, cual: Boton): B | null {
  const fila = filas[Math.min(i, filas.length - 1)], de = (b: Boton) => (fila?.querySelector(`[data-b="${b}"]`) ?? null) as B | null
  const b = de(cual)
  return b && !b.disabled ? b : cual === 'sacar' ? null : de(cual === 'subir' ? 'bajar' : 'subir')
}

/** `caja`: lo que tiene los renglones. `y(i, cual, hacer)`: hace y, dibujado de nuevo, deja el foco en ese botón del renglón `i`. */
export function useFocoCola() {
  const caja = useRef<HTMLDivElement>(null), pedido = useRef<{ i: number; cual: Boton } | null>(null)
  useEffect(() => {
    const p = pedido.current
    if (!p || !caja.current) return
    pedido.current = null
    const b = botonDeLaCola<HTMLButtonElement>(caja.current.querySelectorAll('.pq-row'), p.i, p.cual)
    ;(b ?? caja.current).focus()
  })
  return { caja, y: (i: number, cual: Boton, hacer: () => void) => () => { pedido.current = { i, cual }; hacer() } }
}
