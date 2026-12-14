// «Calcular las que faltan» (la ficha, Escuchando, el filtro «Sin grilla» de Tu música y el Inicio): va a Programas de DJ →
// Grilla y cues con los temas de tu Música sin grilla ya elegidos. No hay otro botón que calcule: es la misma sección de siempre,
// que dice cuánto tarda antes de arrancar (RekordboxPro.tsx toma el pedido al abrirse).
import type { PageKey } from './nav'

let pedida = false
const EVENTO = 'paila:grilla-faltan'
/** Que la próxima vez que se abra «Grilla y cues» venga con «los de tu Música sin grilla» y se vea (si ya está abierta, ahora). */
export const pedirGrillaFaltan = () => { pedida = true; window.dispatchEvent(new Event(EVENTO)) }
/** La sección, si ya está abierta, se entera del pedido. */
export function alPedirGrilla(f: () => void) { window.addEventListener(EVENTO, f); return () => window.removeEventListener(EVENTO, f) }
/** Lo usa la sección al abrirse (una sola vez). */
export const tomarGrillaFaltan = (): boolean => { const p = pedida; pedida = false; return p }
/** Desde cualquier pantalla: deja el pedido y va a Programas de DJ (App.tsx escucha `paila:ir-a`, atajos.ts). */
export function irACalcularGrilla() {
  pedirGrillaFaltan()
  window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'rekordbox' }))
}
