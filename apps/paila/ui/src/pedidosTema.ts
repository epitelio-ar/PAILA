// Lo que se pide hacer con uno o varios temas desde cualquier pantalla: que suenen, sumarlos a la cola o abrir el menú del tema
// (el mismo menú con el clic derecho o con el botón «⋯» de cada fila: el autor, 16/12, «con el botón izq no podés hacer tantas
// cosas aún»). Las pantallas solo avisan; App.tsx sabe qué lista sigue y le pasa el pedido al reproductor (MenuTema.tsx dibuja el menú).

/** Dónde se abrió el menú: cambia lo que ofrece (desde la ficha no ofrece «Ver la ficha»; desde la barra de lo elegido, lo que la
 * barra ya tiene a la vista). */
export type DesdeMenu = 'tabla' | 'ficha' | 'cola' | 'pantalla' | 'barra'

/** El menú de un tema: dónde dibujarlo, qué temas (lo seleccionado, o ese solo) y desde dónde se abrió. */
export interface MenuTemaPedido { x: number; y: number; ids: number[]; desde: DesdeMenu
  /** La fila de la que salió: queda marcada mientras el menú está abierto. */ de?: Element | null
  /** Abrirlo directo en las playlists. */ paso?: 'playlist' }

import { toTrack } from './hooks/useBigTable'
import { display } from './format'

const TOCAR = 'paila:tocar', ENCOLAR = 'paila:encolar', MENU = 'paila:menu-tema', EDITAR = 'paila:editar-juntos'
const avisar = <D,>(nombre: string, detail: D) => window.dispatchEvent(new CustomEvent<D>(nombre, { detail }))

/** Que suenen ya: un tema solo sigue con lo que dice «Seguir con»; varios (o con `de`: «el disco X») suenan en ese orden. */
export const reproducirTemas = (ids: number[], de?: string) => { if (ids.length) avisar(TOCAR, { ids, de }) }
/** Sumarlos a la cola: `next` = que suenen a continuación, `end` = al final. */
export const encolarTemas = (ids: number[], donde: 'next' | 'end') => { if (ids.length) avisar(ENCOLAR, { ids, donde }) }
/** Abre el menú del tema en ese lugar de la pantalla. */
export const abrirMenuTema = (p: MenuTemaPedido) => { if (p.ids.length) avisar(MENU, p) }
/** El menú del tema debajo de un botón (el «⋯» de una fila, para el clic izquierdo). */
export const menuDebajo = (el: Element, ids: number[], desde: DesdeMenu, paso?: 'playlist') => {
  const r = el.getBoundingClientRect()
  abrirMenuTema({ x: Math.max(8, r.right - 260), y: r.bottom + 2, ids, desde, de: el.closest('.tr, .pq-row') ?? el, paso })
}

/** Editar juntos los datos de varios temas, al costado (AlCostado.tsx). */
export const editarJuntos = (ids: number[]) => { if (ids.length) avisar(EDITAR, ids) }

function escuchar<D>(nombre: string, f: (d: D) => void) {
  const h = (e: Event) => f((e as CustomEvent<D>).detail)
  window.addEventListener(nombre, h)
  return () => window.removeEventListener(nombre, h)
}
/** Lo usa App.tsx: qué hacer cuando una pantalla pide que suenen o que vayan a la cola. */
export const alPedirTocar = (f: (p: { ids: number[]; de?: string }) => void) => escuchar(TOCAR, f)
export const alPedirEncolar = (f: (p: { ids: number[]; donde: 'next' | 'end' }) => void) => escuchar(ENCOLAR, f)
export const alPedirEditarJuntos = (f: (ids: number[]) => void) => escuchar(EDITAR, f)
/** Lo usa MenuTema.tsx (uno solo para toda la app). */
export const alPedirMenu = (f: (p: MenuTemaPedido) => void) => escuchar(MENU, f)

/** El título de un tema, para nombrarlo en un aviso («“Tal tema” suena a continuación»); null si no se pudo leer. */
export async function nombreDelTema(id: number): Promise<string | null> {
  try {
    const [fila] = await window.paila.playerTracks([id])
    const t = fila && toTrack(fila)
    return t ? display(t).title || null : null
  } catch { return null }
}
