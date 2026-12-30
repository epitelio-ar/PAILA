// Temas, sus colecciones y una playlist: la cabecera (qué es, cuánto hay, la Vista de DJ y el «⋯», o la de la playlist) y la tabla. El estado (qué se ve, qué está elegido) vive en los hooks de App.tsx y llega ya armado.
import type { EditableField, SmartRules, PlaylistNode } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { nombreLista, T } from './App.textos'
import BarraTemas from './BarraTemas'
import CabeceraLista from './CabeceraLista'
import type { Lugares } from './comandos'
import { OpcionEscanear } from './escanear'
import { bytes } from './format'
import { AnalizarFaltan } from './grilla'
import type { usePlaylists } from './hooks/usePlaylists'
import type { useSavedViews } from './hooks/useSavedViews'
import type { UsoSeleccion } from './hooks/useSelection'
import type { useTableView } from './hooks/useTableView'
import MenuMas from './MenuMas'
import { FiltroProblema, OpcionesTabla, useVerTabla } from './MenuTabla'
import PaginaPlaylist from './PaginaPlaylist'
import { PROBLEMS } from './problems'
import SinResultados from './SinResultados'
import { VistaDj } from './temaAcciones'
import type { usePlaylistsUso } from './playlistsUso'
import { toast } from './toast'
import TrackTable, { type useColumns } from './TrackTable'
import { EXCEL_TIP, GuardarVista, toExcel } from './ViewTools'
import { Info } from '@paila/diseno'
import { useState } from 'react'

interface Props {
  vista: ReturnType<typeof useTableView>
  sel: UsoSeleccion
  listas: ReturnType<typeof usePlaylists>
  vistas: ReturnType<typeof useSavedViews>
  columnas: ReturnType<typeof useColumns>
  stats: LibraryStats
  /** El tema que suena, para marcar su renglón. */
  sonando: number | null
  /** De dónde es la búsqueda si no es en todo (dondeBusca, buscarEn.ts), y cómo pasarla a toda tu música. */
  donde: string | null
  onBuscarEnTodo: () => void
  pendientes: Map<string, string | null>
  sinMusica: boolean
  /** PAILA está escaneando o analizando: no se puede escanear ahora. */
  ocupado: boolean
  /** Las pantallas y acciones de Ctrl+K: si la búsqueda no da temas, se ofrecen las que coinciden. */
  lugares: Lugares
  onEdit: (id: number, campo: EditableField, valor: string | null) => void
  onPlay: (id: number) => void
  onPlayPlaylist: (id: number) => void
  onDeletePlaylist: (id: number) => void
  onSacar: (playlist: number, ids: number[]) => void
  /** Las playlists fijadas en el costado. */
  uso: Pick<ReturnType<typeof usePlaylistsUso>, 'fijadas' | 'fijar'>
  /** Las ventanas de una playlist: mejorarla, limpiarla o juntarla con otra. */
  onVentana: (cual: 'mejorar' | 'limpiar' | 'juntar', node: PlaylistNode) => void
}

