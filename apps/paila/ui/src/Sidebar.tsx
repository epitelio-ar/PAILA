// El costado: siempre el mismo en todas las pantallas. Tu música (los temas, los discos, los artistas, las playlists
// con las que fijaste debajo, lo que suena, las colecciones y tus vistas), las herramientas que más se usan, lo de DJ (con la Vista de DJ prendida) y, fijos abajo, Historial, Papelera y Configuración. Qué renglón se marca lo dice marco.ts.
import { useEffect, useRef, useState } from 'react'
import type { LibraryStats } from '@paila/shared/tableview'
import { KINDS, type CollectionKind, type PlaylistNode, type RootInfo } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import Anotar from './Anotar'
import { nombreLista } from './App.textos'
import { useFlechasBarra } from './barraTeclado'
import { n } from './format'
import type { useSavedViews } from './hooks/useSavedViews'
import { Icon, type IconName } from './icons'
import { herramientaMarcada, HERRAMIENTAS_A_MANO, SOLO_DJ } from './marco'
import { NAV_GROUPS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_PLAYLISTS, NAV_SETTINGS, NAV_TOP, NAV_TRASH, irASeccion, type NavItem, type PageKey } from './nav'
import { barraTip, usePapelera } from './papelera'
import { DRAG_TYPE, PlaylistList } from './Playlists'
import { fijadasDelCostado, type usePlaylistsUso } from './playlistsUso'
import { useProfile } from './profile'
import { soltarParaSeparar } from './separar-soltar'
import { sinConectar } from './sinConectar'
import { useAbierto } from './verDisco'
import { VistasLista, VISTA_TIP } from './ViewTools'

const T = textos({
  costado: { es: 'Tu música y herramientas', en: 'Your music and tools' },
  tuMusica: { es: 'Tu música', en: 'Your music' },
  todoTip: { es: 'Todos los archivos de audio de tus carpetas', en: 'All the audio files in your folders' },
  colecciones: { es: 'Colecciones', en: 'Collections' },
  coleccionesTip: { es: 'Lo que no es para escuchar todos los días: producción, inéditos, sets y lo que falta revisar', en: "What isn't everyday listening: production, unreleased, sets and what is left to review" },
  vistas: { es: 'Vistas guardadas', en: 'Saved views' },
  playlists: { es: 'Playlists', en: 'Playlists' },
  soltarAca: { es: 'Soltá el tema en la playlist', en: 'Drop the track on a playlist' },
  herramientas: { es: 'Herramientas', en: 'Tools' },
  todas: { es: 'Todas', en: 'All tools' },
  dj: { es: 'DJ', en: 'DJ' },
  pie: { es: 'Historial, papelera y configuración', en: 'History, trash and settings' },
  sinConectarTip: { es: 'Tus datos quedan guardados y vuelven cuando lo conectes. Tocá para ver tus discos.', en: 'Your data stays saved and comes back when you plug it in. Click to see your disks.' },
})

