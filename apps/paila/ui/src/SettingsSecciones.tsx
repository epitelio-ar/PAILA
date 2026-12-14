// Una sección de Configuración que se pliega (Configuración era una página larga: «es re molesto bajar y encontrar las cosas»).
// Lleva el ancla del índice (`id`); el título es el del índice. Lo de adentro conserva su estado al plegar y al filtrar.
import type { ReactNode } from 'react'
import { Info } from '@paila/diseno'
import { ABIERTAS } from './cfg-filtro'

export function Seccion({ id, titulo, info, children }: { id: string; titulo: string; info?: string; children: ReactNode }) {
  return (
    <details className="cfg-sec" id={id} open={ABIERTAS.has(id)}>
      <summary><span className="cfg-sec-titulo">{titulo}</span>{info && <Info tip={info} />}</summary>
      <div className="cfg-cuerpo">{children}</div>
    </details>
  )
}
