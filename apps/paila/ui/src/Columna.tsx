// La columna de partes a la izquierda de una pantalla: en Arreglar, lo que hay para arreglar con su número; en Configuración, las
// categorías; en Llevar, los destinos. Las partes son una sola parada del Tab y adentro se camina con las flechas, como el costado (barraTeclado.ts); el
// botón de abajo es otra: es la acción principal y con las flechas no se encontraba.
// Con poco ancho (la ficha abierta en una notebook) pasa a ser unos renglones de botones arriba de la pantalla (styles/ventana.css).
import { useEffect, useRef, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'
import { useFlechasBarra } from './barraTeclado'
import { n } from './format'
import { textos } from '@paila/shared/idioma'

const T = textos({ mirando: { es: 'mirando…', en: 'checking…' }, falta: { es: 'en espera', en: 'waiting' } })

export interface ParteColumna {
  id: string; label: string; help?: string; icon?: IconName; on: boolean; abrir: () => void
  /** Su número; `lista`, una tilde; `espera`, que todavía no se sabe (y si PAILA lo está mirando). Sin nada, no se dice nada. */
  cuenta?: number | null; lista?: boolean; espera?: 'mirando' | 'falta'
}

/** `partes`: los tramos, separados por una raya. `pie`: lo que queda fijo abajo (el botón de aplicar). */
export function Columna({ titulo, partes, pie }: { titulo: string; partes: ParteColumna[][]; pie?: ReactNode }) {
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
                  {p.cuenta != null ? <span className="parte-n num">{n(p.cuenta)}</span> : p.lista ? <span className="parte-n lista"><Icon name="check" size={15} /></span> : p.espera ? <span className="parte-n espera">{p.espera === 'mirando' ? T.mirando : T.falta}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </div>
        {pie && <div className="columna-pie">{pie}</div>}
      </nav>
    </aside>
  )
}
