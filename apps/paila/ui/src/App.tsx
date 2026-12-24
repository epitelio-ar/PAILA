// Ventana principal: barra de arriba (búsqueda y escaneo), barra lateral, la página elegida, paneles de detalle y ventanas.
// El estado vive en hooks por área (ui/src/hooks/): biblioteca, cambios pendientes, playlists, vista de la tabla,
// selección y eventos de la ventana.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { KINDS, type CollectionKind, type PlaylistNode, type SmartRules, type TagAction, type RootInfo, type ScanStatus, type Track } from '@paila/shared/types'
import Wizard from './Wizard'
import TrackTable, { useColumns } from './TrackTable'
import { TablaAcciones, toExcel } from './ViewTools'
import { useSavedViews } from './hooks/useSavedViews'

/** Un rekordbox.xml soltado en la ventana va a Rekordbox (traer tus playlists), no a "Traer una lista". */
const isXml = (p: string) => /\.xml$/i.test(p)
import Home from './Home'
import Detail from './Detail'
import MenuTema from './MenuTema'
import { useReproducir } from './hooks/useReproducir'
import { ElegidosSuenan } from './ElegidosSuenan'
import { useVerGrilla } from './verGrilla'
import Player from './Player'
import ChangesBar from './ChangesBar'
import { mirarUso } from '@paila/diseno'
import MultiEdit from './MultiEdit'
import { Duplicates, TrashPage } from './Cleanup'
import Organize from './Organize'; import Ordenar from './Ordenar'
import FolderPlaylists from './FolderPlaylists'
import RekordboxPage from './Rekordbox'
import SetBuilder from './SetBuilder'
import SepararVoz from './SepararVoz'
import GrillaPagina from './GrillaPagina'
import PaginaDisco from './PaginaDisco'
import TrackId from './TrackId'
import Comprimidos from './Comprimidos'
import Wishlist from './Wishlist'; import Sonido from './Sonido'
import Albums from './Albums'
import Volume from './Volume'
import Silencios from './Silencios'
import Requests from './Requests'
import Inbox from './Inbox'
import Space from './Space'
import NombresYTags from './NombresYTags'
import Genres from './Genres'
import Settings from './Settings'
import Stats from './Stats'
import AtajosAyuda from './AtajosAyuda'
import Replace from './Replace'
import History from './History'
import { CleanModal, ExportModal, ImproveModal, MergeModal } from './PlaylistTools'
import Carry from './Carry'
import { AddToPlaylist, PlaylistBar } from './Playlists'
import Sidebar from './Sidebar'
import { DiscosPie } from './SidePie'
import CommandPalette from './CommandPalette'
import { ToastHost, toast } from './toast'
import UpdateNotice from './UpdateNotice'
import AvisoChequeo from './AvisoChequeo'
import { Icon } from './icons'
import { JobsChip } from './jobs'; import Pestanas from './Pestanas'; import BarraAnalisis from './BarraAnalisis'
import logo from './assets/logo.png'
import { PAGINA_DE_TRABAJO, alIrATrabajo, antesDe, paginaAlRecargar, type PageKey } from './nav'
import { useEta } from './eta'
import { PROBLEMS } from './problems'
import { CalcularFaltan } from './grilla'
import { bytes, n } from './format'
import { T } from './App.textos'
import { useLibrary } from './hooks/useLibrary'
import { useChanges } from './hooks/useChanges'
import { usePlaylists } from './hooks/usePlaylists'
import { usePlaylistsUso } from './playlistsUso'
import PlaylistsPage from './PlaylistsPage'
import { useTableView } from './hooks/useTableView'
import { useSelection, useSigueLoQueSuena } from './hooks/useSelection'
import Inspector from './Inspector'; import { useAbrirFicha } from './ficha'
import ColaAnalisis from './ColaAnalisis'
import RegistroOps from './RegistroOps'
import Muestrario from '@paila/diseno/muestrario'
import { useWindowEvents } from './hooks/useWindowEvents'
import { useIntensityNotices } from './Intensity'
import { useProfile } from './profile'
import DjOffer from './DjOffer'
import { irAlContenido, useFocoEnPantalla, useIrA } from './atajos'
import Recorrido, { pedirRecorrido } from './Recorrido'
import Anotar from './Anotar'
import { alBuscar, dondeBusca } from './buscarEn'; import Buscador from './Buscador'
import { seccionDe } from './secciones'
import EmptyState from './EmptyState'

