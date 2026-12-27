// Los pedidos del Aplicar único (MASTERPLAN-5, etapa 2): lo último que encontró Duplicados (guardado en la base) y sumar a la lista
// de lo que vas a aplicar las copias de más y lo que mueve Organizar, y aplicar o descartar lo que la pantalla mostró (`applyChanges`,
// `discardChanges`: siempre con la lista de renglones vistos, nunca «todo»). La lista es `pendingChanges` (api.ts).
import type { Dicho, OrganizeOptions, RepetidosAlDia } from './cleanup'
import type { ArchiveTrashPlan } from './archives'
import type { ApplyOptions, ApplyResult, PendingChange, Visto } from './tags'

export interface AplicarApi {
  /** Aplica esos renglones tal como se vieron: los que cambiaron por atrás se saltean y vuelven en `failed` (y en `cambiaron`). */
  applyChanges(vistos: Visto[], opts?: ApplyOptions): Promise<ApplyResult>
  /** Descarta esos renglones tal como se vieron: los que ya no son lo que se vio no se tocan y se cuentan en `cambiaron`. */
  discardChanges(vistos: Visto[]): Promise<{ pendientes: PendingChange[]; cambiaron: number }>
  /** Lo último que encontró Duplicados, al día con la música de hoy (sin buscar de nuevo); null si nunca se buscó. */
  repetidosUltimo(): Promise<RepetidosAlDia | null>
  /** Lo que elegiste en Duplicados, por archivo (null: ya no decís nada de ese): se recuerda aunque cambie el grupo, y vale lo último. Devuelve la lista al día. */
  repetidosDecir(cosas: [number, Dicho | null][]): Promise<RepetidosAlDia | null>
  /** «Decidir después» (o ya no) para esos archivos: se recuerda, y salen de lo que se va a aplicar. Devuelve la lista al día. */
  repetidosDespues(ids: number[], si: boolean): Promise<RepetidosAlDia | null>
  /** Cuántas propuestas de repetidos de un criterio anterior se retiraron de la lista; se dice una vez (después da 0). */
  repetidosRetirados(): Promise<number>
  /** Suma las copias de más ([tema, copia que se queda]) que siguen yendo como se ven; no cambia lo que elegiste. `grupo`: los temas de esos grupos (lo sumado antes de ellos se reemplaza). */
  sumarRepetidos(items: [number, number | null][], grupo: number[]): Promise<PendingChange[]>
  /** Suma lo que mueve Organizar con esa regla. Los que chocan con otro solo con `conChoques` (quedan con "(2)", a la vista). */
  sumarMover(o: OrganizeOptions, conChoques: boolean): Promise<PendingChange[]>
  /** Lo elegido para mover pasa a decir el lugar que le toca con lo que hoy hay en la lista. Devuelve cuántos cambiaron; no toca ningún archivo. */
  moverAlDia(): Promise<number>
  /** Saca de la lista lo de la papelera o lo que se mueve (de esos temas, o todo): no toca ningún archivo. */
  sacarPropuestas(tipo: 'papelera' | 'mover' | 'reemplazo', fileIds?: number[]): Promise<PendingChange[]>
  /**
   * Espacio: lo que no es música que va a la papelera queda exactamente en `items` (lo destildado sale). Lo que no se puede (un tema, un
   * sample pack, algo que ya no está) no entra y vuelve en `failed`. `mirados` («rootId|rel»): lo que Espacio mostró; los restos de
   * Organizar que no mostró siguen en la lista (antes se borraban sin avisar).
   */
  sumarLimpieza(items: { rootId: number; rel: string }[], mirados?: string[]): Promise<{ pendientes: PendingChange[]; failed: { rel: string; error: string }[] }>
  /**
   * Tilda los restos de Organizar que quedaron sin tildar, tal como se vieron: desde ahí, Aplicar los manda a la papelera. El que ya
   * no es lo que se vio no se tilda y se cuenta en `cambiaron`. Lo demás no cambia. No toca ningún archivo.
   */
  tildarRestos(vistos: Visto[]): Promise<{ pendientes: PendingChange[]; cambiaron: number }>
  /** ZIP/RAR: suma el comprimido ya abierto afuera, con la vista previa que se vio (si cambió desde entonces, error). */
  sumarComprimido(plan: ArchiveTrashPlan): Promise<PendingChange[]>
  /** Saca esos comprimidos de lo que vas a aplicar: no toca ningún archivo. */
  sacarComprimidos(archiveIds: number[]): Promise<PendingChange[]>
}
