// Pantalla vacía: cuando todavía no hay nada para mostrar. Dice qué pasa y qué hacer; la mascota va solo acá y en los festejos.
// Y `Cargando`: la rueda con su frase, para lo que tarda en traer sus datos (nunca la rueda sola: no dice qué pasa).
import type { ReactNode } from 'react'
import { T } from './textos'

/** Mientras una pantalla o una lista trae sus datos. Sin texto propio dice «Cargando…». */
export function Cargando({ children }: { children?: ReactNode }) {
  return <div className="cargando" role="status"><span className="spinner mini" aria-hidden /><span>{children ?? T.cargando}</span></div>
}

export function PantallaVacia({ imagen, titulo, children, accion }: { imagen?: string; titulo: string; children?: ReactNode; accion?: ReactNode }) {
  return (
    <div className="empty-state">
      {imagen && <img src={imagen} alt="" />}
      <b>{titulo}</b>
      {children && <span style={{ maxWidth: 420 }}>{children}</span>}
      {accion}
    </div>
  )
}
