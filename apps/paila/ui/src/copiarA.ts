// «Copiar a…», desde una playlist, un disco o los temas elegidos: abre Pendrive y celular con eso ya puesto. Lo pedido queda anotado acá hasta
// que la pantalla lo toma (como temaAcciones.tsx con Track ID).
import { textos } from '@paila/shared/idioma'
import type { PageKey } from './nav'

export const T = textos({
  copiarA: { es: 'Copiar a…', en: 'Copy to…' },
  copiarATip: { es: 'A un pendrive, al celular o a una carpeta. Tus archivos no se tocan.', en: "To a USB stick, your phone or a folder. Your files aren't touched." },
})

/** `disco`: también los temas de un artista. `estos`: temas sueltos. */
export type PedidoCopia = { tipo: 'playlist'; id: number; nombre: string } | { tipo: 'disco'; nombre: string; ids: number[] } | { tipo: 'estos'; ids: number[] }

let pedido: PedidoCopia | null = null
let avisar: (() => void) | null = null

export function copiarA(p: PedidoCopia) {
  pedido = p
  window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'carry' }))
  avisar?.()
}
/** La pantalla se anota al abrirse (y toma lo que ya estuviera pedido); devuelve cómo dejar de escuchar. */
export function alPedirCopia(cb: (p: PedidoCopia) => void): () => void {
  const f = () => { if (pedido) { const p = pedido; pedido = null; cb(p) } }
  avisar = f
  f()
  return () => { if (avisar === f) avisar = null }
}
