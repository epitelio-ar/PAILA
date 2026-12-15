// Barra lateral (repensada el 14/12: era larguísima y en notebook pedía scroll). Muestra solo lo de donde estás (barraLateral.ts):
// las partes de Ordenar, Sonido o Playlists; las categorías en Configuración; y en lo demás tu biblioteca (colecciones, vistas
// guardadas y unas pocas playlists, cada grupo plegable y recordado); debajo, siempre, Herramientas (plegada de fábrica en una
// ventana baja). Abajo, fijos, Historial, Papelera y Configuración. Los discos van en la barra de estado.
import { Fragment, useEffect, useRef, useState } from 'react'
import type { LibraryStats } from '@paila/shared/tableview'
import { KINDS, type CollectionKind, type PlaylistKind, type PlaylistNode } from '@paila/shared/types'
import { Icon, type IconName } from './icons'
import { NAV_AVANZADO, NAV_GROUPS, NAV_HISTORY, NAV_PLAYLISTS, NAV_SETTINGS, NAV_TOP, NAV_TRASH, irASeccion, type NavItem, type PageKey } from './nav'
import { DESTINOS, elegirDestino, useDestino } from './llevarDestino'
import { DESTINO_TEXTO, OTRA_COMPU } from './Carry'
import { HERRAMIENTAS, barraDe, recordarParte } from './secciones'
import { DRAG_TYPE, PlaylistList, PlaylistTools } from './Playlists'
import { soltarParaSeparar } from './separar-soltar'
import { COLECCIONES, EN_LA_BARRA, HERRAMIENTAS_PLEGADAS, vistaDeLaBarra } from './barraLateral'
import { CategoriasBarra } from './SettingsSecciones'
import { bytes, n } from './format'
import { barraTip, usePapelera } from './papelera'
import { VistasLista, VISTA_TIP } from './ViewTools'
import type { useSavedViews } from './hooks/useSavedViews'
import { Info } from '@paila/diseno'
import { useAvanzado } from './avanzado'
import { useProfile } from './profile'
import { textos } from '@paila/shared/idioma'
import { idsDeLaBarra, type usePlaylistsUso } from './playlistsUso'
import { useFlechasBarra } from './barraTeclado'

const T = textos({
  biblioteca: { es: 'Colecciones', en: 'Collections' },
  bibliotecaTip: { es: 'Tu música repartida según lo que es: música, producción, inéditos, sets y lo que falta revisar', en: 'Your music split by what it is: music, production, unreleased, sets and what is left to review' },
  todosTip: { es: 'Todos los archivos de audio', en: 'All the audio files' },
  todo: { es: 'Todo', en: 'All' },
  vistas: { es: 'Vistas guardadas', en: 'Saved views' },
  playlists: { es: 'Playlists', en: 'Playlists' },
  avanzado: { es: 'Modo avanzado', en: 'Advanced mode' },
  verTodasTip2: { es: 'Acá las playlists son para escuchar y mirar. Para arreglarlas, traer una lista o llevarlas, la pestaña Playlists.', en: 'Here playlists are for listening and browsing. To fix them, bring in a list or take them along, use the Playlists tab.' },
  porPartes: { es: 'Por partes', en: 'Part by part' },
  porPartesTip: { es: 'Lo mismo que hace el renglón de arriba, de a una cosa por vez y en el orden que conviene. No hace falta pasar por todas.', en: 'The same thing the row above does, one thing at a time and in the order that works best. You don\'t have to go through all of them.' },
  verTodas: { es: (k: number) => `Ver todas (${k})`, en: (k: number) => `See all (${k})` },
  verTodasTip: { es: 'Todas tus playlists con sus tapas, para buscar, ordenar y fijar las que más usás', en: 'All your playlists with their covers, to search, sort and pin the ones you use most' },
  soltarAca: { es: 'Soltá el tema en la playlist', en: 'Drop the track on a playlist' },
  proponeTip: { es: 'Cambios que PAILA armó sola y todavía no revisaste', en: "Changes PAILA put together on its own that you haven't reviewed yet" },
  herramientas: { es: 'Herramientas', en: 'Tools' },
  herramientasTip: { es: 'Lo que se usa suelto: Track ID (¿qué tema es?), separar voz, las estadísticas y los ZIP y RAR', en: 'What you use on its own: Track ID (what track is this?), separating vocals, the stats and ZIP and RAR files' },
  pie: { es: 'Historial, papelera y configuración', en: 'History, trash and settings' },
})

/** Cada pantalla con su nombre, ícono y ayuda (nav.ts). */
const ITEM = new Map<PageKey, NavItem>([...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items), NAV_PLAYLISTS].map((it) => [it.page, it]))

