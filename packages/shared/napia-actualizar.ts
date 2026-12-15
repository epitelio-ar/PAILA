// NAPIA: el aviso de versión nueva, en el contrato entre la pantalla y el proceso principal (aparte de napia.ts, que ya está en el
// largo máximo). Es el mismo estado que usa PAILA (UpdateState): las dos buscan la misma versión del mismo instalador.
import type { UpdateState } from './types'

export interface ActualizarNapiaApi {
  /** Cómo va la búsqueda de una versión nueva (NAPIA busca sola al abrir la ventana, si en PAILA no se apagó). */
  updates: () => Promise<UpdateState>
  /** El botón único del aviso: baja la versión nueva (si PAILA no la está bajando) y, apenas termina, la instala: se cierran PAILA y NAPIA. */
  updatesActualizar: () => Promise<UpdateState>
  /** «Instalar ahora» cuando ya está bajada pero algo escribía archivos. */
  updatesInstalar: () => Promise<UpdateState>
  onUpdates: (cb: (s: UpdateState) => void) => () => void
}
