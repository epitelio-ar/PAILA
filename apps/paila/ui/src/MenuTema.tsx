// El menú de un tema, uno solo para toda la app (App.tsx lo pone una vez). Se abre con el clic derecho sobre un tema o con el botón
// «⋯» de su fila (clic izquierdo), en Tu música, la cola, la ficha y cualquier pantalla que muestre temas (pedidosTema.ts).
// El autor, 16/12: «con el botón izq no podés hacer tantas cosas aún». Ofrece todo lo que se hace con un tema sin tener que
// saber dónde vive: que suene, la cola, el disco, la ficha, ir al disco o al artista, una playlist, la carpeta, y las
// herramientas (Track ID, Separar voz, la grilla). Con varios elegidos, lo mismo para todos.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cant, textos } from '@paila/shared/idioma'
import type { PlaylistNode, Track } from '@paila/shared/types'
import { toTrack } from './hooks/useBigTable'
import { display } from './format'
import { useProfile } from './profile'
import { abrirFicha } from './ficha'
import { irAlArtista, irAlDisco } from './buscarEn'
import { artistasDelCredito } from '@paila/shared/orden-discos'
import { alPedirMenu, editarJuntos, encolarTemas, reproducirTemas, type MenuTemaPedido } from './pedidosTema'
import { grillaDelDisco, nombreElegidos, queTemaEs, separarTemas, T as A } from './temaAcciones'
import { analizarGrilla } from './AnalizarGrilla'
import { copiarA, T as C } from './copiarA'

const T = textos({
  reproducir: { es: (k: number) => (k === 1 ? 'Reproducir' : `Reproducir los ${k}`), en: (k: number) => (k === 1 ? 'Play' : `Play these ${k}`) },
  aContinuacion: { es: 'Que suene a continuación', en: 'Play next' },
  alFinal: { es: 'Agregar al final de la cola', en: 'Add to the end of the queue' },
  escucharDisco: { es: 'Escuchar el disco', en: 'Play the album' },
  escucharDiscoTip: { es: 'Todo el disco de este tema, en orden', en: 'The whole album of this track, in order' },
  verFicha: { es: 'Ver la ficha', en: 'See the details' },
  irDisco: { es: (d: string) => `Ir al disco «${d}»`, en: (d: string) => `Go to the album “${d}”` },
  irArtista: { es: (a: string) => `Ir a ${a}`, en: (a: string) => `Go to ${a}` },
  editar: { es: 'Editar sus datos juntos', en: 'Edit their details together' },
  editarTip: { es: 'Artista, disco, género, tapa, nombres… Lo que escribas va a todos, y no cambia nada hasta que apretás Aplicar.', en: "Artist, album, genre, cover, names… What you type goes to all of them, and nothing changes until you press Apply." },
  aPlaylist: { es: 'Agregar a una playlist…', en: 'Add to a playlist…' },
  sacar: { es: 'Sacar de esta playlist', en: 'Remove from this playlist' },
  sacarTip: { es: 'El archivo no se toca. Se puede deshacer desde el Historial.', en: "The file isn't touched. You can undo it from History." },
  sinPlaylists: { es: 'Todavía no tenés playlists: armá una en la barra de la izquierda.', en: "You don't have playlists yet: make one in the left bar." },
  buscarPlaylist: { es: 'Buscar playlist', en: 'Find playlist' },
  volver: { es: '‹ Volver', en: '‹ Back' },
  carpeta: { es: 'Mostrar en la carpeta', en: 'Show in folder' },
  herramientas: { es: 'Herramientas: ¿qué tema es?, separar voz…', en: 'Tools: what track is this?, separate vocals…' },
  elDisco: { es: (d: string) => `el disco «${d}»`, en: (d: string) => `the album “${d}”` },
  temas: { es: (k: number) => cant(k, 'tema', 'temas'), en: (k: number) => cant(k, 'track', 'tracks') },
})

interface Lugar { left: number; top: number; maxHeight?: number }
const MARGEN = 8

/**
 * Dónde va el menú: debajo de la fila de la que salió si entra, si no arriba; nunca encima de la fila (la tapaba junto con su «⋯»).
 * Si no entra entero ni arriba ni abajo (notebook, filas del medio), va del lado con más lugar y se achica con su propia barra.
 * Con el clic derecho también se usa el borde de la fila, no la punta del mouse (que caía adentro de la fila: tercera prueba, 16/12).
 */
export function lugarDelMenu(m: { alto: number; ancho: number }, fila: { top: number; bottom: number } | null, en: { x: number; y: number }, v: { w: number; h: number }): Lugar {
  const left = Math.max(MARGEN, Math.min(en.x, v.w - m.ancho - MARGEN))
  if (!fila) return { left, top: Math.max(MARGEN, Math.min(en.y, v.h - m.alto - MARGEN)) }
  const abajo = v.h - MARGEN - (fila.bottom + 2), arriba = fila.top - 2 - MARGEN
  if (m.alto <= abajo) return { left, top: fila.bottom + 2 }
  if (m.alto <= arriba) return { left, top: fila.top - 2 - m.alto }
  return abajo >= arriba ? { left, top: fila.bottom + 2, maxHeight: abajo } : { left, top: MARGEN, maxHeight: arriba }
}

