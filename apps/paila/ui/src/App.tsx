// Ventana principal: el marco (Arriba.tsx, Sidebar.tsx y el reproductor), la página elegida, lo elegido al costado y las ventanas.
// El estado vive en hooks por área (ui/src/hooks/): biblioteca, cambios pendientes, playlists, vista de la tabla,
// selección y eventos de la ventana.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type ApplyOptions, type CollectionKind, type PlaylistKind, type PlaylistNode, type ScanStatus, type Track, type Visto } from '@paila/shared/types'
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
import { alPedirEditarJuntos } from './pedidosTema'
import Player from './Player'
import ChangesBar from './ChangesBar'
import { useBuscaAca } from './hooks/useBuscaAca'
import { useRegistroDeUso } from './hooks/useRegistroDeUso'
import { Duplicates, TrashPage } from './Cleanup'
import ArreglarPagina, { VolverArreglar, esDeArreglar } from './ArreglarPagina'
import Organize from './Organize'; import Ordenar from './Ordenar'
import FolderPlaylists from './FolderPlaylists'
import RekordboxPage from './Rekordbox'
import SetBuilder from './SetBuilder'
import SepararVoz from './SepararVoz'
import GrillaPagina from './GrillaPagina'; import PreguntaGrilla from './AnalizarGrilla'
import Artistas from './Artistas'; import Discos from './Discos'; import PaginaDisco from './PaginaDisco'
import TrackId from './TrackId'
import Comprimidos from './Comprimidos'
import Wishlist from './Wishlist'; import Sonido from './Sonido'
import Albums from './Albums'
import Volume from './Volume'
import Silencios from './Silencios'
import Requests from './Requests'
import PlaylistDeNapia from './PlaylistDeNapia'
import Inbox from './Inbox'
import Space from './Space'
import NombresYTags from './NombresYTags'
import Genres from './Genres'
import Settings from './Settings'
import Stats from './Stats'
import AtajosAyuda from './AtajosAyuda'
import Replace from './Replace'
import History from './History'
import { CleanModal, ImproveModal, MergeModal } from './PlaylistTools'
import PendriveCelular from './PendriveCelular'
import Servidor from './Servidor'
import Sidebar from './Sidebar'
import Arriba from './Arriba'
import Tira from './Tira'
import Biblioteca from './Biblioteca'
import AlCostado from './AlCostado'
import Herramientas from './Herramientas'
import { CategoriasColumna } from './SettingsSecciones'
import CommandPalette from './CommandPalette'
import { ToastHost, toast } from './toast'
import UpdateNotice from './UpdateNotice'
import AvisoChequeo from './AvisoChequeo'
import { Icon } from './icons'
import { PAGINA_DE_TRABAJO, alIrATrabajo, antesDe, paginaAlRecargar, type PageKey } from './nav'
import { useEta } from './eta'
import { PROBLEMS, type ProblemKey } from './problems'
import { nombreLista, T } from './App.textos'
import { useLibrary } from './hooks/useLibrary'
import { useCarpetas } from './hooks/useCarpetas'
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
import Recorrido from './Recorrido'
import { alBuscar, dondeBusca } from './buscarEn'
import { pideMusica, solapaDe } from './marco'
import { SinMusica, escanear } from './escanear'
import type { Lugares } from './comandos'


