// La columna de partes a la izquierda de una pantalla: las categorías de Configuración. Son una sola parada del Tab y adentro se camina con
// las flechas, como el costado (barraTeclado.ts). Con poco ancho (la ficha abierta en una notebook) pasa a ser unos renglones de botones
// arriba de la pantalla (styles/ventana.css).
import { useEffect, useRef } from 'react'
import { Icon, type IconName } from './icons'
import { useFlechasBarra } from './barraTeclado'

export interface ParteColumna { id: string; label: string; help?: string; icon?: IconName; on: boolean; abrir: () => void }

/** `partes`: los tramos, separados por una raya. */
export function Columna({ titulo, partes }: { titulo: string; partes: ParteColumna[][] }) {
  const caja = useRef<HTMLDivElement>(null)
  useFlechasBarra(caja)
  // la parte abierta queda a la vista (en la tira de arriba, la última puede estar corrida)
  const abierta = partes.flat().find((p) => p.on)?.id
  useEffect(() => { caja.current?.querySelector<HTMLElement>('.parte.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [abierta])
  return (
    <aside className="columna">
      <nav className="columna-caja" aria-label={titulo}>
        <h2 className="columna-titulo">{titulo}</h2>
        <div className="columna-lista" ref={caja}>
          {partes.map((tramo, i) => (
            <div key={i} className="columna-tramo">
              {tramo.map((p) => (
                <button key={p.id} type="button" data-parte={p.id} className={`parte${p.on ? ' on' : ''}`} title={p.help} aria-current={p.on ? 'page' : undefined} onClick={p.abrir}>
                  {p.icon && <Icon name={p.icon} size={16} />}<span className="parte-nombre">{p.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </nav>
    </aside>
  )
}
