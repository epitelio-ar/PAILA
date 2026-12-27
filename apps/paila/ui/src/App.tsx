// Ventana principal: el marco (Arriba.tsx, Sidebar.tsx y el reproductor), la página elegida, lo elegido al costado y las ventanas.
// El estado vive en hooks por área (ui/src/hooks/): biblioteca, cambios pendientes, playlists, vista de la tabla,
// selección y eventos de la ventana.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type CollectionKind, type PlaylistKind, type PlaylistNode, type RootInfo, type ScanStatus, type Track } from '@paila/shared/types'
import Wizard from './Wizard'
import { useColumns } from './TrackTable'
import { useSavedViews } from './hooks/useSavedViews'
import { salioDeLaBandeja } from './hooks/useBandeja'

/** Un rekordbox.xml soltado en la ventana va a Rekordbox (traer tus playlists), no a "Traer una lista". */
const isXml = (p: string) => /\.xml$/i.test(p)
import Home from './Home'
import Detail from './Detail'
import MenuTema from './MenuTema'
import { useReproducir } from './hooks/useReproducir'
import { useVerGrilla } from './verGrilla'
import NadaSuena from './NadaSuena'
import Player from './Player'
import ChangesBar from './ChangesBar'
import { mirarUso } from '@paila/diseno'
import { Duplicates, TrashPage } from './Cleanup'
import Organize from './Organize'; import Ordenar from './Ordenar'
import FolderPlaylists from './FolderPlaylists'
import RekordboxPage from './Rekordbox'
import SetBuilder from './SetBuilder'
import SepararVoz from './SepararVoz'
import GrillaPagina from './GrillaPagina'
import Artistas from './Artistas'; import Discos from './Discos'; import PaginaDisco from './PaginaDisco'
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
import Sidebar from './Sidebar'
import Arriba from './Arriba'
import Tira from './Tira'
import Biblioteca from './Biblioteca'
import AlCostado from './AlCostado'
import Herramientas from './Herramientas'
import ColumnaArreglar from './ColumnaArreglar'
import ColumnaLlevar from './ColumnaLlevar'
import { CategoriasColumna } from './SettingsSecciones'
import CommandPalette from './CommandPalette'
import { ToastHost, toast } from './toast'
import UpdateNotice from './UpdateNotice'
import AvisoChequeo from './AvisoChequeo'
import { Icon } from './icons'
import { PAGINA_DE_TRABAJO, alIrATrabajo, antesDe, paginaAlRecargar, type PageKey } from './nav'
import { useEta } from './eta'
import { PROBLEMS } from './problems'
import { nombreLista, T } from './App.textos'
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
import { useFocoEnPantalla, useIrA } from './atajos'
import Recorrido, { pedirRecorrido } from './Recorrido'
import { alBuscar, dondeBusca } from './buscarEn'
import { pideMusica, recordarParte, solapaDe } from './marco'
import { SinMusica, escanear } from './escanear'
import type { Lugares } from './comandos'

