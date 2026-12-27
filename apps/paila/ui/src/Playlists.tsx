// Piezas de las playlists: las fijadas del costado (elegir, soltar temas, soltarlas o borrar) y «Agregar a playlist…» de la ficha. Crear: NuevaPlaylist.tsx.
// La página de una playlist: PaginaPlaylist.tsx; la que las muestra todas: PlaylistsPage.tsx.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PlaylistKind, PlaylistNode } from '@paila/shared/types'
import { Icon, type IconName } from './icons'
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { diceFijar } from './playlistsUso'

const T = textos({
  tituloInteligente: { es: 'Playlist inteligente: se llena sola con reglas', en: 'Smart playlist: it fills itself using rules' },
  tituloLista: { es: 'Soltá temas acá para agregarlos', en: 'Drop tracks here to add them' },
  borrarPregunta: {
    es: (carpeta: boolean) => `¿Borrar${carpeta ? ' con todo lo que tiene adentro' : ''}? Los temas no se borran.`,
    en: (carpeta: boolean) => `Delete${carpeta ? ' with everything inside it' : ''}? The tracks are not deleted.`,
  },
  borrarDeshacer: { es: 'Se puede deshacer desde el Historial.', en: 'You can undo it from History.' },
  borrarPedidos: {
    es: 'Lo que le falta sigue anotado para conseguir, pero ya no se puede filtrar por esta playlist.',
    en: "What it's missing stays noted down to get, but you can no longer filter it by this playlist.",
  },
  siBorrar: { es: 'Sí, borrar', en: 'Yes, delete' },
  no: { es: 'No', en: 'No' },
  borrarLista: { es: 'Borrar la playlist', en: 'Delete the playlist' },
  masTip: { es: 'Clic derecho: sacarla del costado o borrarla', en: 'Right-click: remove it from the sidebar or delete it' },
  agregarTip: { es: 'Suma el tema a una playlist. El archivo no se copia ni se mueve.', en: "Adds the track to a playlist. The file isn't copied or moved." },
  agregarA: { es: '+ Agregar a playlist…', en: '+ Add to playlist…' },
})

export const DRAG_TYPE = 'application/x-paila-tracks'

const ICON: Record<PlaylistKind, IconName> = { list: 'list', folder: 'folder', smart: 'sparkle' }

/**
 * La pregunta antes de borrar una playlist (desde el ⋯, el clic derecho o Supr): si armaba un pedido de "Traer una lista",
 * avisa que lo que le falta queda anotado para conseguir sin poder filtrarse por ella (uso real del 24/10).
 */
export function BorrarPregunta({ node, onYes, onNo }: { node: PlaylistNode; onYes: () => void; onNo: () => void }) {
  const [pedidos, setPedidos] = useState(0)
  useEffect(() => { let vivo = true; window.paila.deletePlaylistInfo(node.id).then((r) => { if (vivo) setPedidos(r.requests) }).catch(() => {}); return () => { vivo = false } }, [node.id])
  return (
    <div className="pl-borrar">
      <span className="small">{T.borrarPregunta(node.kind === 'folder')} {pedidos > 0 && T.borrarPedidos} {T.borrarDeshacer}</span>
      <Boton size="sm" autoFocus onClick={onYes}>{T.siBorrar}</Boton><Boton variant="ghost" size="sm" onClick={onNo}>{T.no}</Boton>
    </div>
  )
}

/** Las playlists del costado, debajo de su renglón. Se les pueden soltar temas de la tabla para agregarlos; clic derecho o Supr, sacarlas de ahí o borrarlas. */
export function PlaylistList({ nodes, activeId, ids, fijadas, onSelect, onFijar, onDrop, onDelete }: {
  nodes: PlaylistNode[]; activeId: number | null
  /** Cuáles, en este orden. */
  ids: number[]
  fijadas: number[]; onFijar: (id: number) => void
  onSelect: (id: number) => void
  onDrop: (id: number, trackIds: number[]) => void
  onDelete: (id: number) => void
}) {
  const [over, setOver] = useState<number | null>(null)
  // el menú del clic derecho (o la pregunta directa, con Supr), donde se abrió
  const [menu, setMenu] = useState<{ node: PlaylistNode; x: number; y: number; confirm: boolean } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const clic = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    document.addEventListener('mousedown', clic); document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', clic); document.removeEventListener('keydown', tecla) }
  }, [menu])
  const cuales = ids.map((id) => nodes.find((n) => n.id === id)).filter((n): n is PlaylistNode => !!n)
  return <>
    {cuales.map((n) => (
      <button
        key={n.id}
        className={`side-item pl-item ${activeId === n.id ? 'on' : ''} ${over === n.id ? 'drop' : ''}`}
        onClick={() => onSelect(n.id)}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ node: n, x: e.clientX, y: e.clientY, confirm: false }) }}
        onKeyDown={(e) => { if (e.key === 'Delete') { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setMenu({ node: n, x: r.left + 12, y: r.bottom, confirm: true }) } }}
        onDragOver={(e) => { if (n.kind === 'list' && e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setOver(n.id) } }}
        onDragLeave={() => setOver((o) => (o === n.id ? null : o))}
        onDrop={(e) => { e.preventDefault(); setOver(null); try { onDrop(n.id, JSON.parse(e.dataTransfer.getData(DRAG_TYPE))) } catch { /* nada */ } }}
        title={`${n.name}\n${n.kind === 'smart' ? T.tituloInteligente : T.tituloLista}. ${T.masTip}`}
      >
        <Icon name={ICON[n.kind]} className="side-ico" />
        <span className="side-label">{n.name}</span>
      </button>
    ))}
    {/* en el cuerpo de la página: dentro de la barra lateral (con su propio scroll) quedaba cortado o corrido */}
    {menu && createPortal(
      <div className="pl-menu pl-menu-flota" ref={menuRef} style={{ left: Math.min(menu.x, window.innerWidth - 330), top: Math.min(menu.y, window.innerHeight - 160) }}>
        {menu.confirm
          ? <BorrarPregunta node={menu.node} onYes={() => { setMenu(null); onDelete(menu.node.id) }} onNo={() => setMenu(null)} />
          : (<>
            <button onClick={() => { setMenu(null); onFijar(menu.node.id) }}>{diceFijar(fijadas.includes(menu.node.id))}</button>
            <button onClick={() => setMenu({ ...menu, confirm: true })}>{T.borrarLista}…</button>
          </>)}
      </div>, document.body,
    )}
  </>
}

/** Selector "Agregar a playlist…" para el panel de la derecha. */
export function AddToPlaylist({ nodes, onAdd }: { nodes: PlaylistNode[]; onAdd: (id: number) => void }) {
  const lists = nodes.filter((n) => n.kind === 'list')
  if (!lists.length) return null
  return (
    <div className="add-pl">
      <select value="" onChange={(e) => { if (e.target.value) onAdd(Number(e.target.value)) }} title={T.agregarTip}>
        <option value="">{T.agregarA}</option>
        {lists.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
      </select>
    </div>
  )
}
