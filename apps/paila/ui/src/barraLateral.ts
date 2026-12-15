// Qué muestra la barra lateral en cada pantalla, y cuántos renglones (14/12: era larguísima, se repetía con las pestañas y en
// notebook pedía scroll). Sin pantalla, para probar que ninguna barra pasa del tope y entra en 1093×574 sin desplazarse.
import type { CollectionKind } from '@paila/shared/types'
import type { PageKey } from './nav'
import { barraDe, HERRAMIENTAS, seccionDe, type Seccion } from './secciones'
import { CATEGORIAS } from './cfg-categorias'

/** Las colecciones de tu biblioteca, debajo de «Todo». */
export const COLECCIONES: CollectionKind[] = ['musica', 'produccion', 'proyectos', 'sets', 'revisar']
/** Cuántas playlists se ven en la barra (las fijadas y las últimas usadas); las demás, con «Ver todas». Antes 6 (con 4 el último quedaba cortado en una notebook). */
export const EN_LA_BARRA = 3
/** Los renglones que puede tener una barra de fábrica en una notebook (sin vistas guardadas ni modo avanzado, con Herramientas
 * plegada): entran en 1093×574 sin scroll. */
export const TOPE_BARRA = 13
/** Herramientas arranca plegada en una ventana baja (la misma altura que aprieta los renglones en layout.css). */
export const ALTURA_BAJA = 760
export const HERRAMIENTAS_PLEGADAS = () => typeof window !== 'undefined' && window.innerHeight <= ALTURA_BAJA

export type VistaBarra = { tipo: 'partes'; seccion: Seccion } | { tipo: 'config' } | { tipo: 'biblioteca' }

/** Configuración: sus categorías. Una pestaña con varias partes (Ordenar, Sonido, Playlists): sus partes. Lo demás (Inicio, Tu
 * música, Historial, Papelera, las herramientas sueltas): tu biblioteca. Inicio tiene una sola parte: repetirla no servía. */
export function vistaDeLaBarra(page: PageKey): VistaBarra {
  if (page === 'settings') return { tipo: 'config' }
  const s = seccionDe(page)
  if (s && s.id !== 'musica' && s.partes.length > 1) return { tipo: 'partes', seccion: s }
  return { tipo: 'biblioteca' }
}

/** Cuántos renglones tiene la barra (títulos de grupo incluidos). `destinos`: los renglones de Llevar (4 destinos y Otra compu).
 * `herramientas`: el grupo Herramientas abierto (si no, es solo su título). */
export function renglonesDeLaBarra(v: VistaBarra, o: { djTools: boolean; playlists: number; vistas?: number; destinos?: number; herramientas?: boolean }): number {
  return renglonesArriba(v, o) + 1 + (o.herramientas ? HERRAMIENTAS.length : 0)
}
function renglonesArriba(v: VistaBarra, o: { djTools: boolean; playlists: number; vistas?: number; destinos?: number }): number {
  if (v.tipo === 'config') return CATEGORIAS.length
  if (v.tipo === 'biblioteca') {
    const pl = Math.min(o.playlists, EN_LA_BARRA)
    return 1 + 1 + COLECCIONES.length + (o.vistas ? 1 + o.vistas : 0) + 1 + pl + (o.playlists > 0 ? 1 : 0)
  }
  const b = barraDe(v.seccion, o.djTools)
  const titulos = (b.todo ? 1 : 0) + b.partes.filter((x) => x.grupo).length
  const carry = b.partes.some((x) => x.page === 'carry') ? (o.destinos ?? 5) - 1 : 0
  return (b.todo ? 1 : 0) + titulos + b.partes.length + carry
}
