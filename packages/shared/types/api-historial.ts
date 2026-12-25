// Los pedidos del deshacer encadenado y de "Volver a como estaba" (MASTERPLAN-5, etapa 4; core/history-cadena.ts), y los del aviso de lo que
// quedó a medias (core/recovery.ts). Aparte para que api.ts no crezca. Deshacer una sola tanda sigue siendo `historyUndo` (api.ts): si tiene cadena, no se hace y lo dice.
import type { HistoryKind, HistoryPunto, HistoryUndoResult, RecoveryReport } from './history'

export interface HistorialApi {
  /** Deshace la tanda y antes lo que vino después y la toca (su `cadena`), de lo más nuevo a lo más viejo, de una. */
  historyUndoCadena(kind: HistoryKind, id: number): Promise<HistoryUndoResult>
  /** Los puntos de "Volver a como estaba": uno por cada Aplicar, con todo lo que deshace. */
  historyPuntos(): Promise<HistoryPunto[]>
  /** Vuelve a como estaba antes de ese Aplicar: lo deshace a él y todo lo que tocó archivos después. */
  historyVolver(tanda: number): Promise<HistoryUndoResult>
  /** Lo que se encontró a medias al abrir (si la vez anterior PAILA se cortó) y qué se hizo. */
  recovery(): Promise<RecoveryReport>
  /** «Entendido»: no volver a mostrar esos, que son los que la persona vio. */
  recoverySeen(ids: number[]): Promise<RecoveryReport>
  /** «Dejar para revisar»: no probar más con ese, sin tocar ningún archivo. */
  recoveryLeave(id: number): Promise<RecoveryReport>
  /** «Probar de nuevo»: prueba ya lo que quedó a medias y no se pudo terminar. */
  recoveryRetry(): Promise<RecoveryReport>
  /** Volvió un disco con algo a medias y PAILA lo resolvió con la app abierta (`resolved` = cuántas cosas). */
  onRecovery(cb: (report: RecoveryReport, resolved: number) => void): () => void
}