export default function Biblioteca({ vista, sel, listas, vistas, columnas, stats, sonando, donde, onBuscarEnTodo, pendientes, sinMusica, ocupado, lugares, onEdit, onPlay, onPlayPlaylist, onDeletePlaylist, onVentana, onSacar, uso }: Props) {
  const { kind, problem, setProblem, query, setQuery, sort, setSort, rows } = vista, { selected, elegidos, mirar, elegir, dragIds } = sel, [shown, toggleCol] = columnas
  const { activeNode: node, plIds, setPlIds, plAction } = listas
  const ver = useVerTabla(rows.ids.length)
  // «+2 ocultas», en la tabla, abre el «⋯» donde se eligen las columnas
  const [pedido, setPedido] = useState(0)
  const filtro = problem ? PROBLEMS.find((p) => p.key === problem)! : null
  const titulo = nombreLista(kind), cuenta = stats.counts[kind]
  // los elegidos que son de esta playlist (puede haber de otro lado: lo elegido no se pierde al cambiar de lista)
  const elegidosAca = node ? elegidos.lista.filter((id) => plIds.includes(id)) : []
  const enOrden = async (id: number) => { setPlIds(await window.paila.playlistTracks(id)); setSort({ key: 'order', dir: 1 }) }
  const todos = () => { setQuery(''); setProblem(null) }
  // buscando o con un filtro, cuántos quedaron y cómo volver a ver todos; si no, cuánto hay
  const algunos = query || filtro ? <>{T.soloN(rows.ids.length, query, filtro?.label ?? '')}{filtro && <Info tip={filtro.help} />} <button type="button" className="link" onClick={todos}>{T.verTodos}</button>{problem === 'no_grid' && <> <AnalizarFaltan /></>}</> : null
  const opciones = <OpcionesTabla ver={ver} shown={shown} onToggleCol={toggleCol} />
  return (
    <div className="page pagina-lista">
      {!node && (
        <CabeceraLista titulo={titulo} sub={algunos ?? (cuenta ? T.temasPeso(cuenta.n, kind === 'musica' && stats.discos ? T.discos(stats.discos) : '', bytes(cuenta.bytes)) + (cuenta.faltan ? T.yDesaparecidos(cuenta.faltan) : '') : '')}>
          <VistaDj />
          <MenuMas tip={T.masTip} clase="menu-tabla" pedido={pedido}>{(cerrar) => (<>
            <GuardarVista suggested={query || (filtro ? filtro.label : titulo)} active={vistas.views.find((v) => v.id === vistas.active)?.name ?? null} onSave={vistas.save} onListo={cerrar} />
            <button type="button" title={EXCEL_TIP} onClick={() => { cerrar(); void toExcel(rows.ids, shown, query ? T.hojaBusqueda(query) : kind === 'todo' ? T.hojaBiblioteca : titulo) }}>{T.aExcel}</button>
            <OpcionEscanear ocupado={ocupado} onListo={cerrar} />
            <hr />
            <FiltroProblema problem={problem} onProblem={setProblem} cuentas={kind === 'musica' ? stats.music.problems : null} />
            <hr />
            {opciones}
          </>)}</MenuMas>
        </CabeceraLista>
      )}
      {node && (
        <PaginaPlaylist key={node.id /* las reglas de una inteligente son cajas sueltas: sin esto quedaban las de la playlist anterior y se guardaban en esta */} node={node} buscando={algunos} opciones={opciones} pedido={pedido} mirado={selected != null && plIds.includes(selected)} elegidos={elegidosAca.length}
          onPlay={() => onPlayPlaylist(node.id)} fijada={uso.fijadas.includes(node.id)} onFijar={() => uso.fijar(node.id)}
          onRename={(n) => plAction(() => window.paila.renamePlaylist(node.id, n))}
          onDelete={() => onDeletePlaylist(node.id)}
          onHarmonic={async () => { await window.paila.harmonicSort(node.id); await enOrden(node.id); toast(T.harmonicListo, 'ok') }}
          onImprove={() => onVentana('mejorar', node)} onClean={() => onVentana('limpiar', node)} onMerge={() => onVentana('juntar', node)}
          onExport={async () => { const m = await window.paila.exportPlaylist(node.id); if (m) toast(m, 'ok') }} onExcel={() => toExcel(rows.ids, shown, node.name)}
          onRemoveTracks={() => onSacar(node.id, elegidosAca.length ? elegidosAca : selected != null ? [selected] : [])}
          onMove={async (dir) => { if (selected != null) { await window.paila.moveInPlaylist(node.id, selected, plIds.indexOf(selected) + dir); await enOrden(node.id) } }}
          onRules={(r: SmartRules) => plAction(() => window.paila.setPlaylistRules(node.id, r))} />
      )}
      {query && donde && <p className="small muted lista-donde">{T.buscandoSolo} <b>{donde}</b> <button type="button" className="link" onClick={onBuscarEnTodo}>{T.buscarEnTodo}</button></p>}
      <TrackTable rows={rows} sort={sort} onSort={(key) => setSort((p) => ({ key, dir: p.key === key ? (p.dir === 1 ? -1 : 1) : 1 }))}
        selected={selected} elegidos={elegidos} numerar={!!node} dragIds={dragIds} pending={pendientes} onEdit={onEdit} onSelect={mirar} onElegir={elegir} onOpen={onPlay} shown={shown} ver={ver} onOcultas={() => setPedido((n) => n + 1)} sonando={sonando} sinMusica={sinMusica}
        vacio={query.trim() ? <SinResultados query={query} lugares={lugares} onFue={() => setQuery('')} /> : undefined} />
      <BarraTemas elegidos={elegidos} />
    </div>
  )
}
