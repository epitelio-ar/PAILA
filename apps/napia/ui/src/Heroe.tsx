// El recuadro grande de arriba de Bajando (NAPIA): qué pasa con la bajada, con una sola cuenta («Llegaron 3 de 12»), la barra y lo que se
// puede hacer. El mismo para lo que espera, lo que baja, lo que se paró y lo que terminó.
import type { ReactNode } from 'react'
import { Barra } from '@paila/diseno'

interface Props {
  titulo: string
  /** El renglón de abajo del título. */
  sub?: ReactNode
  /** 0 a 100; null: anda, sin saber cuánto. Sin valor: sin barra. */
  barra?: number | null
  /** Abajo del texto: preguntas y botones. */
  children?: ReactNode
  /** A la derecha: el botón solo, o el dibujo de cómo queda. */
  derecha?: ReactNode
}

export default function Heroe({ titulo, sub, barra, children, derecha }: Props) {
  return (
    <section className="heroe">
      <div className="heroe-que">
        <h1 className="titulo" role="status">{titulo}</h1>
        {sub && <p className="heroe-sub">{sub}</p>}
        {barra !== undefined && <Barra value={barra} />}
        {children}
      </div>
      {derecha && <div className="heroe-derecha">{derecha}</div>}
    </section>
  )
}
