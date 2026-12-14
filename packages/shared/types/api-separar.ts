// Los pedidos de la interfaz para Separar voz (core/stems; apps/paila/electron/ipc/separar.ts). Aparte de api.ts para que no crezca.
import type { StemsAgregado, StemsInfo, StemsModo, StemsTema } from './separar'

/** "Probar la placa de video" (core/stems/placa.ts): segundos de cada uno, parecido con el procesador (dB) y el informe. */
export interface PlacaPrueba {
  cpu: { carga: number; segundos: number } | null
  placa: { carga: number; segundos: number; parecido?: number } | null
  error: string | null
  veredicto: 'conviene' | 'no-conviene' | 'distinto' | 'fallo'
  /** El texto del informe (sin rutas ni nombres), el mismo que se guardó en <datos>/informes. */
  informe: string
}

export interface SepararApi {
  stemsInfo(): Promise<StemsInfo>
  /** Baja el modelo del modo y onnxruntime-node (proceso 'separar-modelo'), verificados por huella. */
  stemsDownload(cual?: StemsModo): Promise<StemsInfo>
  /** Sin nada (o 'voz') saca todo; 'vozmax', solo el modelo de la opción lenta. */
  stemsRemove(cual?: StemsModo): Promise<StemsInfo>
  /** Borra los modelos de antes que PAILA ya no usa (HT-Demucs, Inst_HQ_3), solo de la carpeta de modelos. */
  stemsRemoveOld(): Promise<StemsInfo>
  /** Temas que coinciden con lo que se escribe (artista, título o nombre del archivo). */
  stemsSearch(q: string): Promise<StemsTema[]>
  /** Suma temas a la cola (proceso 'separar'). Sin `igual`, los de baja calidad vuelven en `bajaCalidad` sin sumarse. */
  stemsAdd(ids: number[], igual: boolean, modo?: StemsModo): Promise<StemsAgregado>
  /** "Buscar uno mejor": a la lista «Faltan o suenan mal», y quedan esperando en la sección. */
  stemsWait(ids: number[]): Promise<StemsInfo>
  /** Saca un tema de la cola o de los que esperan. */
  stemsDrop(id: number): Promise<StemsInfo>
  stemsPickFolder(): Promise<StemsInfo>
  stemsResetFolder(): Promise<StemsInfo>
  /** Para escuchar un archivo separado: la dirección paila:// que lo sirve. */
  stemsPlay(file: string): Promise<string>
  /** Mostrar el archivo en su carpeta. */
  stemsShow(file: string): Promise<void>
  onStems(cb: (info: StemsInfo) => void): () => void
  /** Separa ~10 s con el procesador y con la placa de video (solo Windows; proceso 'placa'). Baja antes lo que falte. */
  placaProbar(): Promise<PlacaPrueba>
  /** Muestra en su carpeta el informe de la última prueba. */
  placaMostrar(): Promise<void>
}
