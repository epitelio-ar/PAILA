// Los pedidos de la interfaz para las actualizaciones de PAILA (Fase H; apps/paila/electron/updates). Aparte de api.ts para que no crezca.
import type { UpdateState } from './share'

export interface ActualizacionesApi {
  /** Actualizaciones (Fase H): estado, buscar, bajar, instalar ahora o al cerrar, saltear una versión, buscar sola al abrir. */
  updates(): Promise<UpdateState>
  updatesCheck(): Promise<UpdateState>
  updatesDownload(): Promise<UpdateState>
  /** El botón único del aviso: baja la versión nueva y, apenas termina, la instala (PAILA se cierra y vuelve a abrir). */
  updatesActualizar(): Promise<UpdateState>
  updatesInstall(when: 'ahora' | 'al-cerrar'): Promise<UpdateState>
  updatesSkip(): Promise<UpdateState>
  updatesSetAuto(on: boolean): Promise<UpdateState>
  onUpdates(cb: (s: UpdateState) => void): () => void
}
