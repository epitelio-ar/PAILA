// La playlist que NAPIA le pide a PAILA cuando terminó una lista (E109, rediseño del 30/12): lo que viaja entre las dos y lo que PAILA
// muestra antes de armarla. NAPIA solo la pide (core/sockseek/playlists-pedidas.ts); la arma PAILA (core/playlist-de-napia.ts), con lo que
// llegó y lo que ya tenías, en el orden de la lista. Tests: tests/playlist-de-napia.test.ts.
import type { NapiaList } from './napia'
import type { ListaQuedo } from './napia-quedo'
import type { InboxAddPlan, RequestDetail, RequestItem } from './types'

export interface TemaPedido {
  artist: string
  title: string
  album: string | null
  duration: number | null
  /** El archivo que bajó (null: no llegó, o ya lo tenías). */
  path: string | null
  /** Quedó para que lo escuches: no se pasa solo. */
  escuchar?: true
  /** Lo elegiste a mano entre las versiones que había: es ese aunque su nombre diga otra cosa. */
  elegido?: true
}
export interface PedidoPlaylist { id: string; /** Cuándo se pidió (ms). */ hora: number; nombre: string; temas: TemaPedido[]; /** De qué bajada es (napia-tanda.ts, `raizDe`). */ de?: string; /** Una de antes: no se sabe en qué orden estaba la lista. */ sinOrden?: true }

/**
 * Dónde está cada tema de la playlist pedida. `musica`: en tu música, entra ya. `bandeja`: llegó y espera en la Bandeja, entra al pasarlo.
 * `sumando`: ya pasó a tu música y falta que PAILA lo lea. `mirando`: está bajado y la Bandeja todavía no lo revisó. `dudoso`: hay uno tuyo que
 * se parece y lo confirmás vos. `decidir`: llegó y la Bandeja pregunta si es el mismo que uno tuyo (o no lo pudo leer): se decide ahí, acá no se
 * pasa. `falta`: no está.
 */
export type DondeTema = 'musica' | 'bandeja' | 'sumando' | 'mirando' | 'dudoso' | 'decidir' | 'falta'
export interface TemaPlan {
  item: RequestItem
  donde: DondeTema
  /** El archivo que llegó, si sigue afuera de tu música. */
  path: string | null
  /** En tu música ya hay uno y además llegó otra copia, que queda en la Bandeja. */
  otraCopia: boolean
  /** Esa otra copia suena mejor que la tuya: en la Bandeja está para reemplazarla. */
  mejor: boolean
  /** Viene tildado para pasar: es nuevo, y no se parece a uno tuyo. */
  tilda: boolean
  /** Los datos del archivo dicen que es otro tema: cuál. No viene tildado. */
  dice?: string
  escuchar: boolean
  elegido: boolean
}
export interface PlanPlaylist {
  id: string
  nombre: string
  /** La lista con ese nombre que ya está en PAILA: se completa esa, no se arma otra. */
  existe: { id: number; name: string; playlistName: string | null } | null
  /** Cómo se va a llamar la playlist: con ese nombre, o «(2)» si ya tenés una tuya que se llama así; si se completa una, la que es. */
  sera: string
  temas: TemaPlan[]
  /** Lo que se movería a tu música, con la vista previa de siempre («Pasar a tu música»). */
  pasar: InboxAddPlan
  /** Hay archivos bajados y la Bandeja no mira esa carpeta. */
  sinBandeja: boolean
  /** No se sabe en qué orden estaba la lista. */
  sinOrden?: true
}

/** Los archivos que se mueven al confirmar: cada uno una vez, aunque la lista tenga el mismo tema dos veces. */
export const archivosQuePasan = (p: PlanPlaylist, pasa: (t: TemaPlan) => boolean): string[] => [...new Set(p.temas.flatMap((t) => (t.donde === 'bandeja' && t.path && pasa(t) ? [t.path] : [])))]

/** Lo que agrega a `window.napia`. */
export interface PlaylistNapiaApi {
  /** Deja el pedido anotado y trae PAILA adelante (o la abre), que muestra cómo queda y pregunta. */
  armarPlaylist: (nombre: string, temas: TemaPedido[], de?: string, sinOrden?: boolean) => Promise<'abierto' | 'noEsta'>
}
/** Lo que agrega a `window.paila`. */
export interface PlaylistDeNapiaApi {
  /** Las playlists que pidió NAPIA y todavía no contestaste, de la más vieja a la más nueva. */
  playlistsDeNapia(): Promise<{ id: string; nombre: string }[]>
  /** Cómo quedaría. No toca nada (null: ese pedido ya no está). */
  playlistDeNapiaPlan(id: string): Promise<PlanPlaylist | null>
  /** Arma la playlist (o completa la que ya está). `pasan`: los archivos que quedaron tildados. No mueve archivos: eso va por «Pasar a tu música». */
  playlistDeNapiaArmar(id: string, pasan: string[]): Promise<RequestDetail>
  /** No la quiere: no se pregunta más por ese pedido. */
  playlistDeNapiaNo(id: string): Promise<void>
  /** NAPIA pidió una. */
  onPlaylistDeNapia(cb: () => void): () => void
}

/** Las listas que mandó PAILA («PAILA - lo que falta»): ya tienen dónde ir, no se ofrece otra playlist. */
export const vieneDePaila = (nombre: string) => /^PAILA - /i.test(nombre)
/** `principal`: es una playlist y se pregunta de entrada. `aparte`: un disco, un artista o temas sueltos; se ofrece sin insistir. */
export function ofrecePlaylist(l: Pick<NapiaList, 'name' | 'disco' | 'carpeta'>, cuantos: number): 'principal' | 'aparte' | null {
  if (cuantos < 2 || vieneDePaila(l.name)) return null
  return l.disco || l.carpeta?.length || /^Temas sueltos /.test(l.name) ? 'aparte' : 'principal' // idioma-ok: el nombre de la carpeta (nombreSueltos) es fijo
}

/** Lo que se le manda a PAILA de una lista que terminó: entera y en su orden, también lo que falta. */
export const temasPedidos = (q: Pick<ListaQuedo, 'temas'>): TemaPedido[] => q.temas.map((t) => ({
  artist: t.artist, title: t.title, album: t.album, duration: t.duration, path: t.estado === 'llego' || t.estado === 'escuchar' ? t.path : null,
  ...(t.estado === 'escuchar' ? { escuchar: true as const } : {}), ...(t.elegido ? { elegido: true as const } : {}),
}))
