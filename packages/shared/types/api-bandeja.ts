// Elegir tema por tema en un disco de la Bandeja (core/inbox-elegidos.ts): qué pasaría con cada uno que se reemplaza, y qué pasó.
import type { PlaylistDeNapiaApi } from '../napia-playlist'

/** Cómo quedaría el tema con la copia que llegó, por su calidad (core/better.ts). */
export type ComoQueda = 'mejor' | 'igual' | 'peor' | 'no-se-sabe'
interface Copia { ext: string; kbps: number | null; grade: string | null }

export interface ElegidoPlan {
  path: string; name: string
  /** El tema tuyo que se cambia: dónde está hoy y cómo queda. */
  fileId: number; rel: string; newRel: string; title: string | null
  tuya: Copia | null; nueva: Copia | null
  como: ComoQueda
  /** Por qué, si PAILA vio algo (dañado, hecho de uno como el tuyo…): pocas palabras, para el renglón. */
  motivo: string | null
  /** Se parecen, pero PAILA no está segura de que sean el mismo tema. */
  otroTema: boolean
  inRekordbox: boolean
  /** Por qué ese no se puede cambiar (null: se puede). */
  noVa: string | null
  /** Cómo estaban los dos archivos al mirarlos: si al confirmar no es la misma, ese no se toca. */
  huella: string
}
/** `cancelado`: la persona lo frenó; `sinHacer`: cuántos quedaron sin tocar. */
export interface ResultadoElegidos { hechos: number; failed: { name: string; error: string }[]; cancelado?: boolean; sinHacer?: number }

/** Con la playlist que pidió NAPIA: sus temas esperan en la Bandeja. */
export interface BandejaApi extends PlaylistDeNapiaApi {
  /** Qué pasaría al reemplazar los tuyos por estos archivos de la Bandeja. No toca nada. */
  elegidosPlan(paths: string[]): Promise<ElegidoPlan[]>
  /** Cambia los de ese plan que siguen igual. Queda en el Historial y se deshace. */
  elegidosCambiar(plan: ElegidoPlan[]): Promise<ResultadoElegidos>
}
