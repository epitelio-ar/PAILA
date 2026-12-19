// Pedidos a «Grilla y cues» (Programas de DJ) desde otras pantallas, sin armar una playlist:
// - «Calcular las que faltan…» (la ficha, Escuchando, el filtro «Sin grilla» de Tu música y el Inicio): con los temas de tu Música
//   sin grilla ya elegidos;
// - «Calcular la grilla…» del clic derecho de Tu música: lo seleccionado, o el disco del tema (nota del autor en la 1.1.0, 14/12:
//   «no me deja analizar grilla de un tema o álbum sin crear playlist»).
// La sección dice cuánto tarda antes de arrancar (RekordboxPro.tsx toma el pedido al abrirse). La ficha calcula la de su tema ahí
// mismo (grilla.tsx, CalcularEste): es uno solo y tarda segundos.
import type { GridTarget } from '@paila/shared/types'
import type { PageKey } from './nav'

/** Lo que se pidió y todavía no tomó la sección (undefined: nada). */
let pedido: Exclude<GridTarget, null | number> | undefined
const EVENTO = 'paila:grilla-faltan'
const avisar = () => window.dispatchEvent(new Event(EVENTO))
/** Que la próxima vez que se abra «Grilla y cues» venga con «los de tu Música sin grilla» y se vea (si ya está abierta, ahora). */
export const pedirGrillaFaltan = () => { pedido = 'musica'; avisar() }
/** Que venga con estos temas elegidos (un disco o lo seleccionado), con el nombre que se ve en el selector. */
export const pedirGrillaDe = (ids: number[], nombre: string) => { if (ids.length) { pedido = { ids, nombre }; avisar() } }
/** La sección, si ya está abierta, se entera del pedido. */
export function alPedirGrilla(f: () => void) { window.addEventListener(EVENTO, f); return () => window.removeEventListener(EVENTO, f) }
/** Lo usa la sección al abrirse (una sola vez): qué temas elegir, o undefined si nadie pidió nada. */
export const tomarPedidoGrilla = (): Exclude<GridTarget, null | number> | undefined => { const p = pedido; pedido = undefined; return p }

const irADj = () => window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'grilla' }))
/** Desde cualquier pantalla: deja el pedido y va a Herramientas → Grilla y cues (App.tsx escucha `paila:ir-a`, atajos.ts). */
export function irACalcularGrilla() {
  pedirGrillaFaltan()
  irADj()
}
/** Lo mismo con unos temas sueltos (un disco o lo seleccionado en Tu música). */
export function irACalcularGrillaDe(ids: number[], nombre: string) {
  if (!ids.length) return
  pedirGrillaDe(ids, nombre)
  irADj()
}