type View = { mode: 'library' } | { mode: 'add' } | { mode: 'adjust'; root: RootInfo }
/** Escanear: si otra operación está moviendo o escribiendo archivos, PAILA dice qué y no escanea. */
const startScan = () => window.paila.scanStart().then((why) => { if (why) toast(why, 'error') })

export default function App() {
  const [view, setView] = useState<View>({ mode: 'library' })
  const { checkOffer } = useProfile()
  const [page, setPageRaw] = useState<PageKey>(() => paginaAlRecargar() ?? 'home')
  // de dónde se vino a "Escuchando" (para volver con Esc)
  const [before, setBefore] = useState<PageKey>('home')
  const setPage = (p: PageKey) => { setBefore(antesDe(before, page, p)); setPageRaw(p) }
  useIrA(setPage)
  // con el modo creador: cada clic y cada tramo de scroll van al registro de uso (@paila/diseno uso.ts; `npm run uso`)
  const paginaActual = useRef(page); paginaActual.current = page
  useEffect(() => {
    let parar: (() => void) | null = null, vivo = true
    void window.paila.creadorActivo().then((on) => { if (on && vivo) parar = mirarUso(() => paginaActual.current, (e) => { void window.paila.creadorUso(e).catch(() => null) }) }).catch(() => null)
    return () => { vivo = false; parar?.() }
  }, [])
  const [upNext, setUpNext] = useState<number[]>([])
  const [usbFor, setUsbFor] = useState<PlaylistNode | null>(null)
  const [improveFor, setImproveFor] = useState<PlaylistNode | null>(null)
  const [cleanFor, setCleanFor] = useState<PlaylistNode | null>(null)
  const [mergeFor, setMergeFor] = useState<PlaylistNode | null>(null)
  const [replacing, setReplacing] = useState<Track | null>(null)
  const [replaceFile, setReplaceFile] = useState<string | undefined>(undefined)

  const library = useLibrary()
  const { state, scan, stats, counts, version, loadTracks, refresh, trackById } = library
  const { pending, setPending, ultimo, loadChanges, alProponer, stage, descartar, asResult } = useChanges(loadTracks)
  // lo último del Historial puede cambiar desde cualquier pantalla (organizar, reemplazar…): se vuelve a pedir al cambiar de pantalla
  useEffect(() => { void loadChanges('pasar') }, [page, loadChanges])
  const { plNodes, setPlNodes, activePl, setActivePl, plIds, setPlIds, activeNode, reloadPlaylists, addToPlaylist, plAction } = usePlaylists(version)
  const { kind, setKind, problem, setProblem, query, setQuery, sort, setSort, rows } = useTableView(library, activePl != null ? plIds : null)
  const { selected, setSelected, multi, setMulti, onSelect, picked, pickedCount, dragIds } = useSelection(rows)
  const verFicha = (id: number) => { setSelected(id); setMulti(new Set()) }; useAbrirFicha(verFicha) // la ficha desde cualquier pantalla, al costado (ficha.tsx)
  const [shown, toggleCol, setCols] = useColumns()
  const vistas = useSavedViews({ kind, setKind, problem, setProblem, query, setQuery, sort, setSort }, { shown, setAll: setCols }, () => { setActivePl(null); setPage('library') }, activePl != null)
  const [listPath, setListPath] = useState<{ path: string; at: number } | null>(null)
  const { dropped, setDropped, dragging, palette, setPalette } = useWindowEvents(() => setPage('inbox'), (p) => { setListPath({ path: p, at: Date.now() }); setPage(isXml(p) ? 'rekordbox' : 'requests') }, () => setPage('muestrario'))
  useIntensityNotices()
  const scanning = !!(scan ?? state?.scan)?.running
  useEffect(() => { if (!scanning) checkOffer() }, [scanning, checkOffer])
  // "Ver en PAILA" desde NAPIA: la Bandeja, mostrando solo lo que llegó a esa carpeta
  const [bandejaDe, setBandejaDe] = useState<string | null>(null), [rastroDe, setRastroDe] = useState<{ id: string; at: number } | null>(null) // "#lista": dónde quedó lo bajado (Sonido)
  useEffect(() => {
    const ir = (f: string) => { if (f.startsWith('#')) { setRastroDe({ id: f.slice(1), at: Date.now() }); setPageRaw('sonido') } else if (f.startsWith('?')) { setKind('todo'); setProblem(null); setActivePl(null); setQuery(f.slice(1)); setPageRaw('library') } else { setBandejaDe(f); setPageRaw('inbox') } }
    void window.paila.bandejaPedida().then((f) => { if (f) ir(f) })
    void window.paila.rekordboxPedido().then((f) => { if (f) { setListPath({ path: f, at: Date.now() }); setPageRaw('rekordbox') } })
    // desde la pantalla misma (el aviso «NAPIA terminó…»): `detail` es la carpeta, o '' para toda la Bandeja
    const irDe = (e: Event) => ir((e as CustomEvent<string>).detail ?? '')
    window.addEventListener('paila:ir-bandeja', irDe)
    const sinBuscar = alBuscar(({ q, sort }) => { ir(`?${q}`); if (sort) setSort(sort) }), sinIr = window.paila.onIrBandeja(ir); return () => { sinBuscar(); sinIr(); window.removeEventListener('paila:ir-bandeja', irDe) }
  }, [])
  const eta = useEta(scan || ({ running: false, paused: false, job: null, phase: '', toProbe: 0, probed: 0, startedAt: null } as ScanStatus))

  const pendingMap = useMemo(() => new Map(pending.map((c) => [`${c.fileId}:${c.field}`, c.after])), [pending])
  // reproducir: la lista de la que sigue es la que se está viendo (búsqueda, colección o playlist), si el tema sale de Tu música
  const viewLabel = activeNode ? T.laPlaylist(activeNode.name) : query ? T.tuBusqueda(query) : kind === 'todo' ? T.todaBiblioteca : KINDS[kind].label
  const { playReq, setPlayReq, playingId, setPlayingId, playId, queueIds } = useReproducir({ ids: rows.ids, label: viewLabel, enTuMusica: page === 'library' || page === 'ficha' })
  // el tema elegido y el que suena pueden no estar a la vista (en una biblioteca grande se piden aparte)
  useEffect(() => { const want = [selected, playingId].filter((x): x is number => x != null); if (want.length) rows.need(want) }, [selected, playingId, rows]); useSigueLoQueSuena(playingId, selected, setSelected)
  const selectedTrack = (selected != null && rows.get(selected)) || null
  useVerGrilla(playingId, rows.ids, viewLabel, setPlayReq, setPage)
  const note = (m: string | null, kind: 'ok' | 'info' | 'error' = 'ok') => { if (m) toast(m, kind) }
  useFocoEnPantalla(page)
  const showLibrary = (k: CollectionKind | 'todo') => { setKind(k); setProblem(null); setActivePl(null); setSort((s) => (s.key === 'order' ? { key: 'artist', dir: 1 } : s)); setPage('library') }
  const uso = usePlaylistsUso()
  useEffect(() => { if (activePl != null) uso.usada(activePl) }, [activePl, uso.usada])
  const importPlaylist = async () => { const m = await window.paila.importPlaylist(); if (m) { note(m); setPlNodes(await window.paila.playlists()) } }
  const playPlaylist = async (id: number) => { const ids = await window.paila.playlistTracks(id); const pl = plNodes.find((x) => x.id === id); if (ids.length) setPlayReq({ kind: 'play', id: ids[0], ids, label: T.laPlaylist(pl?.name ?? ''), at: Date.now(), todo: true }); else toast(T.playlistVacia(pl?.name ?? ''), 'info') }
  const openPlaylist = (id: number) => { setActivePl(id); setProblem(null); setQuery(''); setSort({ key: 'order', dir: 1 }); setPage('library') }
  /** Borra una playlist (o carpeta) ya confirmada; si la abierta era esa o estaba adentro, vuelve a la biblioteca. */
  const deletePlaylist = (id: number) => plAction(async () => {
    const t = await window.paila.deletePlaylist(id)
    if (activePl != null && !t.some((n) => n.id === activePl)) { setActivePl(null); setSort({ key: 'artist', dir: 1 }) }
    return t
  })

  // la ficha (o lo elegido) va al costado salvo en la ficha grande y en Escuchando, que ocupa todo el centro y la tapaba
  const alCostado = page !== 'ficha' && page !== 'escuchando'

  if (!state) return <div className="wizard center"><div className="spinner" /></div>
  if (view.mode === 'add' || !state.roots.length) {
    return <><Wizard primera={!state.roots.length} onDone={() => { if (!state.roots.length) pedirRecorrido(); setView({ mode: 'library' }); refresh() }} onCancel={state.roots.length ? () => setView({ mode: 'library' }) : undefined} /><UpdateNotice /></>
  }
  if (view.mode === 'adjust') {
    return <Wizard existing={view.root} onDone={() => { setView({ mode: 'library' }); refresh() }} onCancel={() => setView({ mode: 'library' })} />
  }

  const s = scan || state.scan

  // Las pantallas que son solo su componente (la ficha, el avance, el inicio y la biblioteca se arman abajo).
  const screens: Partial<Record<PageKey, () => ReactNode>> = {
    escuchando: () => <div className="page" />,
    muestrario: () => <Muestrario />,
    inspector: () => <Inspector elegido={selected} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.inspeccionado, at: Date.now() })} onOpen={(id) => { setSelected(id); setPage('ficha') }} />,
    cola: () => <ColaAnalisis onInspect={(id) => { setSelected(id); setPage('inspector') }} />,
    registro: () => <RegistroOps />,
    carry: () => <Carry playlists={plNodes} todos={counts.musica?.n ?? 0} selection={picked ? picked.map((t) => t.id) : selected != null ? [selected] : []} onGo={setPage} />,
    generos: () => <Genres onStaged={alProponer} onGo={setPage} />,
    settings: () => <Settings onGo={setPage} roots={state.roots} onAdjust={(r) => setView({ mode: 'adjust', root: r })} onAddFolder={() => setView({ mode: 'add' })} />,
    stats: () => <Stats />,
    space: () => <Space onChanged={loadTracks} pending={pending} onStaged={alProponer} />,
    inbox: () => <Inbox onSonido={() => setPage('sonido')} soloDe={bandejaDe} onVerTodo={() => setBandejaDe(null)} dropped={dropped} onClearDropped={() => setDropped([])} onReplace={(id, file) => { void trackById(id).then((t) => { if (t) { setReplaceFile(file); setReplacing(t) } }) }} />,
    sonido: () => <Sonido sinMusica={!counts.musica?.n} rastro={rastroDe} onGo={setPage} onStaged={alProponer} onApply={(vistos) => asResult(() => window.paila.applyChanges(vistos))} />, wishlist: () => <Wishlist />,
    albums: () => <Albums onGo={setPage} onStaged={alProponer} onDescartar={descartar} />,
    volumen: () => <Volume onStaged={alProponer} />,
    silencios: () => <Silencios onStaged={alProponer} />,
    requests: () => <Requests onGo={setPage} onOpenPlaylist={openPlaylist} onPlaylistsChanged={() => reloadPlaylists()} openPath={listPath && !isXml(listPath.path) ? listPath : null} />,
    tidy: () => <NombresYTags total={stats.music.total} onStaged={alProponer} onGo={setPage} />,
    rekordbox: () => <RekordboxPage playlists={plNodes} onPlaylistsChanged={() => reloadPlaylists()} onGo={setPage} onStaged={alProponer} openXml={listPath && isXml(listPath.path) ? listPath : null} />,
    separar: () => <SepararVoz onPlay={playId} />,
    grilla: () => <GrillaPagina playlists={plNodes} />,
    disco: () => <PaginaDisco tracks={library.tracks} big={library.big} version={version} onSalir={() => setPage(before)} />,
    setbuilder: () => <SetBuilder playlists={plNodes} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.tuEnergia, at: Date.now() })} onChanged={loadTracks} />,
    tracklist: () => <TrackId onStaged={alProponer} />,
    comprimidos: () => <Comprimidos pending={pending} onStaged={alProponer} />,
    playlists: () => <PlaylistsPage nodes={plNodes} fijadas={uso.fijadas} recientes={uso.recientes} onFijar={uso.fijar} onOpen={openPlaylist} onPlay={playPlaylist} onMerge={setMergeFor}
      onDrop={addToPlaylist} onDelete={deletePlaylist} onImport={importPlaylist} onGo={setPage}
      onCreate={(name, k, parentId) => plAction(async () => { const t = await window.paila.createPlaylist(name, k, parentId); const mine = t.filter((x) => x.name === name).pop(); if (mine && mine.kind !== 'folder' && parentId == null) openPlaylist(mine.id); return t })} />,
    folderpl: () => <FolderPlaylists onCreated={() => reloadPlaylists()} />,
    ordenar: () => <Ordenar onApply={(vistos, o) => asResult(() => window.paila.applyChanges(vistos, o))} onStaged={alProponer} onGo={setPage} onPlay={playId} />,
    organize: () => <Organize stats={stats} onGo={setPage} pending={pending} onStaged={alProponer} />,
    dups: () => <Duplicates total={stats.music.total} pending={pending} onStaged={alProponer} roots={state.roots} />,
    trash: () => <TrashPage onChanged={loadTracks} />,
    history: () => <History onChanged={() => { loadTracks(); loadChanges() }} />,
  }
  // sin música (base nueva o carpeta vacía), Ordenar y Sonido muestran solo el mismo aviso que el Inicio: antes cada pantalla preguntaba
  // cosas sin temas («¿Cómo querés tus carpetas?», botones de exportar apagados): pasada de diseño 13/12, P10
  const vacia = !s.running && (counts.todo?.n ?? 0) === 0 && ['ordenar', 'sonido'].includes(seccionDe(page)?.id ?? '')
  const screen = vacia ? () => <div className="page"><EmptyState title={T.sinMusicaT}>{T.sinMusica}</EmptyState></div> : screens[page]

  return (
    <div className={`app ${alCostado && (selectedTrack || pickedCount > 1) ? 'with-detail' : ''}`}>
      <header className="top"><button className="saltar" onClick={irAlContenido}>{T.saltar}</button>
        <button type="button" className="brand" title={T.irInicio} onClick={() => setPage('home')}><img src={logo} alt="" /><span className="brand-name">PAILA</span></button>
        <Buscador query={query} onQuery={(q) => { setQuery(q); setPage('library') }} onTodo={() => showLibrary('todo')}
          donde={dondeBusca({ playlist: activeNode?.name ?? null, coleccion: kind === 'todo' ? null : KINDS[kind].label, filtro: problem ? PROBLEMS.find((p) => p.key === problem)!.label : null })} />
        <JobsChip onGo={(k) => { if (PAGINA_DE_TRABAJO[k]) { alIrATrabajo(k, page); setPage(PAGINA_DE_TRABAJO[k]) } }} />
        <Anotar page={page} />
        <BarraAnalisis s={s} eta={eta} onEscanear={() => startScan()} />
      </header><Pestanas page={page} onPage={setPage} stats={stats} scan={s} />

      <Sidebar
        page={page} onPage={setPage} kind={kind} activePl={activePl} onKind={showLibrary} counts={counts} droppedCount={dropped.length} propone={pending.filter((c) => c.sola && !c.error).length}
        playlists={plNodes} onOpenPlaylist={openPlaylist} onDropToPlaylist={addToPlaylist} onDeletePlaylist={deletePlaylist} vistas={vistas} uso={uso}
        onCreatePlaylist={(name, k, parentId) => plAction(async () => { const t = await window.paila.createPlaylist(name, k, parentId); const mine = t.filter((x) => x.name === name).pop(); if (mine && mine.kind !== 'folder') openPlaylist(mine.id); return t })}
        onImportPlaylist={importPlaylist} />

      <main className="main" tabIndex={-1}>
        <ChangesBar pending={pending} ultimo={ultimo} analyzing={s.running && s.job === 'analysis'} enOrdenar={page === 'ordenar'} sinPropone={['ordenar', 'sonido'].includes(seccionDe(page)?.id ?? '')} onOrdenar={() => setPage('ordenar')}
          avisos={[...s.warnings.slice(0, 3), ...(s.warnings.length > 3 ? [T.avisosMas(s.warnings.length - 3)] : [])]}
          onApply={(vistos, o) => asResult(() => window.paila.applyChanges(vistos, o))}
          onDiscard={descartar}
          onUndo={(e) => asResult(() => window.paila.historyUndo(e.kind, e.id))} />
        {page === 'ficha' ? (
          <div className="page ficha-page">
            <button className="link" onClick={() => setPage(before === 'ficha' ? 'library' : before)}><Icon name="chevron" size={13} className="vuelta" /> {T.volver}</button>
            {selectedTrack ? <Detail grande t={selectedTrack} onReplace={() => setReplacing(selectedTrack)} onPlay={playId} onQueue={(where) => queueIds([selectedTrack.id], where)} pending={pending.filter((c) => c.fileId === selectedTrack.id)} onCoverStaged={alProponer} onStage={(f, v) => stage([selectedTrack.id], f, v)} />
              : <p className="muted">{T.elegiTema}</p>}
          </div>
        ) : screen ? screen() : page === 'home' ? (
          <Home stats={stats} scan={s} playlists={plNodes} pendientes={pending} playingId={playingId} upNext={upNext} onGo={setPage} onOpenPlaylist={openPlaylist}
            onPlayPlaylist={playPlaylist}
            onPlayAlbum={async (id, name) => { const ids = await window.paila.playerAlbum(id); setPlayReq({ kind: 'play', id: ids[0] ?? id, ids, label: T.elDisco(name), at: Date.now(), todo: true }) }}
            onProblem={(p) => { setKind('musica'); setProblem(p); setPage('library') }} onRevisar={() => showLibrary('revisar')} />
        ) : (<>
        {!activeNode && (
          <div className="biblio-cab">
            <span className="titulo">{query ? T.busqueda : kind === 'todo' ? T.todaBibliotecaTitulo : KINDS[kind].label}</span>
            <span className="muted num">{query ? T.busquedaN(query, rows.ids.length) : problem ? T.busquedaN(PROBLEMS.find((p) => p.key === problem)!.label, rows.ids.length) : T.temasPeso(counts[kind]?.n ?? rows.ids.length, bytes(counts[kind]?.bytes ?? 0)) + (counts[kind]?.faltan ? T.yDesaparecidos(counts[kind].faltan) : '')}</span>
            <TablaAcciones suggested={query || (problem ? PROBLEMS.find((p) => p.key === problem)!.label : kind === 'todo' ? T.todaBibliotecaTitulo : KINDS[kind].label)} active={vistas.views.find((v) => v.id === vistas.active)?.name ?? null}
              onSave={vistas.save} onExcel={() => toExcel(rows.ids, shown, query ? T.hojaBusqueda(query) : kind === 'todo' ? T.hojaBiblioteca : KINDS[kind].label)} />
          </div>
        )}
        {problem && (
          <div className="filter-bar">
            {T.mostrandoSolo} <b>{PROBLEMS.find((p) => p.key === problem)!.label}</b> {T.en} {kind === 'todo' ? T.todaBiblioteca : KINDS[kind].label}
            <span className="muted"> · {PROBLEMS.find((p) => p.key === problem)!.help}</span>{problem === 'no_grid' && <> <CalcularFaltan /></>}
            <button className="link" onClick={() => setProblem(null)}>{T.quitarFiltro} <Icon name="close" size={14} /></button>
          </div>
        )}
        {activeNode && (
          <PlaylistBar key={activeNode.id /* las reglas de una inteligente son cajas sueltas: sin esto quedaban las de la playlist anterior y se guardaban en esta */} node={activeNode} selectedInList={selected != null && plIds.includes(selected)}
            onPlay={() => { if (plIds.length) setPlayReq({ kind: 'play', id: plIds[0], ids: plIds, label: T.laPlaylist(activeNode.name), at: Date.now(), todo: true }); else toast(T.playlistVacia(activeNode.name), 'info') }}
            onRename={(n) => plAction(() => window.paila.renamePlaylist(activeNode.id, n))}
            onDelete={() => deletePlaylist(activeNode.id)}
            onHarmonic={async () => { await window.paila.harmonicSort(activeNode.id); setPlIds(await window.paila.playlistTracks(activeNode.id)); setSort({ key: 'order', dir: 1 }); note(T.harmonicListo) }} onUsb={() => setUsbFor(activeNode)} onImprove={() => setImproveFor(activeNode)} onClean={() => setCleanFor(activeNode)} onMerge={() => setMergeFor(activeNode)}
            onExport={async () => { const m = await window.paila.exportPlaylist(activeNode.id); if (m) note(m) }} onExcel={() => toExcel(rows.ids, shown, activeNode.name)}
            onRemoveTracks={async () => { if (selected != null) { await window.paila.removeFromPlaylist(activeNode.id, multi.size > 1 ? [...multi] : [selected]); setPlNodes(await window.paila.playlists()) } }}
            onMove={async (dir) => { if (selected != null) { const i = plIds.indexOf(selected); await window.paila.moveInPlaylist(activeNode.id, selected, i + dir); setPlIds(await window.paila.playlistTracks(activeNode.id)); setSort({ key: 'order', dir: 1 }) } }}
            onRules={(r: SmartRules) => plAction(() => window.paila.setPlaylistRules(activeNode.id, r))} />
        )}
        <TrackTable
          rows={rows}
          sort={sort}
          onSort={(key) => setSort((p) => ({ key, dir: p.key === key ? (p.dir === 1 ? -1 : 1) : 1 }))}
          selected={selected}
          multi={multi}
          dragIds={dragIds}
          pending={pendingMap}
          onEdit={(id, f, v) => stage([id], f, v)}
          onSelect={onSelect}
          onOpen={playId}
          shown={shown}
          onToggleCol={toggleCol} sinMusica={!s.running && counts.todo.n === 0}
        />
        </>)}
      </main>

      {alCostado && pickedCount > 1 && (
        <aside className="detail">
          <button className="close" onClick={() => setMulti(new Set())} title={T.cerrar}><Icon name="close" size={14} /></button>
          {!picked ? <div className="center"><div className="spinner" /><p className="muted small">{T.cargando(n(pickedCount))}</p></div> : (<>
          <ElegidosSuenan ids={picked.map((t) => t.id)} />
          <AddToPlaylist nodes={plNodes} onAdd={(id) => addToPlaylist(id, picked.map((t) => t.id))} />
          <MultiEdit tracks={picked} pending={pending} onClose={() => setMulti(new Set())}
            onStage={stage}
            onAction={async (a: TagAction) => { const n = await window.paila.runAction(picked.map((t) => t.id), a); setPending(await window.paila.pendingChanges()); return n }} />
          </>)}
        </aside>
      )}
      {alCostado && pickedCount <= 1 && selectedTrack && (
        <aside className="detail">
          <button className="close" onClick={() => setSelected(null)} title={T.cerrar}><Icon name="close" size={14} /></button>
          <AddToPlaylist nodes={plNodes} onAdd={(id) => addToPlaylist(id, [selectedTrack.id])} />
          <Detail t={selectedTrack} onReplace={() => setReplacing(selectedTrack)} onPlay={playId} onQueue={(where) => queueIds([selectedTrack.id], where)} pending={pending.filter((c) => c.fileId === selectedTrack.id)} onCoverStaged={alProponer} onStage={(f, v) => stage([selectedTrack.id], f, v)} onGrande={() => setPage('ficha')} />
        </aside>
      )}

      {usbFor && <ExportModal node={usbFor} onClose={() => setUsbFor(null)} />}
      {cleanFor && <CleanModal node={cleanFor} onClose={() => setCleanFor(null)} onDone={() => { reloadPlaylists(); void window.paila.playlistTracks(cleanFor.id).then(setPlIds) }} />}
      {mergeFor && <MergeModal node={mergeFor} all={plNodes} onClose={() => setMergeFor(null)} onDone={(id) => { reloadPlaylists(); setActivePl(id) }} />}
      {improveFor && <ImproveModal node={improveFor} onClose={() => setImproveFor(null)} onDone={() => reloadPlaylists()} />}
      {/* los avisos flotantes, en una sola columna (antes se apilaban uno encima del otro) y a la izquierda de la ficha, sin taparla */}
      <div className="avisos-lado"><div id="lugar-paneles" className="lugar-paneles" /><ToastHost /><UpdateNotice /><AvisoChequeo onGo={setPage} /><DjOffer /></div>
      <MenuTema playlists={plNodes} primero={[...uso.fijadas, ...uso.recientes]} onAddToPlaylist={addToPlaylist} />
      <Recorrido listo={!s.running && counts.todo.n > 0} onPage={setPage} />
      {palette && <CommandPalette playlists={plNodes} scanning={s.running} onClose={() => setPalette(false)} onPage={(p) => { setPage(p); }} onPlaylist={openPlaylist} onScan={() => startScan()} onReanalyze={selected != null ? () => { void window.paila.advReanalyze(selected).then((m) => toast(m, 'ok')) } : undefined} />}
      {dragging && <div className="drop-overlay">{T.soltar}</div>}
      {replacing && <Replace track={replacing} initialFile={replaceFile} onClose={() => { setReplacing(null); setReplaceFile(undefined) }} onDone={() => { loadTracks(); loadChanges() }} />}

      <Player request={playReq} selected={selected} onPlaySelected={() => selected != null && playId(selected)} onEnqueueSelected={(where) => selected != null && queueIds(dragIds(selected), where)} onCurrent={setPlayingId}
        expanded={page === 'escuchando'} onExpand={(open) => setPage(open ? 'escuchando' : before)}
        onUpcoming={setUpNext}
        onOpenTrack={(id) => { setSelected(id); setMulti(new Set()); setPage('ficha') }} />

      <AtajosAyuda />
      {/* Sin «N temas en la vista»: el título de cada lista ya dice cuántos hay, y en las pantallas sin tabla ese número no contaba
          nada (decía «3.155 temas en la vista» en el Inicio y contradecía los 3.050 del título de Música; pasada de diseño, 13/12) */}
      <footer className="statusbar">
        {/* sin archivos no se dice «0 archivos, 1 KB» (tanda 3, 14/12) */}
        {counts.todo.n > 0 && <span title={T.bibliotecaPesoTip}>{T.bibliotecaPeso(counts.todo.n, bytes(counts.todo.bytes))}</span>}
        {/* los discos, a la derecha (antes, tres renglones al pie de la barra lateral que en notebook se iban de la vista: 14/12) */}
        <DiscosPie enBarra roots={state.roots} onAdjust={(r) => setView({ mode: 'adjust', root: r })} onAddFolder={() => setView({ mode: 'add' })} />
      </footer>
    </div>
  )
}