export default function App() {
  const { checkOffer } = useProfile()
  const [page, setPageRaw] = useState<PageKey>(() => paginaAlRecargar() ?? 'home')
  // de dónde se vino a "Escuchando" (para volver con Esc)
  const [before, setBefore] = useState<PageKey>('home')
  const setPage = (p: PageKey) => { setBefore(antesDe(before, page, p)); setPageRaw(p) }
  useIrA(setPage)
  useRegistroDeUso(page)
  const buscaAca = useBuscaAca(page)
  // la ventana de una playlist que está abierta: mejorarla, limpiarla o juntarla con otra
  const [ventana, setVentana] = useState<{ cual: 'mejorar' | 'limpiar' | 'juntar'; node: PlaylistNode } | null>(null)
  const [replacing, setReplacing] = useState<Track | null>(null)
  const [replaceFile, setReplaceFile] = useState<string | undefined>(undefined), cerrarReemplazo = () => { setReplacing(null); setReplaceFile(undefined) }

  const library = useLibrary()
  const { state, scan, stats, counts, version, loadTracks, trackById } = library
  const carpetas = useCarpetas(library)
  const compararCon = (id: number, file: string) => void trackById(id).then((t) => { if (t) { setReplaceFile(file); setReplacing(t) } })
  const { pending, setPending, ultimo, loadChanges, alProponer, stage, descartar, asResult } = useChanges(loadTracks)
  // lo último del Historial puede cambiar desde cualquier pantalla (organizar, reemplazar…): se vuelve a pedir al cambiar de pantalla
  useEffect(() => { void loadChanges('pasar') }, [page, loadChanges])
  const listas = usePlaylists(version), { plNodes, setPlNodes, activePl, setActivePl, plIds, setPlIds, activeNode, reloadPlaylists, addToPlaylist, plAction } = listas
  const vista = useTableView(library, activePl != null ? plIds : null), { kind, setKind, problem, setProblem, query, setQuery, sort, setSort, rows } = vista
  const sel = useSelection(rows, version), { selected, setSelected, dragIds } = sel
  useAbrirFicha(sel.mirar) // la ficha desde cualquier pantalla, al costado (ficha.tsx)
  const { editarJuntos } = sel, pedirEditar = useRef(editarJuntos); pedirEditar.current = editarJuntos; useEffect(() => alPedirEditarJuntos((ids) => pedirEditar.current(ids)), [])
  const columnas = useColumns(), [shown, , setCols] = columnas
  const vistas = useSavedViews({ kind, setKind, problem, setProblem, query, setQuery, sort, setSort }, { shown, setAll: setCols }, () => { setActivePl(null); setPage('library') }, activePl != null)
  const [listPath, setListPath] = useState<{ path: string; at: number } | null>(null)
  const { dragging, palette, setPalette } = useWindowEvents(() => setPage('inbox'), (p) => { setListPath({ path: p, at: Date.now() }); setPage(isXml(p) ? 'rekordbox' : 'requests') }, () => setPage('muestrario'))
  useIntensityNotices()
  const scanning = !!(scan ?? state?.scan)?.running
  useEffect(() => { if (!scanning) checkOffer() }, [scanning, checkOffer])
  // "Ver en PAILA" desde NAPIA: la Bandeja, mostrando solo lo que llegó a esa carpeta
  const [bandejaDe, setBandejaDe] = useState<string | null>(null), [rastroDe, setRastroDe] = useState<{ id: string; at: number } | null>(null) // "#lista": dónde quedó lo bajado (al pie de la Bandeja)
  useEffect(() => {
    const ir = (f: string) => { if (f === '!suenan') setPageRaw('suenan'); else if (f.startsWith('#')) { setRastroDe({ id: f.slice(1), at: Date.now() }); setPageRaw('inbox') } else if (f.startsWith('?')) { setKind('todo'); setProblem(null); setActivePl(null); setQuery(f.slice(1)); setPageRaw('library') } else { setBandejaDe(f); setPageRaw('inbox') } }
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
  if (carpetas.pantalla) return carpetas.pantalla

  const s = scan || state.scan
  /** El único camino para aplicar: la barra de arriba, Ordenar y cada puerta de Arreglar. */
  const aplicar = (vistos: Visto[], o?: ApplyOptions) => asResult(() => window.paila.applyChanges(vistos, o))

  // Las pantallas que son solo su componente (la ficha, el avance, el inicio y la biblioteca se arman abajo).
  const screens: Partial<Record<PageKey, () => ReactNode>> = {
    escuchando: () => (playingId != null ? /* la dibuja el reproductor, encima */ <div className="page" /> : <NadaSuena playlists={plNodes} primero={[...uso.fijadas, ...uso.recientes]} sinMusica={!s.running && counts.todo.n === 0} temas={{ cuantos: rows.ids.length, nombre: viewLabel }}
      onPlaylist={playPlaylist} onDisco={playAlbum} onTemas={() => playIds(rows.ids, viewLabel)} />),
    muestrario: () => <Muestrario />,
    inspector: () => <Inspector elegido={selected} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.inspeccionado, at: Date.now() })} onOpen={(id) => { setSelected(id); setPage('ficha') }} />,
    cola: () => <ColaAnalisis onInspect={(id) => { setSelected(id); setPage('inspector') }} />,
    registro: () => <RegistroOps />,
    carry: () => <PendriveCelular lib={library} playlists={plNodes} columnas={columnas} sonando={playingId} busca={buscaAca.q} onPlay={playId} />,
    servidor: () => <Servidor onGo={setPage} />,
    generos: () => <Genres onStaged={alProponer} onGo={setPage} />,
    settings: () => <Settings onGo={setPage} roots={state.roots} onAdjust={carpetas.ajustar} onAddFolder={carpetas.agregar} scan={s} />,
    herramientas: () => <Herramientas onGo={setPage} />,
    stats: () => <Stats />,
    space: () => <Space onGo={setPage} onChanged={loadTracks} pending={pending} onStaged={alProponer} />,
    inbox: () => <Inbox soloDe={bandejaDe} onVerTodo={() => setBandejaDe(null)} rastro={rastroDe} onReplace={compararCon} onStaged={alProponer} onApply={(vistos) => aplicar(vistos)} />,
    sonido: () => <Sonido sinMusica={!counts.musica?.n} onGo={setPage} onStaged={alProponer} onApply={(vistos) => aplicar(vistos)} />, wishlist: () => <Wishlist />,
    albums: () => <Albums onGo={setPage} onStaged={alProponer} onDescartar={descartar} />,
    volumen: () => <Volume onStaged={alProponer} />,
    silencios: () => <Silencios onStaged={alProponer} />,
    requests: () => <Requests onGo={setPage} onOpenPlaylist={openPlaylist} onPlaylistsChanged={() => reloadPlaylists()} openPath={listPath && !isXml(listPath.path) ? listPath : null} />,
    tidy: () => <NombresYTags total={stats.music.total} onStaged={alProponer} onGo={setPage} />,
    rekordbox: () => <RekordboxPage playlists={plNodes} onPlaylistsChanged={() => reloadPlaylists()} onGo={setPage} onStaged={alProponer} openXml={listPath && isXml(listPath.path) ? listPath : null} />,
    separar: () => <SepararVoz onPlay={playId} />,
    grilla: () => <GrillaPagina lib={library} playlists={plNodes} columnas={columnas} sonando={playingId} busca={buscaAca.q} sets={counts.sets?.n ?? 0} onPlay={playId} />,
    discos: () => <Discos tracks={library.tracks} big={library.big} version={version} sinMusica={!s.running && counts.todo.n === 0} />, artistas: () => <Artistas tracks={library.tracks} big={library.big} version={version} sinMusica={!s.running && counts.todo.n === 0} />,
    disco: () => <PaginaDisco tracks={library.tracks} big={library.big} version={version} sel={sel} sonando={playingId} onSalir={() => setPage(before)} />,
    setbuilder: () => <SetBuilder playlists={plNodes} onPlay={(id) => setPlayReq({ kind: 'play', id, ids: [id], label: T.tuEnergia, at: Date.now() })} onChanged={loadTracks} />,
    tracklist: () => <TrackId onStaged={alProponer} />,
    comprimidos: () => <Comprimidos pending={pending} onStaged={alProponer} />,
    playlists: () => <PlaylistsPage nodes={plNodes} fijadas={uso.fijadas} recientes={uso.recientes} onFijar={uso.fijar} onOpen={openPlaylist} onPlay={playPlaylist} onMerge={(node) => setVentana({ cual: 'juntar', node })}
      onDrop={addToPlaylist} onDelete={deletePlaylist} onImport={importPlaylist} onGo={setPage}
      onCreate={crearPlaylist} />,
    folderpl: () => <FolderPlaylists onCreated={() => reloadPlaylists()} />,
    ordenar: () => <Ordenar onApply={aplicar} onStaged={alProponer} onGo={setPage} onPlay={playId} />,
    organize: () => <Organize stats={stats} onGo={setPage} pending={pending} onStaged={alProponer} />,
    dups: () => <Duplicates total={stats.music.total} pending={pending} onStaged={alProponer} roots={state.roots} />,
    trash: () => <TrashPage onChanged={loadTracks} />, history: () => <History onChanged={() => { loadTracks(); loadChanges() }} />,
  }
  // sin música, Arreglar y Sonido muestran solo el mismo aviso que el Inicio: no preguntan cosas sin temas (P10)
  const vacia = !s.running && (counts.todo?.n ?? 0) === 0 && pideMusica(page)
  const screen = vacia ? () => <div className="page"><SinMusica /></div> : esDeArreglar(page) ? () => <ArreglarPagina page={page} stats={stats} scan={s} onGo={setPage} onApply={aplicar} onStaged={alProponer} onPlay={playId} onProblem={verProblema} onRevisar={() => showLibrary('revisar')} /> : screens[page]

  // el buscador dice dónde busca según lo abierto en Temas; en las demás pantallas busca en toda tu música, sin lo que quedó puesto ahí
  const enTemas = page === 'library'
  const donde = !enTemas ? null : dondeBusca({ playlist: activeNode?.name ?? null, coleccion: kind === 'todo' ? null : nombreLista(kind), filtro: problem ? PROBLEMS.find((p) => p.key === problem)!.label : null })
  const enArreglar = solapaDe(page) === 'arreglar'
  /** Adónde llevan Ctrl+K y el buscador de arriba (comandos.ts). */
  const lugares: Lugares = { playlists: plNodes, scanning: s.running, onPage: setPage, onPlaylist: openPlaylist, onScan: () => void escanear(), onReanalyze: selected != null ? () => { void window.paila.advReanalyze(selected).then((m) => toast(m, 'ok')) } : undefined }
  const verProblema = (p: ProblemKey) => { setKind('musica'); setProblem(p); setPage('library') }

  return (
    <div className={`app ${alCostado && (selectedTrack || sel.cuantosEditar) ? 'with-detail' : ''}`}>
      <Arriba page={page} onPage={setPage} query={enTemas ? query : ''} donde={donde === nombreLista('musica') ? null : donde} onQuery={(q) => { if (!enTemas) showLibrary('musica'); setQuery(q) }} {...buscaAca.arriba} onPaleta={() => setPalette(true)}>
        <Tira s={s} eta={eta} avisos={[...s.warnings.slice(0, 3), ...(s.warnings.length > 3 ? [T.avisosMas(s.warnings.length - 3)] : [])]}
          onTrabajo={(k) => (PAGINA_DE_TRABAJO[k] ? () => { alIrATrabajo(k, page); setPage(PAGINA_DE_TRABAJO[k]) } : undefined)} />
        <ChangesBar pending={pending} ultimo={ultimo} analyzing={s.running && s.job === 'analysis'} enOrdenar={page === 'ordenar'} sinPropone={enArreglar} onOrdenar={() => setPage('ordenar')}
          onApply={aplicar} onDiscard={descartar} onUndo={(e) => asResult(() => window.paila.historyUndo(e.kind, e.id))} />
      </Arriba>

      <Sidebar page={page} onPage={setPage} kind={kind} activePl={activePl} onKind={showLibrary} counts={counts} discos={stats.discos} artistas={stats.artistas} roots={state.roots}
        playlists={plNodes} onOpenPlaylist={openPlaylist} onDropToPlaylist={addToPlaylist} onDeletePlaylist={deletePlaylist} vistas={vistas} uso={uso} />

      <main className="main" tabIndex={-1} data-pantalla={enArreglar ? page : undefined}><div className="cuerpo">
        {page === 'settings' && <CategoriasColumna />}
        <div className="hoja">
        <VolverArreglar page={page} onGo={setPage} />
        {page === 'ficha' ? (
          <div className="page ficha-page">
            <button className="link" onClick={() => setPage(before === 'ficha' ? 'library' : before)}><Icon name="chevron" size={13} className="vuelta" /> {T.volver}</button>
            {selectedTrack ? <Detail grande t={selectedTrack} onReplace={() => setReplacing(selectedTrack)} onPlay={playId} onQueue={(where) => queueIds([selectedTrack.id], where)} pending={pending.filter((c) => c.fileId === selectedTrack.id)} onCoverStaged={alProponer} onStage={(f, v) => stage([selectedTrack.id], f, v)} />
              : <p className="muted">{T.elegiTema}</p>}
          </div>
        ) : screen ? screen() : page === 'home' ? (
          <Home stats={stats} carpeta={state.roots.length === 1 ? state.roots[0].path : null} scan={s} playlists={plNodes} playingId={playingId} onGo={setPage} onSeguir={setPlayReq} onStaged={alProponer}
            onOpenPlaylist={openPlaylist} onPlayPlaylist={playPlaylist} onPlayAlbum={playAlbum} />
        ) : (
          <Biblioteca vista={vista} sel={sel} listas={listas} vistas={vistas} columnas={columnas} stats={stats} sonando={playingId} donde={donde} onBuscarEnTodo={() => showLibrary('todo')} pendientes={pendingMap}
            sinMusica={!s.running && counts.todo.n === 0} ocupado={s.running} lugares={lugares} onEdit={(id, f, v) => stage([id], f, v)} onPlay={playId} onPlayPlaylist={playPlaylist} onDeletePlaylist={deletePlaylist} onVentana={(cual, node) => setVentana({ cual, node })} onSacar={listas.sacar} uso={uso} />
        )}
        </div>
      </div></main>

      {alCostado && <AlCostado tema={selectedTrack} varios={sel.editar} cuantos={sel.cuantosEditar} playlists={plNodes} pending={pending} onCerrar={() => (sel.cuantosEditar ? sel.cerrarEditar() : setSelected(null))}
        onAddToPlaylist={addToPlaylist} onStage={stage} onPlay={playId} onQueue={queueIds} onReplace={setReplacing} onPropuesto={alProponer} onGrande={() => setPage('ficha')}
        onAction={async (ids, a) => { const n = await window.paila.runAction(ids, a); setPending(await window.paila.pendingChanges()); return n }} />}

      {ventana?.cual === 'limpiar' && <CleanModal node={ventana.node} onClose={() => setVentana(null)} onDone={() => { reloadPlaylists(); void window.paila.playlistTracks(ventana.node.id).then(setPlIds) }} />}
      {ventana?.cual === 'juntar' && <MergeModal node={ventana.node} all={plNodes} onClose={() => setVentana(null)} onDone={(id) => { reloadPlaylists(); setActivePl(id) }} />}
      {ventana?.cual === 'mejorar' && <ImproveModal node={ventana.node} onClose={() => setVentana(null)} onDone={() => reloadPlaylists()} />}
      {/* los avisos flotantes, en una sola columna (antes se apilaban uno encima del otro) y a la izquierda de la ficha, sin taparla */}
      <div className="avisos-lado"><div id="lugar-paneles" className="lugar-paneles" /><ToastHost /><UpdateNotice /><AvisoChequeo onGo={setPage} /><DjOffer /></div>
      <MenuTema playlists={plNodes} primero={[...uso.fijadas, ...uso.recientes]} onAddToPlaylist={addToPlaylist} abierta={page === 'library' && activeNode?.kind === 'list' ? activeNode : null} onSacar={listas.sacar} />
      <PreguntaGrilla />
      <PlaylistDeNapia onLista={(id) => { void reloadPlaylists().then(() => openPlaylist(id)) }} />
      <Recorrido page={page} onPage={setPage} />
      {palette && <CommandPalette {...lugares} onClose={() => setPalette(false)} />}
      {dragging && <div className="drop-overlay">{T.soltar}</div>}
      {replacing && <Replace key={replacing.id} track={replacing} initialFile={replaceFile} onOtro={compararCon} onDuplicados={() => { cerrarReemplazo(); setPage('dups') }} onClose={cerrarReemplazo}
        onDone={() => { loadTracks(); loadChanges(); if (replaceFile) salioDeLaBandeja(replaceFile) }} />}

      <Player request={playReq} selected={selected} onPlaySelected={() => selected != null && playId(selected)} onEnqueueSelected={(where) => selected != null && queueIds(dragIds(selected), where)} onCurrent={setPlayingId}
        expanded={page === 'escuchando'} onExpand={(open) => setPage(open ? 'escuchando' : before)}
        onOpenTrack={(id) => { sel.mirar(id); setPage('ficha') }} />

      <AtajosAyuda />
    </div>
  )
}
