// La cabecera de una lista de temas (Temas, una colección, una playlist) y de Discos: qué es, cuánto hay y, a la derecha, lo que se hace. Una sola
// para todas, así el título y los botones caen siempre en el mismo lugar.
import type { ReactNode } from 'react'

export default function CabeceraLista({ rotulo, titulo, sub, children }: { rotulo?: string; titulo: ReactNode; sub: ReactNode; children?: ReactNode }) {
  return (
    <header className="lista-cab cabecera-2">
      <div className="lista-cab-txt">
        {rotulo && <span className="rotulo">{rotulo}</span>}
        {typeof titulo === 'string' ? <h2>{titulo}</h2> : titulo}
        <div className="lista-sub muted num">{sub}</div>
      </div>
      {children && <div className="lista-cab-der">{children}</div>}
    </header>
  )
}
