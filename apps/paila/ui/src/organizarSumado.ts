// Organizar carpetas: ¿lo que muestra la vista previa es lo que ya está en la lista para aplicar? Se comparan los destinos tema
// por tema, no la cantidad: con otra regla se mueven los mismos temas a otros lugares y la pantalla decía «ya está» igual.
import type { PendingChange } from '@paila/shared/types'

/** `moves`: lo que sumaría el botón ahora. true = la lista ya tiene exactamente esos temas yendo a esos lugares. */
export function yaSumado(pending: PendingChange[], moves: { fileId: number; to: string }[]): boolean {
  const enLista = new Map(pending.filter((p) => p.field === 'mover' && !p.error).map((p) => [p.fileId, p.after]))
  return moves.length > 0 && enLista.size === moves.length && moves.every((m) => enLista.get(m.fileId) === m.to)
}
