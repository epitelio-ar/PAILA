// «Mejorar calidad» por tema (hasta el 09/12, «Faltan o suenan mal»): lo que ya tenés y conviene conseguir en mejor calidad, con
// estados y exportación en .txt o .csv para llevarla a donde compres o consigas la música. PAILA no descarga música. Los temas que
// faltan (de una lista traída o de completar un disco) no se muestran acá (el autor, 09/12): siguen en la base y aparecen con su
// lista. Desde qué nota cuenta como mala se regula acá mismo (NotaDesde.tsx), y vale para toda la app.
import { porQueFalsoSinPerdida } from '@paila/shared/frases-calidad'
import type { NotaDesde } from '@paila/shared/nota-mala'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PlaylistNode, WantedCriteria, WantedFormat, WantedItem, WantedQue, WantedReason, WantedStatus } from '@paila/shared/types'
import { duration, n } from './format'
import { toast } from './toast'
import { Nota, Boton, Info } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { TemaFicha } from './ficha'
import { EscalaNotas, NotaDesdeAjuste } from './NotaDesde'
import { refrescarEstado } from './hooks/useEstado'

/** Lo que se muestra: solo lo que ya tenés (lo mismo que core/wanted.ts soloQue con "calidad"). */
const QUE: WantedQue = 'calidad'
const loTenes = (i: WantedItem) => i.fileId != null
// los que anotaste que te faltan sin una lista traída (Duplicados, el Tracklist, un disco incompleto): los de una lista viven en «Traer una lista»
const anotado = (i: WantedItem) => i.fileId == null && !i.requests.length
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const T = textos({
  discogs: { es: 'Discogs (vinilos y CDs)', en: 'Discogs (vinyl and CDs)' },
  buscarEn: { es: 'Buscar en…', en: 'Search on…' },
  buscarEnTip: { es: 'Abre la búsqueda en esa tienda, en el navegador', en: 'Opens the search on that store, in your browser' },
  sPendiente: { es: 'Pendiente', en: 'Pending' },
  sPendienteH: { es: 'Todavía no lo pediste ni lo exportaste', en: "You haven't requested or exported it yet" },
  sPedido: { es: 'Pedido', en: 'Requested' },
  sPedidoH: { es: 'Ya salió en una lista exportada: lo estás buscando', en: "It's already been in an exported list: you're looking for it" },
  sLlego: { es: 'Llegó', en: 'Arrived' },
  sLlegoH: { es: 'La Bandeja encontró el archivo y es mejor: falta aplicarlo (en Sonido de un vistazo o en la barra de arriba)', en: 'The Inbox found the file and it is better: it still needs applying (in Sound at a glance or in the bar at the top)' },
  sReemplazado: { es: 'Reemplazado', en: 'Replaced' },
  sReemplazadoH: { es: 'Ya está reemplazado: no sale más en la lista que exportás', en: "It's already replaced: it no longer shows up in the list you export" },
  sIgnorar: { es: 'Ignorar', en: 'Ignore' },
  sIgnorarH: { es: 'No vale la pena (por ejemplo una grabación vieja que no existe mejor): nunca sale en la lista', en: "Not worth it (for example an old recording that doesn't exist in better quality): it never shows up in the list" },
  rNota: { es: 'mala nota', en: 'poor grade' },
  rNotaH: { es: 'La nota de calidad (de A+ a F) está entre las que elegiste como malas: con auriculares o un buen equipo se nota.', en: 'The quality grade (A+ to F) is one of those you picked as poor: you can hear it with headphones or good gear.' },
  rFalso: { es: 'falso sin pérdida', en: 'fake lossless' },
  rInflado: { es: 'inflado', en: 'inflated' },
  rInfladoH: { es: 'Un MP3 de pocos kbps re-codificado a más (por ejemplo 128 → 320): pesa más pero no suena mejor.', en: 'A low-kbps MP3 re-encoded to a higher rate (for example 128 → 320): it weighs more but sounds no better.' },
  rRekordbox: { es: 'Rekordbox no lo lee', en: "Rekordbox can't read it" },
  rRekordboxH: { es: 'Ni Rekordbox ni las CDJ leen este formato (WMA, OGG, Opus…). También podés convertirlo en "Programas de DJ".', en: 'Neither Rekordbox nor CDJs read this format (WMA, OGG, Opus…). You can also convert it in "DJ software".' },
  rFalta: { es: 'te falta', en: 'missing' },
  rFaltaH: { es: 'No lo tenés: está en una lista que trajiste, o un archivo tuyo tiene este título pero suena como otro tema (lo encontró Duplicados).', en: "You don't have it: it's on a list you brought in, or one of your files has this title but sounds like another track (found by Duplicates)." },
  rFaltaDisco: { es: 'falta del disco', en: 'missing from album' },
  rFaltaDiscoH: { es: 'Le falta a un disco tuyo: está en su lista de temas oficial y no lo tenés (lo encontró Discos y tapas).', en: "It's missing from one of your albums: it's on its official track list and you don't have it (found by Albums and covers)." },
  rMp3: { es: 'puede venir de un MP3', en: 'may come from an MP3' },
  rMp3H: { es: 'Suena completo (B), pero se corta de golpe en 19,5 kHz, justo donde corta un MP3 de unos 256 kbps: puede que la grabación original sea así, o que sea un MP3 pasado a FLAC. Conviene buscar el original sin pérdida.', en: "It sounds complete (B), but it cuts off sharply at 19.5 kHz, right where a ~256 kbps MP3 cuts: the original recording may be like that, or it may be an MP3 converted to FLAC. It's worth looking for the lossless original." },
  cMp3: { es: 'Sin pérdida que pueden venir de un MP3 (buscar el original)', en: 'Lossless that may come from an MP3 (look for the original)' },
  cFakes: { es: 'Falsos sin pérdida e inflados', en: 'Fake lossless and inflated' },
  cRekordbox: { es: 'Formatos que Rekordbox no lee', en: "Formats Rekordbox can't read" },
  limpiando: { es: 'Limpiando los nombres…', en: 'Cleaning up the names…' },
  limpiandoTip: { es: 'Por ahora ves los nombres como están en los tags. PAILA los está limpiando como haría "Arreglar nombres y tags" (sin tocar tus archivos); en unos segundos se actualizan solos.', en: 'For now you see the names as they are in the tags. PAILA is cleaning them up the way "Fix names and tags" would (without touching your files); in a few seconds they update by themselves.' },
  queIncluir: { es: 'Qué incluir', en: 'What to include' },
  bajarNapia: { es: 'Bajar con NAPIA', en: 'Download with NAPIA' },
  noSoulseek: { es: (d: string) => `No está en Soulseek (${d})`, en: (d: string) => `Not on Soulseek (${d})` },
  noSoulseekTip: { es: 'La última vez que NAPIA lo buscó no lo consiguió: probá «Buscar en…» o volvé a intentar más adelante', en: "The last time NAPIA searched for it, it didn't find it: try «Search on…», or try again later" },
  bajarNapiaTip: { es: 'Abre NAPIA (el panel para sockseek que viene con PAILA) con esta lista ya cargada', en: 'Opens NAPIA (the sockseek panel that comes with PAILA) with this list already loaded' },
  soloPlaylist: { es: 'Solo de esta playlist', en: 'Only from this playlist' },
  anotados: { es: (k: string) => `Anotados para conseguir (${k})`, en: (k: string) => `Noted down to get (${k})` },
  anotadosTip: {
    es: 'Los temas que anotaste como que te faltan desde Duplicados, el Tracklist o un disco incompleto. Los que faltan de una lista traída están con su lista, en «Traer una lista». Para mandarlos a NAPIA: Sonido de un vistazo → «Te faltan».',
    en: 'The tracks you noted down as missing from Duplicates, the Tracklist or an incomplete album. The ones missing from a list you brought in are with their list, in "Bring in a list". To send them to NAPIA: Sound at a glance → "You\'re missing".',
  },
  soloPlaylistTip: { es: 'Muestra, y exporta o manda a NAPIA, solo los temas de esa playlist que están en mala calidad, según las casillas de arriba. Sin esto, entra todo lo malo de tu Música. Lo que le falta a una lista traída lo ves con esa lista, en "Traer una lista".', en: 'Shows, and exports or sends to NAPIA, only the tracks in that playlist that are in poor quality, according to the boxes above. Without this, everything poor in your Music is included. What a list you brought in is missing, you see with that list, in "Bring in a list".' },
  elegirPlaylist: { es: 'Elegí una playlist…', en: 'Pick a playlist…' },
  napiaInfo: { es: 'NAPIA es el programa hermano de PAILA: le pasa la lista a sockseek, que la busca y la baja de Soulseek (PAILA no baja nada). Lo que baja queda en Música\\NAPIA; si la Bandeja vigila esa carpeta, PAILA revisa si es mejor que lo que tenés.', en: "NAPIA is PAILA's sister program: it hands the list to sockseek, which looks for it and downloads it from Soulseek (PAILA downloads nothing). What it downloads ends up in Música\\NAPIA; if the Inbox watches that folder, PAILA checks whether it's better than what you have." },
  expTxt: { es: 'Exportar .txt', en: 'Export .txt' },
  expTxtTip: { es: 'Un tema por línea: Artista - Título', en: 'One track per line: Artist - Title' },
  expCsv: { es: 'Exportar .csv', en: 'Export .csv' },
  expCsvTip: { es: 'Para abrir en una planilla (Excel, Google Sheets): artista, título, álbum, duración, calidad actual y la que conviene conseguir', en: 'To open in a spreadsheet (Excel, Google Sheets): artist, title, album, length, current quality and the quality worth getting' },
  paraSockseek: { es: 'Para sockseek ', en: 'For sockseek ' },
  sockseekInfo: { es: 'sockseek baja música de Soulseek (PAILA no baja nada). Esta lista es lo que conviene conseguir mejor, en el formato que lee: el .txt con un s:"Artista - Tema" por línea y el .csv con artista, título, álbum y duración en segundos.', en: 'sockseek downloads music from Soulseek (PAILA downloads nothing). This list is what is worth getting in better quality, in the format it reads: the .txt with one s:"Artist - Track" per line and the .csv with artist, title, album and length in seconds.' },
  soloNuevos: { es: ' Solo los que todavía no pediste', en: " Only the ones you haven't requested yet" },
  soloNuevosTip: { es: 'Entran los temas "pendientes" y los "pedidos" (o solo los pendientes). Los reemplazados y los ignorados nunca. Al exportar, los pendientes pasan a "pedido".', en: 'Tracks that are "pending" and "requested" are included (or only the pending ones). Replaced and ignored ones never are. When you export, the pending ones become "requested".' },
  paraExportar: { es: (c: string) => `${c} para exportar`, en: (c: string) => `${c} to export` },
  todosEstados: { es: (c: string) => `Todos los estados (${c})`, en: (c: string) => `All statuses (${c})` },
  buscarPh: { es: 'Buscar artista, título o álbum', en: 'Search artist, title or album' },
  armando: { es: 'Armando la lista…', en: 'Building the list…' },
  nada: { es: 'No hay temas para mostrar.', en: 'No tracks to show.' },
  tablaLabel: { es: 'Temas para conseguir', en: 'Tracks to get' },
  colNota: { es: 'Nota', en: 'Grade' },
  colTema: { es: 'Tema · carpeta', en: 'Track · folder' },
  colAhora: { es: 'Ahora', en: 'Now' },
  colPorQue: { es: 'Por qué', en: 'Why' },
  colBuscar: { es: 'Buscar', en: 'Search' },
  colEstado: { es: 'Estado', en: 'Status' },
  tienePeroOtro: { es: (f: string) => `«${f}» tiene este título pero suena como otro tema`, en: (f: string) => `«${f}» has this title but sounds like another track` },
  llegoArchivo: { es: (f: string) => `llegó: ${f}`, en: (f: string) => `arrived: ${f}` },
  notaHoy: { es: 'La nota de calidad de hoy', en: "Today's quality grade" },
  desconocido: { es: 'Artista desconocido', en: 'Unknown artist' },
  conviene: { es: (w: string) => `Conviene: ${w}`, en: (w: string) => `Worth getting: ${w}` },
  deLista: { es: 'Viene de una lista que trajiste (Traer una lista): cuando llegue por la Bandeja, entra solo a esa playlist', en: "Comes from a list you brought in (Bring in a list): when it arrives through the Inbox, it goes into that playlist by itself" },
  ymas: { es: (c: string) => `… y ${c} más. Usá la búsqueda o el filtro de estado.`, en: (c: string) => `… and ${c} more. Use the search or the status filter.` },
  guardada: { es: (c: number, m: number) => `Lista guardada: ${cant(c, 'tema', 'temas')}${m ? ` (${cant(m, 'nuevo quedó como "pedido"', 'nuevos quedaron como "pedidos"')})` : ''}.`, en: (c: number, m: number) => `List saved: ${cant(c, 'track', 'tracks')}${m ? ` (${cant(m, 'new one is', 'new ones are')} now "requested")` : ''}.` },
  bandejaNapia: { es: (d: string) => ` La Bandeja ahora vigila ${d}: lo que baje NAPIA aparece ahí para pasarlo a tu Música.`, en: (d: string) => ` The Inbox now watches ${d}: what NAPIA downloads shows up there, ready to move into your Music.` },
  abriendoNapia: { es: (c: number) => `Abriendo NAPIA con ${cant(c, 'tema', 'temas')}. Ahí elegís dónde guardar y tocás "Bajar".`, en: (c: number) => `Opening NAPIA with ${cant(c, 'track', 'tracks')}. There you pick where to save and tap "Download".` },
})
// idioma-ok (nombres de tiendas)
export const SITES = [
  { id: 'bandcamp', label: 'Bandcamp' }, { id: 'qobuz', label: 'Qobuz' }, { id: '7digital', label: '7digital' }, // idioma-ok
  { id: 'hdtracks', label: 'HDtracks' }, { id: 'discogs', get label() { return T.discogs } }, // idioma-ok
]
/** "Buscar en…": abre la búsqueda en la tienda que elijas (un menú en vez de cinco links por fila). */
export function BuscarEn({ onSite }: { onSite: (site: string) => void }) {
  return (
    <select className="buscar-en" value="" onChange={(e) => { if (e.target.value) onSite(e.target.value) }} title={T.buscarEnTip}>
      <option value="">{T.buscarEn}</option>
      {SITES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select>
  )
}
const STATUS: { id: WantedStatus; label: string; help: string }[] = [
  { id: 'pendiente', label: T.sPendiente, help: T.sPendienteH },
  { id: 'pedido', label: T.sPedido, help: T.sPedidoH },
  { id: 'llego', label: T.sLlego, help: T.sLlegoH },
  { id: 'reemplazado', label: T.sReemplazado, help: T.sReemplazadoH },
  { id: 'ignorar', label: T.sIgnorar, help: T.sIgnorarH },
]
const REASON: Record<WantedReason, { label: string; help: string }> = {
  nota: { label: T.rNota, help: T.rNotaH },
  lossless_falso: { label: T.rFalso, help: porQueFalsoSinPerdida() },
  inflado: { label: T.rInflado, help: T.rInfladoH },
  rekordbox: { label: T.rRekordbox, help: T.rRekordboxH },
  falta: { label: T.rFalta, help: T.rFaltaH },
  falta_disco: { label: T.rFaltaDisco, help: T.rFaltaDiscoH },
  puede_mp3: { label: T.rMp3, help: T.rMp3H },
}
// las casillas de qué más entra (la nota va aparte: desde qué nota es mala, NotaDesde.tsx)
const CRITERIA: { key: Exclude<keyof WantedCriteria, 'desde'>; label: string; help: string }[] = [
  { key: 'fakes', label: T.cFakes, help: `${REASON.lossless_falso.help} ${REASON.inflado.help}` },
  { key: 'rekordbox', label: T.cRekordbox, help: REASON.rekordbox.help },
  { key: 'mp3like', label: T.cMp3, help: REASON.puede_mp3.help },
]

/** Lista por tema, con casillas de qué entra, estados y exportación. */
export function WantedList() {
  const [crit, setCrit] = useState<WantedCriteria | null>(null)
  const [items, setItems] = useState<WantedItem[] | null>(null)
  const [filter, setFilter] = useState<WantedStatus | 'todos'>('todos')
  const [q, setQ] = useState('')
  const [onlyNew, setOnlyNew] = useState(false)
  // "Solo de esta playlist": con la casilla tildada y una playlist elegida, todo (la tabla, Bajar con NAPIA y Exportar) es solo de esa
  const [listas, setListas] = useState<PlaylistNode[]>([])
  const [soloLista, setSoloLista] = useState(false)
  const [conAnotados, setConAnotados] = useState(false) // apagado de fábrica (09/12)
  const [lista, setLista] = useState<number | null>(null)
  const playlistId = soloLista ? lista : null
  useEffect(() => {
    const f = () => { window.paila.playlists().then((p) => setListas(p.filter((x) => x.kind !== 'folder'))).catch(() => null) }
    f(); window.addEventListener('paila:playlists', f); return () => window.removeEventListener('paila:playlists', f)
  }, [])
  useEffect(() => { window.paila.wantedCriteria().then(setCrit) }, [])
  const load = useCallback(async (c: WantedCriteria) => { try { setItems(await window.paila.wanted(c, playlistId)) } catch (e) { toast(clean(e), 'error') } }, [playlistId])
  useEffect(() => { if (crit) void load(crit) }, [crit, load])
  // la lista llega con los nombres de los tags; cuando el hilo termina de limpiarlos, se vuelve a pedir (P1, 27/10)
  const [limpiando, setLimpiando] = useState(false)
  useEffect(() => window.paila.onWantedLimpios((l) => { setLimpiando(l); if (!l && crit) void load(crit) }), [crit, load])
  // desde qué nota es mala: uno solo para toda la app (se guarda en la base y la lista se vuelve a pedir)
  const [desde, setDesde] = useState<NotaDesde | null>(null)
  useEffect(() => { void window.paila.notaDesde().then(setDesde, () => null) }, [])
  const cambiarDesde = async (d: NotaDesde) => { setDesde(d); try { await window.paila.setNotaDesde(d); refrescarEstado(); if (crit) await load(crit) } catch (e) { toast(clean(e), 'error') } }

  // solo lo que tenés: los que faltan llegan en la lista entera (Sonido y NAPIA los usan), pero no se muestran acá
  const tuyos = useMemo(() => (items ?? []).filter(loTenes), [items])
  const anotados = useMemo(() => (items ?? []).filter(anotado), [items])
  const base = useMemo(() => (conAnotados ? [...tuyos, ...anotados] : tuyos), [tuyos, anotados, conAnotados])
  const counts = useMemo(() => Object.fromEntries(STATUS.map((s) => [s.id, base.filter((i) => i.status === s.id).length])) as Record<WantedStatus, number>, [base])
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return base.filter((i) => (filter === 'todos' || i.status === filter) && words.every((w) => `${i.artist} ${i.title} ${i.album ?? ''}`.toLowerCase().includes(w)))
  }, [base, filter, q])
  const exportable = (i: WantedItem) => i.status === 'pendiente' || (!onlyNew && i.status === 'pedido')
  const toExport = tuyos.filter(exportable).length
  const que = QUE

  const setStatus = async (i: WantedItem, s: WantedStatus) => { await window.paila.setWantedStatus(i.key, s); if (crit) load(crit) }
  const exportAs = async (format: WantedFormat) => {
    try {
      const r = await window.paila.exportWanted(format, onlyNew, playlistId, que)
      if (!r) return
      toast(T.guardada(r.count, r.marked ?? 0))
      if (crit) load(crit)
    } catch (e) { toast(clean(e), 'error') }
  }

  const toNapia = async () => {
    try {
      const r = await window.paila.wantedToNapia(onlyNew, playlistId, que)
      if (!r) return
      toast(T.abriendoNapia(r.count) + (r.bandeja ? T.bandejaNapia(r.bandeja) : ''))
      if (crit) load(crit)
    } catch (e) { toast(clean(e), 'error') }
  }

  return (
    <>
      {/* lo principal primero: bajar con NAPIA o exportar; qué incluir queda plegado y la explicación va en el ⓘ de la
          pestaña, para que los temas se vean sin bajar en una pantalla chica (usabilidad, 27/10/2026). Ya no hay "Lo que me
          falta" ni "Todo": la pantalla es solo lo que tenés (09/12) */}
      <div className="row wl-acciones">
        <Boton disabled={!toExport} onClick={toNapia} title={T.bajarNapiaTip}>{T.bajarNapia}</Boton>
        <Info tip={T.napiaInfo} />
        <Boton variant="ghost" disabled={!toExport} onClick={() => exportAs('txt')} title={T.expTxtTip}>{T.expTxt}</Boton>
        <Boton variant="ghost" disabled={!toExport} onClick={() => exportAs('csv')} title={T.expCsvTip}>{T.expCsv}</Boton>
        <span className="small muted">{T.paraSockseek}<Info tip={T.sockseekInfo} />:</span>
        <Boton variant="ghost" size="sm" disabled={!toExport} onClick={() => exportAs('sockseek-txt')}>.txt</Boton>
        <Boton variant="ghost" size="sm" disabled={!toExport} onClick={() => exportAs('sockseek-csv')}>.csv</Boton>
        <label className="small"><input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />{T.soloNuevos}</label>
        <span className="info" title={T.soloNuevosTip}>ⓘ</span>
        <span className="muted small">{T.paraExportar(n(toExport))}</span>
      </div>
      <div className="row wl-filtros">
        <select value={filter} onChange={(e) => setFilter(e.target.value as WantedStatus | 'todos')}>
          <option value="todos">{T.todosEstados(n(base.length))}</option>
          {STATUS.map((s) => <option key={s.id} value={s.id}>{s.label} ({counts[s.id] ?? 0})</option>)}
        </select>
        <input type="text" style={{ minWidth: 260 }} placeholder={T.buscarPh} value={q} onChange={(e) => setQ(e.target.value)} />
        {desde && <NotaDesdeAjuste valor={desde} onCambio={cambiarDesde} />}
        <details className="wl-incluir">
          <summary>{T.queIncluir}</summary>
        {crit && (
          <div className="row">
            {CRITERIA.map((c) => (
              <label key={c.key} className="small" title={c.help}>
                <input type="checkbox" checked={!!crit[c.key]} onChange={(e) => setCrit({ ...crit, [c.key]: e.target.checked })} /> {c.label}<span className="info">ⓘ</span>
              </label>
            ))}
          </div>
        )}
        <div className="row">
          <label className="small"><input type="checkbox" checked={soloLista} onChange={(e) => { setSoloLista(e.target.checked); if (e.target.checked && lista == null) setLista(listas[0]?.id ?? null) }} /> {T.soloPlaylist}</label>
          <Info tip={T.soloPlaylistTip} />
          {soloLista && <select value={lista ?? ''} onChange={(e) => setLista(e.target.value ? Number(e.target.value) : null)}>
            {lista == null && <option value="">{T.elegirPlaylist}</option>}
            {listas.map((p) => <option key={p.id} value={p.id}>{p.name} ({n(p.count)})</option>)}
          </select>}
        </div>
        <div className="row">
          <label className="small"><input type="checkbox" checked={conAnotados} onChange={(e) => setConAnotados(e.target.checked)} /> {T.anotados(n(anotados.length))}</label>
          <Info tip={T.anotadosTip} />
        </div>
        </details>
        <EscalaNotas malas={desde ?? undefined} />
        {limpiando && <span className="muted small">{T.limpiando} <Info tip={T.limpiandoTip} /></span>}
      </div>

      {items == null && <p className="muted">{T.armando}</p>}
      {items && shown.length === 0 && <p className="muted">{T.nada}</p>}
      {shown.length > 0 && (
        <div className="wl-tabla" role="table" aria-label={T.tablaLabel}>
          <div className="wl-fila wl-cab" role="row">
            <span>{T.colNota}</span><span>{T.colTema}</span><span>{T.colAhora}</span><span>{T.colPorQue}</span><span>{T.colBuscar}</span><span>{T.colEstado}</span>
          </div>
          {shown.slice(0, 400).map((i) => {
            const donde = [i.rel, i.refRel ? T.tienePeroOtro(i.refRel.split('/').pop() ?? '') : '', i.arrivedPath ? T.llegoArchivo(i.arrivedPath.split(/[\\/]/).pop() ?? '') : ''].filter(Boolean).join(' · ')
            return (
              <div key={i.key} role="row" className={`wl-fila ${i.status === 'ignorar' || i.status === 'reemplazado' ? 'skipped' : ''}`}>
                <span>{i.grade ? <Nota grade={i.grade} title={T.notaHoy} /> : <b className="grade">–</b>}</span>
                <span className="wl-tema" title={`${i.artist} — ${i.title}${donde ? `\n${donde}` : ''}`}>
                  <TemaFicha id={i.fileId} className="ellipsis"><b>{i.artist || T.desconocido}</b> — {i.title}</TemaFicha>
                  {donde && <span className="ellipsis muted small">{donde}</span>}
                </span>
                {/* la nota ya tiene su columna: no se repite acá */}
                <span className="small num" title={T.conviene(i.want)}>{i.quality.replace(/\s*·\s*(nota|grade)\s+\S+/, '')}{i.duration ? <span className="muted"> · {duration(i.duration)}</span> : null}</span>
                <span className="wl-por">
                  {i.reasons.map((r) => <span key={r} className="pill" title={REASON[r].help}>{REASON[r].label}</span>)}
                  {i.note.startsWith('no_soulseek:') && <span className="pill pill-amber" title={T.noSoulseekTip}>{T.noSoulseek(i.note.slice(12).split('-').reverse().slice(0, 2).join('/'))}</span>}
                  {i.requests.map((r) => <span key={r} className="pill pill-blue" title={T.deLista}>«{r}»</span>)}
                </span>
                <BuscarEn onSite={(s) => window.paila.openWishSearch(s, i.artist, i.title)} />
                <select value={i.status} onChange={(e) => setStatus(i, e.target.value as WantedStatus)} title={STATUS.find((s) => s.id === i.status)?.help}>
                  {STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>
            )
          })}
        </div>
      )}
      {shown.length > 400 && <p className="muted">{T.ymas(n(shown.length - 400))}</p>}
    </>
  )
}
