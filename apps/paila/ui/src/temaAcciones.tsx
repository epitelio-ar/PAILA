// Lo que se puede hacer con un tema desde el clic derecho de la tabla y desde la ficha, sin saber dónde vive la herramienta
// (el autor, 13/12, D200): «¿Qué tema es?» (Track ID) y «Separar voz». Los temas quedan anotados acá hasta que la pantalla
// los toma (como separar-soltar.ts), y se va a la pantalla con el aviso `paila:ir-a` (atajos.ts).
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { PageKey } from './nav'
import { soltarParaSeparar } from './separar-soltar'
import { useProfile } from './profile'
import { DJ_TOOLS_HELP, DJ_TOOLS_NAME } from '@paila/shared/profile'

const T = textos({
  queEs: { es: '¿Qué tema es?', en: 'What track is this?' },
  queEsTip: { es: 'Track ID: PAILA lo escucha y lo busca por cómo suena, en tu biblioteca y por internet', en: 'Track ID: PAILA listens to it and looks it up by how it sounds, in your library and on the internet' },
  separar: { es: 'Separar voz', en: 'Separate vocals' },
  separarTip: { es: 'La voz por un lado y la música por el otro (para karaoke, practicar o mezclar)', en: 'Vocals on one side and the music on the other (for karaoke, practice or mixing)' },
})

const ir = (page: PageKey) => window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: page }))
let pedidos: number[] = []
let avisar: (() => void) | null = null

/** Manda estos temas a Track ID y abre la pantalla. */
export function queTemaEs(ids: number[]) { pedidos = ids; ir('tracklist'); avisar?.() }
/** Manda estos temas a Separar voz y abre la pantalla. */
export function separarTemas(ids: number[]) { soltarParaSeparar(ids); ir('separar') }
/** Track ID se anota al abrirse (y toma lo que ya estuviera pedido); devuelve cómo dejar de escuchar. */
export function alPedirTrackId(cb: (ids: number[]) => void): () => void {
  const f = () => { if (pedidos.length) { const ids = pedidos; pedidos = []; cb(ids) } }
  avisar = f
  f()
  return () => { if (avisar === f) avisar = null }
}

/** Los dos botones, para la ficha. */
export function AccionesTema({ ids }: { ids: number[] }) {
  return (<>
    <Boton variant="ghost" onClick={() => queTemaEs(ids)} title={T.queEsTip}>{T.queEs}</Boton>
    <Boton variant="ghost" onClick={() => separarTemas(ids)} title={T.separarTip}>{T.separar}</Boton>
  </>)
}

/** El menú del clic derecho sobre un tema de la tabla (se cierra al hacer clic afuera o con Esc). */
export function MenuTema({ menu, onClose }: { menu: { x: number; y: number; ids: number[] } | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const afuera = (e: Event) => { if (!(e instanceof KeyboardEvent) ? !ref.current?.contains(e.target as Node) : e.key === 'Escape') onClose() }
    window.addEventListener('mousedown', afuera); window.addEventListener('keydown', afuera)
    return () => { window.removeEventListener('mousedown', afuera); window.removeEventListener('keydown', afuera) }
  }, [menu, onClose])
  if (!menu) return null
  return createPortal(
    <div className="pl-menu pl-menu-flota" role="menu" ref={ref} style={{ left: Math.min(menu.x, window.innerWidth - 240), top: Math.min(menu.y, window.innerHeight - 110) }}>
      <button role="menuitem" title={T.queEsTip} onClick={() => { onClose(); queTemaEs(menu.ids) }}>{T.queEs}</button>
      <button role="menuitem" title={T.separarTip} onClick={() => { onClose(); separarTemas(menu.ids) }}>{T.separar}</button>
    </div>, document.body)
}

/** El interruptor «Vista de DJ», a mano en el menú de columnas de la tabla (también está en Configuración y en Ctrl+K). */
export function VistaDj() {
  const { djTools, setDjTools } = useProfile()
  return <label className="cols-vista-dj" title={DJ_TOOLS_HELP}><input type="checkbox" checked={djTools} onChange={() => { void setDjTools(!djTools) }} /><b>{DJ_TOOLS_NAME}</b></label>
}
