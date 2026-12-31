// Qué tapa mostrar de cada tema de una lista: la que trae el archivo cuando ya llegó; antes, la del disco si se eligió en Buscar (una
// dirección de Deezer, que pide el programa: napia://img). Sin ninguna, TapaDeDisco dibuja las iniciales.
import { dirImagen } from '@paila/shared/buscar'
import type { NapiaList, RunStatus, TandaEstado, TrackProgress } from '@paila/shared/napia'
import { buscarPedido, type DeLaLista } from '@paila/shared/como-se-pide'
import { dirTapa } from '@paila/shared/napia-portada'
import { yaLlego } from '@paila/shared/napia-en-curso'

export const imagenDe = (url: string | null | undefined) => (url ? dirImagen('napia', url) : null)

/** La tapa de cada tema de esa lista. */
export function tapasDe(lista: NapiaList | undefined): (t: DeLaLista & Pick<TrackProgress, 'state' | 'path'>) => string | null {
  const pedido = buscarPedido((lista?.tracks ?? []).filter((t) => t.tapa))
  return (t) => (yaLlego(t) && t.path ? dirTapa(t.path) : imagenDe(pedido(t)?.tapa))
}

/** Una tapa para la lista que baja: la de lo último que llegó o, si todavía no llegó nada, la primera que se sepa. */
export function tapaDeLaBajada(tanda: TandaEstado, status: RunStatus | null): string | null {
  const it = tanda.items.find((i) => i.id === status?.tandaId) ?? tanda.items.find((i) => i.estado === 'espera')
  const llego = status?.tracks.filter((t) => yaLlego(t) && t.path).at(-1)
  return llego?.path ? dirTapa(llego.path) : imagenDe(it?.list.tracks.find((t) => t.tapa)?.tapa)
}
