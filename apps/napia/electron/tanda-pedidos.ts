// NAPIA: los pedidos de la pantalla que solo cambian la tanda (las listas en fila), sin tocar lo que baja: cambiarle el nombre a una que
// espera, moverla, sacar de la vista las terminadas y elegir a mano la versión de un tema (elegir.ts); y pedirle a PAILA la playlist de una que terminó (playlist.ts). Los demás están en ipc.ts.
import { pedido } from './pedidos'
import { registrarElegir } from './elegir'
import { registrarPlaylist } from './playlist'

export function pedidosDeTanda(o: Parameters<typeof registrarElegir>[0]) {
  const { tanda, cambia } = o
  pedido('napia:renombrarEnTanda', (_e, id: string, name: string) => cambia(() => tanda.renombrar(id, name)))
  pedido('napia:moverEnTanda', (_e, id: string, delta: number) => cambia(() => tanda.mover(id, delta)))
  pedido('napia:limpiarTanda', () => cambia(() => tanda.limpiar()))
  registrarElegir(o)
  registrarPlaylist()
}
