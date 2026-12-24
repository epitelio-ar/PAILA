// Una lista larga que dibuja solo los renglones que se ven y unos pocos de más (con 100.000 renglones la pantalla sigue fluida):
// todos de la misma altura, dentro de una caja con su propia barra, tan alta como deje la ventana (y nunca menos de unos 8
// renglones). Cada renglón dice al lector de pantalla su lugar en el total (aria-posinset / aria-setsize), y la caja se puede
// bajar con el teclado (flechas, Re Pág, Av Pág). La usan las tres vistas de Compartidos.tsx. Sin medir (o en las pruebas sin
// ventana), dibuja los primeros 14.
import { useEffect, useRef, useState, type ReactNode } from 'react'

const DE_MAS = 8
const SIN_MEDIR = 14

export function ListaLarga({ cuantas, alto, fila, etiqueta }: { cuantas: number; alto: number; fila: (i: number) => ReactNode; etiqueta?: string }) {
  const [arriba, setArriba] = useState(0)
  const [visibles, setVisibles] = useState(SIN_MEDIR)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = caja.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const medir = () => { if (el.clientHeight) setVisibles(Math.ceil(el.clientHeight / alto)) }
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    medir()
    return () => ro.disconnect()
  }, [alto])
  const desde = Math.max(0, Math.floor(arriba / alto) - DE_MAS)
  const hasta = Math.min(cuantas, Math.ceil(arriba / alto) + visibles + DE_MAS)
  const filas: ReactNode[] = []
  for (let i = desde; i < hasta; i++) {
    filas.push(<div key={i} role="listitem" aria-posinset={i + 1} aria-setsize={cuantas} className="lista-larga-fila" style={{ top: i * alto, height: alto }}>{fila(i)}</div>)
  }
  return (
    <div ref={caja} className="lista-larga" role="list" aria-label={etiqueta} tabIndex={0}
      style={{ maxHeight: `min(${cuantas * alto}px, max(${8 * alto}px, calc(100vh - 220px)))` }} onScroll={(e) => setArriba(e.currentTarget.scrollTop)}>
      <div style={{ height: cuantas * alto, position: 'relative' }}>{filas}</div>
    </div>
  )
}
