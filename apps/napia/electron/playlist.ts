// «Armar la playlist» (NAPIA, al terminar una lista): deja el pedido en los datos de NAPIA (core/sockseek/playlists-pedidas.ts) y trae PAILA
// adelante, o la abre. PAILA muestra cómo queda y pregunta; si no se pudo abrir, el pedido espera y pregunta la próxima vez que abra.
import { app } from 'electron'
import { pedirPlaylist } from '@paila/core/sockseek/playlists-pedidas'
import type { TemaPedido } from '@paila/shared/napia-playlist'
import { abrirPaila } from './abrir-paila'
import { pedido } from './pedidos'

export function registrarPlaylist() {
  pedido('napia:armarPlaylist', (_e, nombre: string, temas: TemaPedido[], de?: string, sinOrden?: boolean) => {
    pedirPlaylist(app.getPath('userData'), nombre, temas, Date.now(), de, sinOrden)
    return abrirPaila()
  })
}
