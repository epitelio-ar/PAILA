// Organizar carpetas: ¿lo que muestra la vista previa es lo que ya está en la lista para aplicar? Se comparan los destinos tema
// por tema, no la cantidad: con otra regla se mueven los mismos temas a otros lugares y la pantalla decía «ya está» igual.
// Y se mira aparte lo que la barra de arriba va a aplicar (lo elegido) de lo que «Ordenar todo» propuso sola: «ya está en lo que
// vas a aplicar» vale solo para lo primero (revisión de E200; `aplicaLaBarra`, aplicarOpciones.ts).
import type { PendingChange } from '@paila/shared/types'
import { aplicaLaBarra } from './aplicarOpciones'

type Move = { fileId: number; to: string }

/** `moves`: lo que sumaría el botón ahora. true = esa lista tiene exactamente esos temas yendo a esos lugares. */
export function yaSumado(pending: PendingChange[], moves: Move[]): boolean {
  const enLista = new Map(pending.filter((p) => p.field === 'mover' && !p.error).map((p) => [p.fileId, p.after]))
  return moves.length > 0 && enLista.size === moves.length && moves.every((m) => enLista.get(m.fileId) === m.to)
}

/** Los nombres y tags que cambian adónde va un tema (los que cuenta la vista previa: core/organizer-futuro.ts). */
const DE_LUGAR = new Set(['title', 'artist', 'albumArtist', 'album', 'track', 'year', 'genre', 'filename', 'extension'])

export interface MoverEnLista {
  /** Los temas para mover que la barra de arriba va a aplicar. */
  elegidos: number
  /** Los que propuso «Ordenar todo» sola: se aplican desde ahí, no con la barra de arriba. */
  deOrdenar: number
  /** Lo que muestra la vista previa, ¿ya está tal cual? 'elegido': en lo que aplica la barra; 'ordenar': solo en lo que propone Ordenar. */
  sumado: 'elegido' | 'ordenar' | null
  /** De lo elegido, cuántos van a otro lugar que el de la vista previa (o ya no se mueven): se sumaron con otra forma de carpetas. */
  otraForma: number
  /** Temas con un cambio de nombre que la barra va a escribir antes de mover (los que ya cuenta la vista previa). */
  nombres: number
}

/** Lo que Organizar dice de la lista: siempre contando como cuenta la barra de arriba. */
export function moverEnLista(pending: PendingChange[], moves: Move[]): MoverEnLista {
  const mover = pending.filter((p) => p.field === 'mover' && !p.error)
  const elegidos = mover.filter((p) => aplicaLaBarra(p)), deOrdenar = mover.filter((p) => !aplicaLaBarra(p))
  // con una parte elegida y otra de Ordenar no «ya está»: queda el botón, que al sumar los deja a todos elegidos
  const sumado = !deOrdenar.length && yaSumado(elegidos, moves) ? 'elegido' : !elegidos.length && yaSumado(deOrdenar, moves) ? 'ordenar' : null
  const nombres = new Set(pending.filter((p) => DE_LUGAR.has(p.field) && aplicaLaBarra(p)).map((p) => p.fileId)).size
  const lugar = new Map(moves.map((m) => [m.fileId, m.to]))
  return { elegidos: elegidos.length, deOrdenar: deOrdenar.length, sumado, otraForma: elegidos.filter((p) => lugar.get(p.fileId) !== p.after).length, nombres }
}