/** Debajo de este alto de ventana, las herramientas van en un paso aparte (el menú entero mide ~500 px). */
const ALTO_COMPLETO = 760

/**
 * Las playlists a las que se puede agregar, en el orden de la barra de la izquierda: las fijadas y las últimas usadas primero, después
 * las de más temas (lo que la barra muestra cuando no hay fijadas ni recientes). Antes salían en el orden de la base: la primera de
 * la barra quedaba 66.ª de 67 (prueba del 16/12).
 */
export const listasPrimero = (nodes: PlaylistNode[], primero: number[]) => {
  const lists = nodes.filter((n) => n.kind === 'list')
  const rango = (id: number) => { const i = primero.indexOf(id); return i < 0 ? primero.length : i }
  return [...lists].sort((a, b) => rango(a.id) - rango(b.id) || b.count - a.count || a.name.localeCompare(b.name))
}

export default function MenuTema({ playlists, primero, onAddToPlaylist, abierta, onSacar }: { playlists: PlaylistNode[]; primero: number[]; onAddToPlaylist: (plId: number, ids: number[]) => void; /** La playlist que se está viendo, para sacar un tema de ella. */ abierta: PlaylistNode | null; onSacar: (plId: number, ids: number[]) => void }) {
  const [menu, setMenu] = useState<MenuTemaPedido | null>(null)
  const [tema, setTema] = useState<Track | null>(null)
  const [paso, setPaso] = useState<'menu' | 'playlist' | 'herramientas'>('menu')
  const [filtro, setFiltro] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const { djTools } = useProfile()
  useEffect(() => alPedirMenu((p) => {
    setMenu(p); setPaso(p.paso ?? 'menu'); setFiltro(''); setTema(null)
    // la fila (o el renglón de la cola) de la que salió queda marcada mientras el menú está abierto: el menú la puede tapar
    document.querySelectorAll('.con-menu').forEach((el) => el.classList.remove('con-menu'))
    p.de?.classList.add('con-menu')
    // de un tema solo hace falta el disco y el artista (las pantallas que no son la tabla no los tienen a mano)
    if (p.ids.length === 1) void window.paila.playerTracks(p.ids).then((rows) => { const t = rows[0] && toTrack(rows[0]); if (t && t.id === p.ids[0]) setTema(t) }).catch(() => null)
  }), [])
  const cerrar = () => { setMenu(null); document.querySelectorAll('.con-menu').forEach((el) => el.classList.remove('con-menu')) }
  useEffect(() => {
    if (!menu) return
    const afuera = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) cerrar() }
    // el scroll de atrás dejaba el menú flotando sobre otra fila
    const scroll = (e: Event) => { if (!ref.current?.contains(e.target as Node)) cerrar() }
    window.addEventListener('mousedown', afuera); window.addEventListener('keydown', afuera); window.addEventListener('scroll', scroll, true); window.addEventListener('blur', cerrar)
    return () => { window.removeEventListener('mousedown', afuera); window.removeEventListener('keydown', afuera); window.removeEventListener('scroll', scroll, true); window.removeEventListener('blur', cerrar) }
  }, [menu])
  // que entre entero en la ventana
  const [pos, setPos] = useState<Lugar | null>(null)
  useEffect(() => {
    if (!menu || !ref.current) { setPos(null); return }
    // se mide entero, con su borde y sin el tope de antes (scrollHeight no cuenta el borde y, con un tope puesto, el paso de las
    // playlists medía de menos: cuarta prueba del 16/12, el menú se metía 3 px en la fila o la tapaba entera)
    const el = ref.current, fila = menu.de?.getBoundingClientRect()
    const tope = el.style.maxHeight
    el.style.maxHeight = 'none'
    const caja = el.getBoundingClientRect()
    el.style.maxHeight = tope
    setPos(lugarDelMenu({ alto: Math.ceil(caja.height), ancho: caja.width }, fila ? { top: fila.top, bottom: fila.bottom } : null, menu, { w: window.innerWidth, h: window.innerHeight }))
  }, [menu, paso, tema, filtro])
  if (!menu) return null
  const { ids, desde } = menu, uno = ids.length === 1
  const hacer = (f: () => void) => () => { cerrar(); f() }
  const d = tema && display(tema)
  const disco = tema?.album?.trim() || null
  const lists = listasPrimero(playlists, primero).filter((n) => !filtro || n.name.toLowerCase().includes(filtro.toLowerCase()))
  // Track ID, Separar voz y la grilla; en una ventana baja (notebook) van en un paso aparte: el menú entero no entraba ni arriba
  // ni abajo de la fila y la tapaba (segunda prueba del 16/12)
  const bajita = window.innerHeight < ALTO_COMPLETO
  const herramientas = (<>
    <button role="menuitem" title={A.queEsTip} onClick={hacer(() => queTemaEs(ids))}>{A.queEs}</button>
    <button role="menuitem" title={A.separarTip} onClick={hacer(() => separarTemas(ids))}>{A.separar}</button>
    {djTools && uno && tema && disco && <button role="menuitem" title={A.grillaTip} onClick={hacer(() => void grillaDelDisco({ id: tema.id, titulo: tema.title, disco }))}>{A.grillaDisco}</button>}
  </>)
  const escucharDisco = async (t: Track) => { const albumIds = await window.paila.playerAlbum(t.id); reproducirTemas(albumIds.length ? albumIds : [t.id], T.elDisco(t.album ?? '')) }
  return createPortal(
    <div className="pl-menu pl-menu-flota menu-tema" role="menu" ref={ref} style={pos ?? { left: menu.x, top: menu.y, visibility: 'hidden' }} aria-label={uno && d ? d.title : T.temas(ids.length)}>
      {paso === 'herramientas' ? (<>
        <button role="menuitem" className="muted" onClick={() => setPaso('menu')}>{T.volver}</button>
        {herramientas}
      </>) : paso === 'playlist' ? (<>
        {menu.paso !== 'playlist' && <button role="menuitem" className="muted" onClick={() => setPaso('menu')}>{T.volver}</button>}
        {playlists.filter((n) => n.kind === 'list').length > 8 && <input className="menu-tema-filtro" autoFocus placeholder={T.buscarPlaylist} value={filtro} onChange={(e) => setFiltro(e.target.value)} />}
        <div className="menu-tema-listas">
          {lists.length ? lists.map((n) => <button key={n.id} role="menuitem" onClick={hacer(() => onAddToPlaylist(n.id, ids))}>{n.name}</button>)
            : <p className="muted small">{T.sinPlaylists}</p>}
        </div>
      </>) : (<>
        {/* de qué tema es el menú: con la ficha de otro tema abierta, la fila marcada es otra y confundía (prueba del 16/12) */}
        <div className="menu-tema-cab" title={d ? `${d.title} · ${d.artist}` : undefined}>{uno ? (d ? <><b>{d.title}</b><span className="muted"> · {d.artist}</span></> : <span className="muted">…</span>) : <span className="muted">{T.temas(ids.length)}</span>}</div>
        <button role="menuitem" onClick={hacer(() => reproducirTemas(ids))}>{T.reproducir(ids.length)}</button>
        <button role="menuitem" onClick={hacer(() => encolarTemas(ids, 'next'))}>{T.aContinuacion}</button>
        <button role="menuitem" onClick={hacer(() => encolarTemas(ids, 'end'))}>{T.alFinal}</button>
        {uno && tema && disco && <button role="menuitem" title={T.escucharDiscoTip} onClick={hacer(() => void escucharDisco(tema))}>{T.escucharDisco}</button>}
        <hr />
        {uno && desde !== 'ficha' && <button role="menuitem" onClick={hacer(() => abrirFicha(ids[0]))}>{T.verFicha}</button>}
        {uno && tema && disco && <button role="menuitem" onClick={hacer(() => irAlDisco(disco, tema.albumArtist, tema.id))}>{T.irDisco(disco)}</button>}
        {uno && d?.artist && artistasDelCredito(d.artist).slice(0, 4).map((a) => <button key={a} role="menuitem" onClick={hacer(() => irAlArtista(a))}>{T.irArtista(a)}</button>)}
        {!uno && <button role="menuitem" title={T.editarTip} onClick={hacer(() => editarJuntos(ids))}>{T.editar}</button>}
        {desde !== 'barra' && <button role="menuitem" onClick={() => setPaso('playlist')}>{T.aPlaylist}</button>}
        {desde !== 'barra' && <button role="menuitem" title={C.copiarATip} onClick={hacer(() => copiarA({ tipo: 'estos', ids }))}>{C.copiarA}</button>}
        {abierta && (desde === 'tabla' || desde === 'barra') && <button role="menuitem" title={T.sacarTip} onClick={hacer(() => onSacar(abierta.id, ids))}>{T.sacar}</button>}
        {uno && <button role="menuitem" onClick={hacer(() => void window.paila.reveal(ids[0]))}>{T.carpeta}</button>}
        <hr />
        {/* la grilla, siempre a mano en el menú, también en notebook (el autor, 16/12: «analizar grilla más a mano»); la barra ya la tiene a la vista */}
        {djTools && desde !== 'barra' && <button role="menuitem" title={A.grillaTip} onClick={hacer(() => void analizarGrilla({ ids, nombre: nombreElegidos(ids, tema ? { id: tema.id, titulo: tema.title } : undefined) }))}>{A.grilla}</button>}
        {bajita ? <button role="menuitem" onClick={() => setPaso('herramientas')}>{T.herramientas}</button> : herramientas}
      </>)}
    </div>, document.body)
}
