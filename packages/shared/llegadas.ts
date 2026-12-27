// Lo que llegó a la Bandeja, contado: una sola cuenta para la Bandeja (Inbox.tsx), Sonido (ipc/sonido.ts) y el Inicio. Las copias mejores
// se cuentan por tema tuyo, no por archivo: si llegaron dos para el mismo, va una sola (core/inboxflow.ts, `plan`). Puro.
import type { InboxResult } from './types'

export interface CuentaLlegadas {
  /** Temas tuyos con una copia mejor (van a lo que vas a aplicar) y cuántos archivos son. */
  mejores: number; archivosMejores: number
  /** Temas que no tenías. */
  nuevos: number
  noSirven: number; mirar: number; error: number
}

/** Un tema que no tenías (te faltaba, o PAILA no lo conocía). */
export const esNuevo = (r: Pick<InboxResult, 'decision'>) => r.decision === 'falta' || r.decision === 'sin-pareja'

export function cuentaLlegadas(rs: Pick<InboxResult, 'decision' | 'match'>[]): CuentaLlegadas {
  const de = (d: InboxResult['decision']) => rs.filter((r) => r.decision === d)
  const mejores = de('reemplazar').filter((r) => r.match)
  return { mejores: new Set(mejores.map((r) => r.match!.fileId)).size, archivosMejores: mejores.length, nuevos: rs.filter(esNuevo).length,
    noSirven: de('no-sirve').length, mirar: de('mirar').length, error: de('error').length }
}
