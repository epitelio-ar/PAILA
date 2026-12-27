// Qué disco o qué artista muestra su pantalla (PaginaDisco.tsx), pedido desde cualquier lado: la tabla, la ficha, Escuchando, el
// menú del tema, el Inicio, la caja de búsqueda (todo pasa por irAlDisco / irAlArtista de buscarEn.ts). Queda anotado acá, con lo
// que se abrió antes para «Volver» (del disco al artista del que se vino), y se va a la pantalla con `paila:ir-a` (atajos.ts).
import { useSyncExternalStore } from 'react'
import type { PedidoPagina } from '@paila/shared/discos'
import type { PageKey } from './nav'

/** De un disco, además de cómo se llama, un tema suyo si se sabe: dos discos con el mismo nombre no se confunden. */
export type Abierto = PedidoPagina

let pila: Abierto[] = []
const EVENTO = 'paila:ver-disco'
const igual = (a: Abierto, b: Abierto) => JSON.stringify(a) === JSON.stringify(b)

/** Abre la pantalla de eso. `encima`: se abre desde la misma pantalla (un disco del artista): «Volver» vuelve al artista. */
export function abrir(a: Abierto, encima = false) {
  pila = encima ? [...pila.filter((x) => !igual(x, a)), a].slice(-10) : [a]
  window.dispatchEvent(new Event(EVENTO))
  window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'disco' }))
}
/** Lo que se ve ahora (null: nada pedido todavía). */
export const abierto = (): Abierto | null => pila[pila.length - 1] ?? null
/** Lo de antes en la misma pantalla, si hay: «Volver» lleva ahí en vez de salir. */
export const anterior = (): Abierto | null => pila[pila.length - 2] ?? null
export function volver() { pila = pila.slice(0, -1); window.dispatchEvent(new Event(EVENTO)) }
/** Lo que se ve ahora, y se entera de un pedido nuevo: la pantalla y el costado (si es un artista, se marca Artistas). */
export const useAbierto = () => useSyncExternalStore((f) => { window.addEventListener(EVENTO, f); return () => window.removeEventListener(EVENTO, f) }, abierto, abierto)
