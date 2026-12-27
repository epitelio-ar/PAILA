// Buscar en la biblioteca desde cualquier pantalla: tocar el artista o el disco en Escuchando o en la ficha abre la biblioteca con esa búsqueda (App.tsx escucha el evento). Lo que se ve tocable tiene que hacer algo
// (prueba con la persona 2, 01/11: tocaba el disco y el artista, y no pasaba nada).
// Tocar un disco o un artista (en la tabla, Escuchando, la ficha, la caja de búsqueda…) lleva exactamente a ese disco o artista,
// ordenado como se escucha: el disco por número de pista y el artista por año y disco (el autor, 15/12: «todavía no se puede ir
// al álbum apretando desde su columna, y los discos están desordenados»). Antes era buscar el nombre como texto: «Revolver»
// traía también cualquier tema o carpeta con esa palabra, y quedaba ordenado por la columna de antes.
import { busquedaDeArtista, busquedaDeDisco } from '@paila/shared/orden-discos'
import { idioma } from '@paila/shared/idioma'
import type { SortKey } from '@paila/shared/trackinfo'
import { abrir } from './verDisco'

const EVENTO = 'paila:buscar'

export interface PedidoBuscar { q: string; sort?: { key: SortKey; dir: 1 | -1 } }

export const buscarEnBiblioteca = (q: string, sort?: PedidoBuscar['sort']) => window.dispatchEvent(new CustomEvent<PedidoBuscar>(EVENTO, { detail: { q, sort } }))

/** Tu música con solo ese disco (de ese artista, si se sabe), en el orden del disco: el botón «Ver en Tu música» de su pantalla. */
export const buscarDisco = (disco: string, artista?: string | null) => buscarEnBiblioteca(busquedaDeDisco(disco, artista, idioma() === 'en'), { key: 'album', dir: 1 })

/** Tu música con solo ese artista, sus discos por año y cada disco en orden. */
export const buscarArtista = (artista: string) => buscarEnBiblioteca(busquedaDeArtista(artista, idioma() === 'en'), { key: 'artist', dir: 1 })

/** La pantalla del disco (desde el 18/12: el autor eligió «disco + artista a medias»; antes era la búsqueda de arriba). `id`: un tema suyo. */
export const irAlDisco = (disco: string, artista?: string | null, id?: number) => abrir({ tipo: 'disco', disco, artista: artista?.trim() || null, id: id ?? null })

/** La pantalla del artista: sus discos por año y sus temas sueltos. */
export const irAlArtista = (artista: string) => abrir({ tipo: 'artista', artista })

export function alBuscar(f: (p: PedidoBuscar) => void) {
  const h = (e: Event) => f((e as CustomEvent<PedidoBuscar>).detail)
  window.addEventListener(EVENTO, h)
  return () => window.removeEventListener(EVENTO, h)
}

/**
 * Dónde busca la caja de arriba, con nombre, o null si busca en toda la música. La caja busca en lo que está abierto (una playlist,
 * una colección, un filtro de «solo los que…») y antes no lo decía: se escribía un artista con una playlist abierta, salían dos
 * temas y parecía que no había más (auditoría del 09/12; el autor: que diga dónde busca y deje pasar a toda la música).
 */
export function dondeBusca(d: { playlist: string | null; coleccion: string | null; filtro: string | null }): string | null {
  if (d.playlist != null) return `«${d.playlist}»`
  if (d.coleccion == null) return d.filtro
  return d.filtro ? `${d.coleccion} (${d.filtro})` : d.coleccion
}