/** Las colecciones, debajo de «Temas» (que es la Música: donde abre la tabla). «Todo» suma lo demás. */
export const COLECCIONES: (CollectionKind | 'todo')[] = ['todo', 'produccion', 'proyectos', 'sets', 'revisar']
const KIND_ICON: Record<CollectionKind | 'todo', IconName> = { todo: 'disc', musica: 'note', produccion: 'layers', proyectos: 'folder', sets: 'headphones', revisar: 'alert', excluir: 'trash' }
const ITEM = new Map<PageKey, NavItem>([...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((it) => [it.page, it]))

/** Al arrastrar un tema: las fijadas, en su lugar, y las demás debajo. */
export const alArrastrar = (fijadas: number[], todas: number[]) => [...fijadas, ...todas.filter((id) => !fijadas.includes(id))]

/** Un renglón que abre y cierra lo de abajo; se acuerda cómo quedó. `aLaVista`: estás en algo de adentro: se abre solo, y se puede plegar igual. */
function Plegable({ id, titulo, tip, aLaVista, children }: { id: string; titulo: string; tip?: string; aLaVista: boolean; children: React.ReactNode }) {
  const key = `paila.costado.${id}`
  const [quiere, setQuiere] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  const [plegado, setPlegado] = useState(false)
  useEffect(() => setPlegado(false), [aLaVista])
  const abierto = aLaVista ? !plegado : quiere
  const tocar = () => { const v = !abierto; setQuiere(v); setPlegado(!v); try { localStorage.setItem(key, v ? '1' : '0') } catch { /* sin almacenamiento */ } }
  return (
    <>
      <button type="button" className="side-item chica side-plegable" aria-expanded={abierto} title={tip} onClick={tocar}><Icon name={abierto ? 'down' : 'chevron'} size={12} className="side-ico" /><span className="side-label">{titulo}</span></button>
      {abierto && <div className="side-adentro">{children}</div>}
    </>
  )
}

interface Props {
  page: PageKey
  onPage: (p: PageKey) => void
  kind: CollectionKind | 'todo'
  activePl: number | null
  onKind: (k: CollectionKind | 'todo') => void
  counts: LibraryStats['counts']
  /** Cuántos discos hay (los de la pantalla Discos). */
  discos: number
  /** Cuántos artistas muestra la pantalla Artistas al entrar. */
  artistas: number
  roots: RootInfo[]
  playlists: PlaylistNode[]
  onOpenPlaylist: (id: number) => void
  onDropToPlaylist: (id: number, trackIds: number[]) => void
  /** Borrar una playlist o carpeta (clic derecho o Supr, ya confirmado). */
  onDeletePlaylist: (id: number) => void
  /** Las vistas guardadas de la tabla (hooks/useSavedViews.ts). */
  vistas: ReturnType<typeof useSavedViews>
  /** Cuáles playlists fijaste. */
  uso: ReturnType<typeof usePlaylistsUso>
}

export default function Sidebar(p: Props) {
  // cuánto ocupa la papelera (se pone al día al cambiar de pantalla)
  const pap = usePapelera(p.page), { djTools } = useProfile()
  // un solo Tab para entrar y salir; adentro, flechas ↑↓ (barraTeclado.ts)
  const barra = useRef<HTMLElement>(null)
  useFlechasBarra(barra)
  // mientras se arrastran temas de la tabla se ven todas las playlists y «Separar voz», para soltarlos ahí
  const [arrastrando, setArrastrando] = useState(false), [sobre, setSobre] = useState(false)
  useEffect(() => {
    const ini = (e: DragEvent) => { if (e.dataTransfer?.types.includes(DRAG_TYPE)) setArrastrando(true) }
    const fin = () => { setArrastrando(false); setSobre(false) }
    window.addEventListener('dragstart', ini); window.addEventListener('dragend', fin); window.addEventListener('drop', fin)
    return () => { window.removeEventListener('dragstart', ini); window.removeEventListener('dragend', fin); window.removeEventListener('drop', fin) }
  }, [])
  // lo que está marcado, a la vista (con las colecciones abiertas o una ventana baja puede quedar corrido)
  useEffect(() => { barra.current?.querySelector<HTMLElement>('.side-scroll .side-item.on')?.scrollIntoView?.({ block: 'nearest' }) }, [p.page, p.kind, p.activePl])
  const soltable = {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); setSobre(true) } },
    onDragLeave: () => setSobre(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setSobre(false); try { soltarParaSeparar(JSON.parse(e.dataTransfer.getData(DRAG_TYPE))); p.onPage('separar') } catch { /* nada */ } },
  }
  const listas = p.playlists.filter((x) => x.kind !== 'folder')
  const fijadas = fijadasDelCostado(p.uso.fijadas, p.playlists), enCostado = arrastrando ? alArrastrar(fijadas, listas.map((x) => x.id)) : fijadas
  const abierta = p.page === 'library' ? p.activePl : null
  const herramienta = herramientaMarcada(p.page), unArtista = useAbierto()?.tipo === 'artista'
  const item = (it: NavItem, on: boolean, o: { clase?: string; label?: string; extra?: React.ReactNode } = {}) => (
    <button key={it.page} type="button" data-page={it.page} className={`side-item${on ? ' on' : ''}${o.clase ? ` ${o.clase}` : ''}`} aria-current={on ? 'page' : undefined} onClick={() => p.onPage(it.page)} title={it.help}>
      <Icon name={it.icon} className="side-ico" /><span className="side-label">{o.label ?? it.label}</span>{o.extra}
    </button>
  )
  const cuantos = (k: CollectionKind | 'todo') => p.counts[k]?.n ?? 0 // sin renglón: ninguno de esa clase
  // con una vista guardada a la vista, se marca la vista y no la colección
  const enTemas = p.page === 'library' && p.activePl == null, viendo = (k: CollectionKind | 'todo') => enTemas && p.kind === k && !p.vistas.active
  const sueltos = p.roots.filter((r) => !r.available)

  return (
    <aside className="side" ref={barra}>
      <nav className="side-scroll" aria-label={T.costado}>
        <h2 className="side-rotulo">{T.tuMusica}</h2>
        <button type="button" data-page="library" className={`side-item${viendo('musica') ? ' on' : ''}`} aria-current={viendo('musica') ? 'page' : undefined} onClick={() => p.onKind('musica')} title={KINDS.musica.help}>
          <Icon name="note" className="side-ico" /><span className="side-label">{nombreLista('musica')}</span><span className="count">{n(cuantos('musica'))}</span>
        </button>
        {item(ITEM.get('discos')!, p.page === 'discos' || (p.page === 'disco' && !unArtista), { extra: <span className="count">{n(p.discos)}</span> })}
        {item(ITEM.get('artistas')!, p.page === 'artistas' || (p.page === 'disco' && unArtista), { extra: <span className="count">{n(p.artistas)}</span> })}
        {/* sin número (el autor, 26/12). Con una playlist abierta que no está fijada, se marca este renglón */}
        {item(NAV_PLAYLISTS, p.page === 'playlists' || (abierta != null && !enCostado.includes(abierta)), { label: T.playlists })}
        {enCostado.length > 0 && (
          <div className={`side-adentro${arrastrando ? ' side-pl-todas' : ''}`} title={arrastrando ? T.soltarAca : undefined}>
            <PlaylistList nodes={p.playlists} ids={enCostado} activeId={abierta} fijadas={fijadas} onFijar={p.uso.fijar} onSelect={p.onOpenPlaylist}
              onDrop={(id, t) => { p.uso.usada(id); p.onDropToPlaylist(id, t) }} onDelete={p.onDeletePlaylist} />
          </div>
        )}
        {item(ITEM.get('escuchando')!, p.page === 'escuchando')}
        <Plegable id="colecciones" titulo={T.colecciones} tip={T.coleccionesTip} aLaVista={enTemas && p.kind !== 'musica' && !p.vistas.active}>
          {COLECCIONES.map((k) => (
            <button key={k} type="button" className={`side-item${viendo(k) ? ' on' : ''}`} onClick={() => p.onKind(k)} title={k === 'todo' ? T.todoTip : KINDS[k].help}>
              <Icon name={KIND_ICON[k]} className={`side-ico${k === 'revisar' && cuantos(k) > 0 ? ' side-ico-atencion' : ''}`} /><span className="side-label">{nombreLista(k)}</span><span className="count">{n(cuantos(k))}</span>
            </button>
          ))}
        </Plegable>
        {p.vistas.views.length > 0 && (
          <Plegable id="vistas" titulo={T.vistas} tip={VISTA_TIP} aLaVista={enTemas && !!p.vistas.active}>
            <VistasLista views={p.vistas.views} active={p.page === 'library' ? p.vistas.active : null} onApply={p.vistas.apply} onRemove={p.vistas.remove} onRename={p.vistas.rename} />
          </Plegable>
        )}

        <h2 className="side-rotulo">{T.herramientas}</h2>
        {HERRAMIENTAS_A_MANO.map((pg) => item(ITEM.get(pg)!, herramienta === pg, { clase: 'chica' }))}
        {arrastrando && <div className={`side-item chica side-soltar${sobre ? ' drop' : ''}`} {...soltable}><Icon name="layers" className="side-ico" /><span className="side-label">{ITEM.get('separar')!.label}</span></div>}
        {item(NAV_HERRAMIENTAS, herramienta === 'herramientas', { clase: 'chica', label: T.todas })}
        {djTools && <><h2 className="side-rotulo">{T.dj}</h2>{[...SOLO_DJ].map((pg) => item(ITEM.get(pg)!, herramienta === pg, { clase: 'chica' }))}</>}
        <Anotar page={p.page} />
      </nav>

      {/* fijo abajo, siempre a la vista */}
      <div className="side-foot">
        {sueltos.map((r) => <button key={r.id} type="button" className="side-item chica side-disco" title={`${r.path}\n${T.sinConectarTip}`} onClick={() => irASeccion('cfg-discos', () => p.onPage('settings'))}><Icon name="hdd" className="side-ico" /><span className="side-label">{sinConectar(r)}</span></button>)}
        <div className="side-iconos" role="toolbar" aria-label={T.pie}>
          {[NAV_HISTORY, NAV_TRASH, NAV_SETTINGS].map((it) => {
            const peso = it.page === 'trash' && pap && pap.bytes > 0 ? pap : null
            return (
              <button key={it.page} type="button" data-page={it.page} className={`side-pie-btn${p.page === it.page ? ' on' : ''}`} aria-current={p.page === it.page ? 'page' : undefined} onClick={() => p.onPage(it.page)} title={peso ? `${it.label}: ${barraTip(peso)}` : `${it.label}: ${it.help}`}>
                <Icon name={it.icon} size={18} /><span className="side-pie-label">{it.label}</span>{peso?.warn && <i className="side-pie-ojo" aria-hidden />}
              </button>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
