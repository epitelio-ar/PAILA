// NAPIA: lo que necesita el control de calidad (control.ts) de quien baja la lista (apps/napia/electron/ipc.ts): las carpetas, la calidad
// pedida, con qué se revisa cada archivo, tu copia de cada tema y a quién avisarle lo que pasó con cada usuario.
import type { CopiaTuya, TrackProgress, Pedido as PedidoCalidad } from '@paila/shared/napia'
import type { Revision } from './calidad'
import type { Hecho } from './fama'

export interface ControlOpciones {
  /** La carpeta de trabajo de sockseek y la de la lista. */
  trabajo: string
  carpeta: string
  calidad: PedidoCalidad
  /** Revisa un archivo. null: no se puede (sin ffmpeg): todo pasa sin revisar. */
  revisar: ((file: string, pedido: PedidoCalidad) => Promise<Revision>) | null
  onCambio?: () => void
  maxFuentes?: number
  /** La copia que ya tenés de cada tema que viene a reemplazarla (null: no la tenés, o no se reemplaza nada). */
  tuya?: (fila: { artist: string; title: string }) => CopiaTuya | null
  /**
   * Antes de pasarlo a la carpeta: le pone al archivo los tags de la lista y devuelve el nombre con el que va (nombres.ts). null:
   * se deja como llegó. Si falla, se entrega igual.
   */
  arreglar?: (fila: { artist: string; title: string }, archivo: string) => Promise<string | null>
  /** La huella de tu copia, por su número en PAILA (huella.ts): lo bajado tiene que ser el mismo audio. */
  huellaTuya?: (id: number) => string | Uint32Array | null
  /** Para un tema que no tenés: ¿AcoustID dice que es ese tema? (null: no sabe; se deja pasar). `fila` es la de la lista: quien anota la respuesta ve de quién vino el archivo. */
  reconocer?: (huella: string, duracion: number, fila: { artist: string; title: string; fuente?: string | null }) => Promise<boolean | null>
  /**
   * Se busca la versión de estudio de una copia tuya en vivo o rara (filas.ts, deEstudio): que suene distinto a la tuya es lo
   * esperado, no un motivo para apartarla. Que sea otro tema, sí.
   */
  buscaEstudio?: (fila: { artist: string; title: string }) => boolean
  /** Lo que pasó con un usuario (bueno, trucho, dañado, lento): para aprender de él (fama.ts). `nota`: la de esta revisión (el tema todavía tiene la de antes: 14/12). */
  fama?: (usuario: string, hecho: Hecho, tema?: TrackProgress, nota?: string | null) => void
  /** Cuánto se espera para volver a mirar un archivo al que no se llegó (noesmusica.ts, ESPERA_MIRAR; los tests lo achican). */
  esperaMirar?: number
}