/** Cada colección con su ícono (los puntos de color se confundían con los colores de las notas). */
const KIND_ICON: Record<CollectionKind, IconName> = { musica: 'disc', produccion: 'layers', proyectos: 'folder', sets: 'headphones', revisar: 'alert', excluir: 'trash' }

/** Grupos que el usuario puede cerrar; se acuerda cuáles dejó cerrados. `cerradoDeFabrica`: cómo arranca si nunca lo tocó. */
function useCollapsed(id: string, abrirAlCrecer?: number, cerradoDeFabrica = false): [boolean, () => void] {
  const key = `paila.side.${id}`
  const [closed, setClosed] = useState(() => { try { const v = localStorage.getItem(key); return v == null ? cerradoDeFabrica : v === '1' } catch { return cerradoDeFabrica } })
  const toggle = () => setClosed((c) => { const v = !c; try { localStorage.setItem(key, v ? '1' : '0') } catch { /* sin almacenamiento */ } return v })
  // si el grupo estaba cerrado y le llega algo nuevo (una playlist que se acaba de crear, por ejemplo con "Crear la playlist" de
  // Traer una lista), se abre: antes la playlist se creaba bien pero quedaba escondida en el grupo plegado (24/10/2026)
  const antes = useRef(abrirAlCrecer)
  useEffect(() => {
    if (abrirAlCrecer != null && antes.current != null && abrirAlCrecer > antes.current) { setClosed(false); try { localStorage.setItem(key, '0') } catch { /* sin almacenamiento */ } }
    antes.current = abrirAlCrecer
  }, [abrirAlCrecer, key])
  return [closed, toggle]
}

function Group({ id, title, actions, abrirAlCrecer, cerradoDeFabrica, abierto, tip, children }: { id: string; title: string; actions?: React.ReactNode; /** cuántos hay: si sube, el grupo se abre */ abrirAlCrecer?: number; cerradoDeFabrica?: boolean; /** se ve abierto aunque esté plegado (estás en una de sus pantallas) */ abierto?: boolean; tip?: string; children: React.ReactNode }) {
  const [plegado, toggle] = useCollapsed(id, abrirAlCrecer, cerradoDeFabrica)
  const closed = plegado && !abierto
  return (
    <div className="side-group">
      <div className="side-group-head">
        <button className={`side-group-title ${closed ? '' : 'open'}`} onClick={toggle} aria-expanded={!closed} title={tip}><Icon name={closed ? 'chevron' : 'down'} size={11} />{title}</button>
        {actions}
      </div>
      {!closed && children}
    </div>
  )
}

interface Props {
  page: PageKey
  onPage: (p: PageKey) => void
  kind: CollectionKind | 'todo'
  activePl: number | null
  onKind: (k: CollectionKind | 'todo') => void
  counts: LibraryStats['counts']
  droppedCount: number
  /** Cuántos cambios armó Ordenar sola y no elegiste: van como número al lado de «Ordenar todo» (P1, 13/12). */
  propone?: number
  playlists: PlaylistNode[]
  onOpenPlaylist: (id: number) => void
  onCreatePlaylist: (name: string, kind: PlaylistKind, parentId: number | null) => void
  onImportPlaylist: () => void
  onDropToPlaylist: (id: number, trackIds: number[]) => void
  /** Borrar una playlist o carpeta (clic derecho o Supr, ya confirmado). */
  onDeletePlaylist: (id: number) => void
  /** Las vistas guardadas de la tabla (hooks/useSavedViews.ts). */
  vistas: ReturnType<typeof useSavedViews>
  /** Cuáles playlists se ven en la barra (fijadas y últimas usadas); el resto, en la pantalla Playlists. */
  uso: ReturnType<typeof usePlaylistsUso>
}