type View = { mode: 'library' } | { mode: 'add' } | { mode: 'adjust'; root: RootInfo }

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
  // la ventana de una playlist que está abierta: llevarla, mejorarla, limpiarla o juntarla con otra
  const [ventana, setVentana] = useState<{ cual: 'llevar' | 'mejorar' | 'limpiar' | 'juntar'; node: PlaylistNode } | null>(null)
  const [replacing, setReplacing] = useState<Track | null>(null)
  const [replaceFile, setReplaceFile] = useState<string | undefined>(undefined)

  const library = useLibrary()
  const { state, scan, stats, counts, version, loadTracks, refresh, trackById } = library
  const { pending, setPending, ultimo, loadChanges, alProponer, stage, descartar, asResult } = useChanges(loadTracks)
  // lo último del Historial puede cambiar desde cualquier pantalla (organizar, reemplazar…): se vuelve a pedir al cambiar de pantalla
  useEffect(() => { void loadChanges('pasar'); recordarParte(page) }, [page, loadChanges])
  const listas = usePlaylists(version), { plNodes, setPlNodes, activePl, setActivePl, plIds, setPlIds, activeNode, reloadPlaylists, addToPlaylist, plAction } = listas
  const vista = useTableView(library, activePl != null ? plIds : null), { kind, setKind, problem, setProblem, query, setQuery, sort, setSort, rows } = vista
  const sel = useSelection(rows), { selected, setSelected, setMulti, picked, pickedCount, dragIds } = sel
  const verFicha = (id: number) => { setSelected(id); setMulti(new Set()) }; useAbrirFicha(verFicha) // la ficha desde cualquier pantalla, al costado (ficha.tsx)
  const columnas = useColumns(), [shown, , setCols] = columnas
  const vistas = useSavedViews({ kind, setKind, problem, setProblem, query, setQuery, sort, setSort }, { shown, setAll: setCols }, () => { setActivePl(null); setPage('library') }, activePl != null)
  const [listPath, setListPath] = useState<{ path: string; at: number } | null>(null)
  const { dragging, palette, setPalette } = useWindowEvents(() => setPage('inbox'), (p) => { setListPath({ path: p, at: Date.now() }); setPage(isXml(p) ? 'rekordbox' : 'requests') }, () => setPage('muestrario'))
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
  const viewLabel = activeNode ? T.laPlaylist(activeNode.name) : query ? T.tuBusqueda(query) : kind === 'todo' ? T.todaBiblioteca : nombreLista(kind)
  const { playReq, setPlayReq, playingId, setPlayingId, playId, playIds, playAlbum, queueIds } = useReproducir({ ids: rows.ids, label: viewLabel, enTuMusica: page === 'library' || page === 'ficha' })
  // el tema elegido y el que suena pueden no estar a la vista (en una biblioteca grande se piden aparte)
  useEffect(() => { const want = [selected, playingId].filter((x): x is number => x != null); if (want.length) rows.need(want) }, [selected, playingId, rows]); useSigueLoQueSuena(playingId, selected, setSelected)
  const selectedTrack = (selected != null && rows.get(selected)) || null
  useVerGrilla(playingId, rows.ids, viewLabel, setPlayReq, setPage)
  const note = (m: string | null, kind: 'ok' | 'info' | 'error' = 'ok') => { if (m) toast(m, kind) }
  useFocoEnPantalla(page)
  const showLibrary = (k: CollectionKind | 'todo') => { setKind(k); setProblem(null); setActivePl(null); setSort((s) => (s.key === 'order' ? { key: 'artist', dir: 1 } : s)); setPage('library') }
  const uso = usePlaylistsUso(plNodes)
  useEffect(() => { if (activePl != null) uso.usada(activePl) }, [activePl, uso.usada])
  const importPlaylist = async () => { const m = await window.paila.importPlaylist(); if (m) { note(m); setPlNodes(await window.paila.playlists()) } }
  const playPlaylist = async (id: number) => { const ids = await window.paila.playlistTracks(id); const pl = plNodes.find((x) => x.id === id); if (ids.length) setPlayReq({ kind: 'play', id: ids[0], ids, label: T.laPlaylist(pl?.name ?? ''), at: Date.now(), todo: true }); else toast(T.playlistVacia(pl?.name ?? ''), 'info') }
  const openPlaylist = (id: number) => { setActivePl(id); setProblem(null); setQuery(''); setSort({ key: 'order', dir: 1 }); setPage('library') }
  /** Crea una playlist (o carpeta) y la abre; adentro de una carpeta, se queda ahí. */
  const crearPlaylist = (name: string, k: PlaylistKind, parentId: number | null) => plAction(async () => {
    const t = await window.paila.createPlaylist(name, k, parentId), mia = t.filter((x) => x.name === name).pop()
    if (mia && mia.kind !== 'folder' && parentId == null) openPlaylist(mia.id)
    return t
  })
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
    escuchando: () => (playingId != null ? /* la dibuja el reproductor, encima */ <div className="page" /> : <NadaSuena playlists={plNodes} primero={[...uso.fijadas, ...uso.recientes]} sinMusica={!s.running && counts.todo.n === 0} temas={{ cuantos: rows.ids.length, nombre: viewLabel }}
      onPlaylist={playPlaylist} onDisco={playAlbum} onTemas={() => playIds(rows.ids, viewLabel)} />),
    muestrario: () => <Muestrario />,
    inspector: () => <Inspector elegido={selected} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.inspeccionado, at: Date.now() })} onOpen={(id) => { setSelected(id); setPage('ficha') }} />,
    cola: () => <ColaAnalisis onInspect={(id) => { setSelected(id); setPage('inspector') }} />,
    registro: () => <RegistroOps />,
    carry: () => <Carry playlists={plNodes} todos={counts.musica?.n ?? 0} selection={picked ? picked.map((t) => t.id) : selected != null ? [selected] : []} onGo={setPage} />,
    generos: () => <Genres onStaged={alProponer} onGo={setPage} />,
    settings: () => <Settings onGo={setPage} roots={state.roots} onAdjust={(r) => setView({ mode: 'adjust', root: r })} onAddFolder={() => setView({ mode: 'add' })} scan={s} />,
    herramientas: () => <Herramientas onGo={setPage} />,
    stats: () => <Stats />,
    space: () => <Space onChanged={loadTracks} pending={pending} onStaged={alProponer} />,
    inbox: () => <Inbox onSonido={() => setPage('sonido')} soloDe={bandejaDe} onVerTodo={() => setBandejaDe(null)} onReplace={(id, file) => { void trackById(id).then((t) => { if (t) { setReplaceFile(file); setReplacing(t) } }) }} />,
    sonido: () => <Sonido sinMusica={!counts.musica?.n} rastro={rastroDe} onGo={setPage} onStaged={alProponer} onApply={(vistos) => asResult(() => window.paila.applyChanges(vistos))} />, wishlist: () => <Wishlist />,
    albums: () => <Albums onGo={setPage} onStaged={alProponer} onDescartar={descartar} />,
    volumen: () => <Volume onStaged={alProponer} />,
    silencios: () => <Silencios onStaged={alProponer} />,
    requests: () => <Requests onGo={setPage} onOpenPlaylist={openPlaylist} onPlaylistsChanged={() => reloadPlaylists()} openPath={listPath && !isXml(listPath.path) ? listPath : null} />,
    tidy: () => <NombresYTags total={stats.music.total} onStaged={alProponer} onGo={setPage} />,
    rekordbox: () => <RekordboxPage playlists={plNodes} onPlaylistsChanged={() => reloadPlaylists()} onGo={setPage} onStaged={alProponer} openXml={listPath && isXml(listPath.path) ? listPath : null} />,
    separar: () => <SepararVoz onPlay={playId} />,
    grilla: () => <GrillaPagina playlists={plNodes} />,
    discos: () => <Discos tracks={library.tracks} big={library.big} version={version} sinMusica={!s.running && counts.todo.n === 0} />, artistas: () => <Artistas tracks={library.tracks} big={library.big} version={version} sinMusica={!s.running && counts.todo.n === 0} />,
    disco: () => <PaginaDisco tracks={library.tracks} big={library.big} version={version} sonando={playingId} onSalir={() => setPage(before)} />,
    setbuilder: () => <SetBuilder playlists={plNodes} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.tuEnergia, at: Date.now() })} onChanged={loadTracks} />,
    tracklist: () => <TrackId onStaged={alProponer} />,
    comprimidos: () => <Comprimidos pending={pending} onStaged={alProponer} />,
    playlists: () => <PlaylistsPage nodes={plNodes} fijadas={uso.fijadas} recientes={uso.recientes} onFijar={uso.fijar} onOpen={openPlaylist} onPlay={playPlaylist} onMerge={(node) => setVentana({ cual: 'juntar', node })}
      onDrop={addToPlaylist} onDelete={deletePlaylist} onImport={importPlaylist} onGo={setPage}
      onCreate={crearPlaylist} />,
    folderpl: () => <FolderPlaylists onCreated={() => reloadPlaylists()} />,
    ordenar: () => <Ordenar onApply={(vistos, o) => asResult(() => window.paila.applyChanges(vistos, o))} onStaged={alProponer} onGo={setPage} onPlay={playId} />,
    organize: () => <Organize stats={stats} onGo={setPage} pending={pending} onStaged={alProponer} />,
    dups: () => <Duplicates total={stats.music.total} pending={pending} onStaged={alProponer} roots={state.roots} />,
    trash: () => <TrashPage onChanged={loadTracks} />, history: () => <History onChanged={() => { loadTracks(); loadChanges() }} />,
  }
  // sin música (base nueva o carpeta vacía), Ordenar y Sonido muestran solo el mismo aviso que el Inicio: antes cada pantalla preguntaba
  // cosas sin temas («¿Cómo querés tus carpetas?», botones de exportar apagados): pasada de diseño 13/12, P10
  const vacia = !s.running && (counts.todo?.n ?? 0) === 0 && pideMusica(page)
  const screen = vacia ? () => <div className="page"><SinMusica /></div> : screens[page]

  const donde = dondeBusca({ playlist: activeNode?.name ?? null, coleccion: kind === 'todo' ? null : nombreLista(kind), filtro: problem ? PROBLEMS.find((p) => p.key === problem)!.label : null })
  const enArreglar = solapaDe(page) === 'arreglar'
  /** Adónde llevan Ctrl+K y el buscador de arriba (comandos.ts). */
  const lugares: Lugares = { playlists: plNodes, scanning: s.running, onPage: setPage, onPlaylist: openPlaylist, onScan: () => void escanear(), onReanalyze: selected != null ? () => { void window.paila.advReanalyze(selected).then((m) => toast(m, 'ok')) } : undefined }
  /** La columna de partes de la pantalla, a su izquierda: las de Arreglar, las categorías de Configuración o los destinos de Llevar. */
  const columna = enArreglar ? <ColumnaArreglar page={page} stats={stats} scan={s} pending={pending} onPage={setPage} /> : page === 'settings' ? <CategoriasColumna /> : page === 'carry' ? <ColumnaLlevar onPage={setPage} /> : null

  return (
    <div className={`app ${alCostado && (selectedTrack || pickedCount > 1) ? 'with-detail' : ''}`}>
      <Arriba page={page} onPage={setPage} query={query} donde={donde === nombreLista('musica') ? null : donde} onQuery={(q) => { setQuery(q); setPage('library') }} onPaleta={() => setPalette(true)}>
        <Tira s={s} eta={eta} avisos={[...s.warnings.slice(0, 3), ...(s.warnings.length > 3 ? [T.avisosMas(s.warnings.length - 3)] : [])]}
          onTrabajo={(k) => (PAGINA_DE_TRABAJO[k] ? () => { alIrATrabajo(k, page); setPage(PAGINA_DE_TRABAJO[k]) } : undefined)} />
        <ChangesBar pending={pending} ultimo={ultimo} analyzing={s.running && s.job === 'analysis'} enOrdenar={page === 'ordenar'} sinPropone={enArreglar} hayBoton={enArreglar} onOrdenar={() => setPage('ordenar')}
          onApply={(vistos, o) => asResult(() => window.paila.applyChanges(vistos, o))} onDiscard={descartar} onUndo={(e) => asResult(() => window.paila.historyUndo(e.kind, e.id))} />
      </Arriba>

      <Sidebar page={page} onPage={setPage} kind={kind} activePl={activePl} onKind={showLibrary} counts={counts} discos={stats.discos} artistas={stats.artistas} roots={state.roots}
        playlists={plNodes} onOpenPlaylist={openPlaylist} onDropToPlaylist={addToPlaylist} onDeletePlaylist={deletePlaylist} vistas={vistas} uso={uso} />

      <main className="main" tabIndex={-1}><div className="cuerpo">
        {columna}
        <div className="hoja">
        {page === 'ficha' ? (
          <div className="page ficha-page">
            <button className="link" onClick={() => setPage(before === 'ficha' ? 'library' : before)}><Icon name="chevron" size={13} className="vuelta" /> {T.volver}</button>
            {selectedTrack ? <Detail grande t={selectedTrack} onReplace={() => setReplacing(selectedTrack)} onPlay={playId} onQueue={(where) => queueIds([selectedTrack.id], where)} pending={pending.filter((c) => c.fileId === selectedTrack.id)} onCoverStaged={alProponer} onStage={(f, v) => stage([selectedTrack.id], f, v)} />
              : <p className="muted">{T.elegiTema}</p>}
          </div>
        ) : screen ? screen() : page === 'home' ? (
          <Home stats={stats} carpeta={state.roots.length === 1 ? state.roots[0].path : null} scan={s} playlists={plNodes} pendientes={pending} playingId={playingId} upNext={upNext} onGo={setPage} onOpenPlaylist={openPlaylist}
            onPlayPlaylist={playPlaylist}
            onPlayAlbum={playAlbum}
            onProblem={(p) => { setKind('musica'); setProblem(p); setPage('library') }} onRevisar={() => showLibrary('revisar')} />
        ) : (
          <Biblioteca vista={vista} sel={sel} listas={listas} vistas={vistas} columnas={columnas} stats={stats} sonando={playingId} donde={donde} onBuscarEnTodo={() => showLibrary('todo')} pendientes={pendingMap}
            sinMusica={!s.running && counts.todo.n === 0} ocupado={s.running} lugares={lugares} onEdit={(id, f, v) => stage([id], f, v)} onPlay={playId} onPlayPlaylist={playPlaylist} onDeletePlaylist={deletePlaylist} onVentana={(cual, node) => setVentana({ cual, node })} onSacar={listas.sacar} uso={uso} />
        )}
        </div>
      </div></main>

      {alCostado && <AlCostado tema={selectedTrack} varios={picked} cuantos={pickedCount} playlists={plNodes} pending={pending} onCerrar={() => (pickedCount > 1 ? setMulti(new Set()) : setSelected(null))}
        onAddToPlaylist={addToPlaylist} onStage={stage} onPlay={playId} onQueue={queueIds} onReplace={setReplacing} onPropuesto={alProponer} onGrande={() => setPage('ficha')}
        onAction={async (ids, a) => { const n = await window.paila.runAction(ids, a); setPending(await window.paila.pendingChanges()); return n }} />}

      {ventana?.cual === 'llevar' && <ExportModal node={ventana.node} onClose={() => setVentana(null)} />}
      {ventana?.cual === 'limpiar' && <CleanModal node={ventana.node} onClose={() => setVentana(null)} onDone={() => { reloadPlaylists(); void window.paila.playlistTracks(ventana.node.id).then(setPlIds) }} />}
      {ventana?.cual === 'juntar' && <MergeModal node={ventana.node} all={plNodes} onClose={() => setVentana(null)} onDone={(id) => { reloadPlaylists(); setActivePl(id) }} />}
      {ventana?.cual === 'mejorar' && <ImproveModal node={ventana.node} onClose={() => setVentana(null)} onDone={() => reloadPlaylists()} />}
      {/* los avisos flotantes, en una sola columna (antes se apilaban uno encima del otro) y a la izquierda de la ficha, sin taparla */}
      <div className="avisos-lado"><div id="lugar-paneles" className="lugar-paneles" /><ToastHost /><UpdateNotice /><AvisoChequeo onGo={setPage} /><DjOffer /></div>
      <MenuTema playlists={plNodes} primero={[...uso.fijadas, ...uso.recientes]} onAddToPlaylist={addToPlaylist} abierta={page === 'library' && activeNode?.kind === 'list' ? activeNode : null} onSacar={listas.sacar} />
      <Recorrido listo={!s.running && counts.todo.n > 0} onPage={setPage} />
      {palette && <CommandPalette {...lugares} onClose={() => setPalette(false)} />}
      {dragging && <div className="drop-overlay">{T.soltar}</div>}
      {replacing && <Replace track={replacing} initialFile={replaceFile} onClose={() => { setReplacing(null); setReplaceFile(undefined) }} onDone={() => { loadTracks(); loadChanges(); if (replaceFile) salioDeLaBandeja(replaceFile) }} />}

      <Player request={playReq} selected={selected} onPlaySelected={() => selected != null && playId(selected)} onEnqueueSelected={(where) => selected != null && queueIds(dragIds(selected), where)} onCurrent={setPlayingId}
        expanded={page === 'escuchando'} onExpand={(open) => setPage(open ? 'escuchando' : before)}
        onUpcoming={setUpNext}
        onOpenTrack={(id) => { setSelected(id); setMulti(new Set()); setPage('ficha') }} />

      <AtajosAyuda />
    </div>
  )
}
