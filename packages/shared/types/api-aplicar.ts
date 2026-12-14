// Los pedidos del Aplicar único (MASTERPLAN-5, etapa 2): lo último que encontró Duplicados (guardado en la base) y sumar a la lista
// de lo que vas a aplicar las copias de más y lo que mueve Organizar. La lista, descartar y aplicar son `pendingChanges`,
// `discardChanges` y `applyChanges` (api.ts): ahí van también la papelera y mover.
import type { DupGroup, OrganizeOptions } from './cleanup'
import type { ArchiveTrashPlan } from './archives'
import type { PendingChange } from './tags'

export interface AplicarApi {
  /** Lo último que encontró Duplicados, al día con la música de hoy (sin buscar de nuevo); null si nunca se buscó. */
  repetidosUltimo(): Promise<{ grupos: DupGroup[]; at: string; cambiaron: number } | null>
  /** Suma las copias de más ([tema, copia que se queda]); `grupo`: los temas de esos grupos (lo sumado antes de ellos se reemplaza). */
  sumarRepetidos(items: [number, number | null][], grupo: number[]): Promise<PendingChange[]>
  /** Suma lo que mueve Organizar con esa regla. Los que chocan con otro solo con `conChoques` (quedan con "(2)", a la vista). */
  sumarMover(o: OrganizeOptions, conChoques: boolean): Promise<PendingChange[]>
  /** Saca de la lista lo de la papelera o lo que se mueve (de esos temas, o todo): no toca ningún archivo. */
  sacarPropuestas(tipo: 'papelera' | 'mover' | 'reemplazo', fileIds?: number[]): Promise<PendingChange[]>
  /**
   * Espacio: lo que no es música que va a la papelera queda exactamente en `items` (lo destildado sale). Lo que no se puede (un tema, un
   * sample pack, algo que ya no está) no entra y vuelve en `failed`. `mirados` («rootId|rel»): lo que Espacio mostró; los restos de
   * Organizar que no mostró siguen en la lista (antes se borraban sin avisar).
   */
  sumarLimpieza(items: { rootId: number; rel: string }[], mirados?: string[]): Promise<{ pendientes: PendingChange[]; failed: { rel: string; error: string }[] }>
  /**
   * Tilda los restos de Organizar que quedaron sin tildar (`ids`: los de la lista única): desde ahí, Aplicar los manda a la papelera.
   * Lo demás no cambia. No toca ningún archivo.
   */
  tildarRestos(ids: number[]): Promise<PendingChange[]>
  /** ZIP/RAR: suma el comprimido ya abierto afuera, con la vista previa que se vio (si cambió desde entonces, error). */
  sumarComprimido(plan: ArchiveTrashPlan): Promise<PendingChange[]>
  /** Saca esos comprimidos de lo que vas a aplicar: no toca ningún archivo. */
  sacarComprimidos(archiveIds: number[]): Promise<PendingChange[]>
}
