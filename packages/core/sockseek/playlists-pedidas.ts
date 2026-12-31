// Las playlists que NAPIA le pidió a PAILA (E109): `playlists.json` en los datos de NAPIA, al lado de fines.json y con el mismo cuidado
// (datos/archivo-cuidado.ts). Lo escribe solo NAPIA (apps/napia/electron/playlist.ts); PAILA lo lee y anota en su base cuáles ya contestó,
// así que un pedido hecho con PAILA cerrada espera ahí. Pedir de nuevo la playlist de la misma bajada
// (`de`, su identificador) reemplaza el pedido anterior: no son dos. Otra bajada que se llama igual es otro pedido.
// Tests: tests/playlist-de-napia.test.ts.
import path from 'node:path'
import { archivoCuidado, verSiSeDeja, type Definicion } from '../datos/archivo-cuidado'
import type { PedidoPlaylist, TemaPedido } from '@paila/shared/napia-playlist'

export const ARCHIVO_PLAYLISTS = 'playlists.json'
const MAX = 20

const texto = (x: unknown) => x == null || typeof x === 'string'
const esTema = (t: unknown): t is TemaPedido => { const x = t as TemaPedido; return !!x && typeof x.artist === 'string' && typeof x.title === 'string' && !!x.title.trim() && texto(x.path) && texto(x.album) }
const esPedido = (p: unknown): p is PedidoPlaylist => { const x = p as PedidoPlaylist; return !!x && typeof x.id === 'string' && typeof x.hora === 'number' && typeof x.nombre === 'string' && Array.isArray(x.temas) }
const mismo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** ¿Es otra vez la misma? Sin saber de qué bajada es, por el nombre. */
const laMisma = (a: PedidoPlaylist, b: PedidoPlaylist) => (a.de && b.de ? a.de === b.de : mismo(a.nombre, b.nombre))

const PLAYLISTS: Definicion<PedidoPlaylist[], { pide: PedidoPlaylist }> = {
  que: 'avisos', vacio: () => [], valido: Array.isArray,
  aplicar: (hay, { pide }) => (hay.some((x) => x?.id === pide.id) ? hay : [...hay.filter((x) => esPedido(x) && !laMisma(x, pide)), pide].slice(-MAX)),
}

/** NAPIA deja un pedido. */
export function pedirPlaylist(carpetaDatos: string, nombre: string, temas: TemaPedido[], hora = Date.now(), de?: string, sinOrden?: boolean): PedidoPlaylist {
  const p: PedidoPlaylist = { id: `${hora}-${temas.length}`, hora, nombre: nombre.trim(), temas: temas.filter(esTema), ...(de ? { de } : {}), ...(sinOrden ? { sinOrden: true as const } : {}) }
  archivoCuidado(path.join(carpetaDatos, ARCHIVO_PLAYLISTS), PLAYLISTS).cambiar({ pide: p })
  return p
}

/** Si en un momento no se deja leer (null: NAPIA lo está escribiendo), vale lo último que se leyó: la ventana abierta no se cierra por eso. */
export function conMemoria(leer: () => PedidoPlaylist[] | null): () => PedidoPlaylist[] {
  let ultimos: PedidoPlaylist[] = []
  return () => (ultimos = leer() ?? ultimos)
}

/** Los pedidos de la primera carpeta de datos de NAPIA que los tenga. null: ahora no se dejan leer (se mira después). */
export function playlistsPedidas(carpetas: string[]): PedidoPlaylist[] | null {
  for (const d of carpetas) {
    const r = verSiSeDeja(path.join(d, ARCHIVO_PLAYLISTS), PLAYLISTS)
    if (r === null) return null
    if (r) return r.filter(esPedido).map((p) => ({ ...p, temas: p.temas.filter(esTema) })).filter((p) => p.temas.length)
  }
  return []
}