/** Barra lateral: lo de donde estás arriba (barraLateral.ts) y, fijos abajo, Historial, Papelera y Configuración. */
export default function Sidebar(p: Props) {
  const { djTools } = useProfile()
  const [avanzado] = useAvanzado()
  // cuánto ocupa la papelera, al lado de "Papelera" (se pone al día al cambiar de pantalla)
  const pap = usePapelera(p.page)
  // un solo Tab para entrar y salir; adentro, flechas ↑↓ (barraTeclado.ts)
  const barra = useRef<HTMLElement>(null)
  useFlechasBarra(barra)
  // a «Separar voz» se le pueden soltar temas arrastrados de la tabla (la sección los toma y avisa si están en baja calidad)
  const [sobre, setSobre] = useState(false)
  const soltable = (it: NavItem) => it.page !== 'separar' ? {} : {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setSobre(true) } },
    onDragLeave: () => setSobre(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setSobre(false); try { soltarParaSeparar(JSON.parse(e.dataTransfer.getData(DRAG_TYPE))); p.onPage('separar') } catch { /* nada */ } },
  }
  // mientras se arrastran temas de la tabla, la barra muestra todas las playlists para poder soltarlos en cualquiera
  const [arrastrando, setArrastrando] = useState(false)
  useEffect(() => {
    const ini = (e: DragEvent) => { if (e.dataTransfer?.types.includes(DRAG_TYPE)) setArrastrando(true) }
    const fin = () => setArrastrando(false)
    window.addEventListener('dragstart', ini); window.addEventListener('dragend', fin); window.addEventListener('drop', fin)
    return () => { window.removeEventListener('dragstart', ini); window.removeEventListener('dragend', fin); window.removeEventListener('drop', fin) }
  }, [])
  const listas = p.playlists.filter((x) => x.kind !== 'folder')
  const enBarra = (() => {
    const ids = idsDeLaBarra(p.uso.fijadas, p.uso.recientes, new Set(listas.map((x) => x.id)), EN_LA_BARRA)
    return ids.length ? ids : [...listas].sort((a, b) => b.count - a.count).slice(0, EN_LA_BARRA).map((x) => x.id)
  })()
  // `num`: el número de la parte dentro de su pestaña (en vez del ícono)
  const item = (it: NavItem, extra?: React.ReactNode, num?: number) => (
    <button key={it.page} data-page={it.page} className={`side-item ${p.page === it.page ? 'on' : ''} ${it.page === 'separar' && sobre ? 'drop' : ''}`} onClick={() => p.onPage(it.page)} title={it.help} {...soltable(it)}>
      {num ? <span className="side-num">{num}</span> : <Icon name={it.icon} className="side-ico" />}<span className="side-label">{it.label}</span>{extra}
    </button>
  )
  const bandeja = (pg: PageKey) => pg === 'inbox' && p.droppedCount > 0 ? <span className="count">{p.droppedCount}</span>
    : pg === 'ordenar' && (p.propone ?? 0) > 0 ? <span className="count" title={T.proponeTip}>{n(p.propone!)}</span> : undefined
  // qué muestra la barra: las partes de la pestaña, las categorías de Configuración o tu biblioteca (Inicio, Tu música, Historial,
  // Papelera y las herramientas: antes Inicio repetía su único renglón y las demás seguían la pestaña anterior)
  const vista = vistaDeLaBarra(p.page)
  const sec = vista.tipo === 'partes' ? vista.seccion : null
  const barra1 = sec ? barraDe(sec, djTools) : null
  useEffect(() => recordarParte(p.page), [p.page])
  // en una herramienta (Track ID, Separar voz…) el renglón marcado queda abajo de las playlists: se lo trae a la vista, sin mover lo
  // demás (pasada de diseño, 13/12)
  useEffect(() => {
    if (!HERRAMIENTAS.includes(p.page)) return
    const on = barra.current?.querySelector<HTMLElement>(`.side-item.on[data-page="${p.page}"]`)
    on?.scrollIntoView?.({ block: 'nearest' })
  }, [p.page])
  // Llevar: cada destino es un renglón de la barra (antes, pestañas adentro de la pantalla y un «Otra compu →» que te sacaba: P7, 13/12)
  const destino = useDestino()
  const destinos = (
    <>
      {DESTINOS.map((d) => { const x = DESTINO_TEXTO[d]; return (
        <button key={d} data-page="carry" data-destino={d} className={`side-item ${p.page === 'carry' && destino === d ? 'on' : ''}`} title={x.help()} onClick={() => { elegirDestino(d); p.onPage('carry') }}>
          <Icon name={x.icono} className="side-ico" /><span className="side-label">{x.label()}</span>
        </button>
      ) })}
      <button className="side-item" data-destino="compu" title={OTRA_COMPU.help()} onClick={() => irASeccion('cfg-mudanza', () => p.onPage('settings'))}>
        <Icon name="import" className="side-ico" /><span className="side-label">{OTRA_COMPU.label()}</span>
      </button>
    </>
  )
  // con una vista guardada a la vista, se marca la vista y no la colección
  const libOn = (k: CollectionKind | 'todo') => p.page === 'library' && p.activePl == null && p.kind === k && !p.vistas.active

  return (
    <aside className="side" ref={barra}>
      <nav className="side-scroll">
        {/* sin el nombre ni la ayuda de la pestaña: ya los dicen la pestaña marcada y su ⓘ (P6, 13/12; la ayuda, 14/12) */}
        {sec && barra1 && (
          <div className="side-seccion" title={sec.help}>
            {/* lo que hace todo junto va arriba y sin número; debajo, lo mismo por partes, numerado desde 1 (D188) */}
            {barra1.todo && ITEM.get(barra1.todo) && <>{item(ITEM.get(barra1.todo)!, bandeja(barra1.todo))}<div className="side-porpartes" title={T.porPartesTip}>{T.porPartes}</div></>}
            {barra1.partes.map(({ page, num, grupo }) => { const it = ITEM.get(page); return it && <Fragment key={page}>{grupo && <div className="side-porpartes">{grupo}</div>}{page === 'carry' ? destinos : item(it, bandeja(page), num)}</Fragment> })}
          </div>
        )}
        {vista.tipo === 'config' && <CategoriasBarra onPage={() => p.onPage('settings')} />}
        {vista.tipo === 'biblioteca' && <>
        {/* «Escuchando» ya no es un renglón: se abre con el botón de agrandar del reproductor (un solo lugar, 14/12) */}
        <Group id="biblioteca" title={T.biblioteca} tip={T.bibliotecaTip}>
          <button className={`side-item ${libOn('todo') ? 'on' : ''}`} onClick={() => p.onKind('todo')} title={T.todosTip}>
            <Icon name="note" className="side-ico" /><span className="side-label">{T.todo}</span><span className="count">{n(p.counts.todo?.n ?? 0)}</span>
          </button>
          {COLECCIONES.map((k) => (
            <button key={k} className={`side-item ${libOn(k) ? 'on' : ''}`} onClick={() => p.onKind(k)} title={KINDS[k].help}>
              <Icon name={KIND_ICON[k]} className={`side-ico${k === 'revisar' && (p.counts[k]?.n ?? 0) > 0 ? ' side-ico-atencion' : ''}`} /><span className="side-label">{KINDS[k].label}</span><span className="count">{n(p.counts[k]?.n ?? 0)}</span>
            </button>
          ))}
        </Group>

        {p.vistas.views.length > 0 && (
          <Group id="vistas" title={T.vistas} actions={<Info tip={VISTA_TIP} />}>
            <VistasLista views={p.vistas.views} active={p.page === 'library' ? p.vistas.active : null} onApply={p.vistas.apply} onRemove={p.vistas.remove} onRename={p.vistas.rename} />
          </Group>
        )}

        <Group id="pl" title={T.playlists} tip={T.verTodasTip2} abrirAlCrecer={p.playlists.length} actions={<PlaylistTools onCreate={p.onCreatePlaylist} activeId={p.activePl} nodes={p.playlists} />}>
          <div className={arrastrando ? 'side-pl-todas' : undefined} title={arrastrando ? T.soltarAca : undefined}>
            <PlaylistList nodes={p.playlists} ids={arrastrando ? listas.map((x) => x.id) : enBarra} activeId={p.activePl} onSelect={p.onOpenPlaylist}
              onDrop={(id, t) => { p.uso.usada(id); p.onDropToPlaylist(id, t) }} onDelete={p.onDeletePlaylist} />
          </div>
          {listas.length > 0 && (
            <button className={`side-item side-vertodas ${p.page === 'playlists' ? 'on' : ''}`} data-page="playlists" onClick={() => p.onPage('playlists')} title={T.verTodasTip}>
              <Icon name="list" className="side-ico" /><span className="side-label">{T.verTodas(listas.length)}</span><Icon name="chevron" size={11} />
            </button>
          )}
          {/* «Traer una lista» vive en la pestaña Playlists (D200, 13/12): acá las playlists se escuchan y se miran */}
        </Group>
        </>}
        {/* plegada de fábrica en una ventana baja (notebook), para que la barra entre sin scroll; se abre sola en una herramienta */}
        <Group id="herramientas" title={T.herramientas} tip={T.herramientasTip} cerradoDeFabrica={HERRAMIENTAS_PLEGADAS()} abierto={HERRAMIENTAS.includes(p.page)}>{HERRAMIENTAS.map((pg) => { const it = ITEM.get(pg); return it && item(it) })}</Group>
        {avanzado && <Group id="adv" title={T.avanzado} cerradoDeFabrica abierto={NAV_AVANZADO.some((it) => it.page === p.page)}>{NAV_AVANZADO.map((it) => item(it))}</Group>}
      </nav>

      {/* fijo abajo, siempre a la vista (en una ventana baja ya no se va con el scroll: 14/12) */}
      <div className="side-foot" role="toolbar" aria-label={T.pie}>
        <div className="side-iconos">
          {[NAV_HISTORY, NAV_TRASH, NAV_SETTINGS].map((it) => (
            <button key={it.page} data-page={it.page} className={`side-ico-btn side-pie-btn ${p.page === it.page ? 'on' : ''}`} onClick={() => p.onPage(it.page)} title={it.page === 'trash' && pap && pap.bytes > 0 ? `${it.label}: ${barraTip(pap)}` : `${it.label}: ${it.help}`} aria-label={it.label}>
              <Icon name={it.icon} /><span className="side-pie-label">{it.label}</span>{it.page === 'trash' && pap && pap.bytes > 0 && <span className={`count${pap.warn ? ' count-atencion' : ''}`}>{bytes(pap.bytes)}</span>}
            </button>
          ))}
        </div>
      </div>
    </aside>
  )
}
