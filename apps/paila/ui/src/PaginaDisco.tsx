// La pantalla de un disco y la de un artista (el autor, 16/12: «al cliquear un disco por qué no va AL disco en vez de buscarlo»;
// 18/12: «disco + artista a medias»). Se abre desde todo lugar donde se toca un disco o un artista (irAlDisco / irAlArtista de
// buscarEn.ts → verDisco.ts). El disco: tapa, año, género, duración, la nota, sus temas en orden y lo que falta; el artista: sus
// discos en tapas por año y sus temas sueltos. Los datos salen de los mismos temas de Tu música (packages/shared/pagina-disco.ts);
// con una biblioteca grande se piden al proceso principal con la misma búsqueda exacta.
import { useEffect, useMemo, useState } from 'react'
import type { Track } from '@paila/shared/types'
import { queryTracks, type TableQuery } from '@paila/shared/tableview'
import { busquedaDeArtista, busquedaDeDisco } from '@paila/shared/orden-discos'
import { discosDelArtista, resumenDisco, type Disco } from '@paila/shared/pagina-disco'
import { display } from '@paila/shared/trackinfo'
import { idioma } from '@paila/shared/idioma'
import { Boton, Cargando, Icon, Nota } from '@paila/diseno'
import { T } from './PaginaDisco.textos'
import { Tapa } from './Tapas'
import { TemaFicha } from './ficha'
import { duration } from './format'
import { toTrack } from './hooks/useBigTable'
import { encolarTemas, menuDebajo, reproducirTemas } from './pedidosTema'
import { irACalcularGrillaDe } from './grillaPedida'
import { useProfile } from './profile'
import { toast } from './toast'
import { buscarArtista, buscarDisco } from './buscarEn'
import { abierto, abrir, alAbrir, anterior, volver, type Abierto } from './verDisco'

/** Los temas de esa búsqueda exacta: de los que ya están en la interfaz, o del proceso principal en una biblioteca grande. */
function useTemasDe(query: string | null, tracks: Track[], big: boolean, version: number): Track[] | null {
  const [lejos, setLejos] = useState<Track[] | null>(null)
  const q = useMemo<TableQuery | null>(() => (query ? { kind: 'todo', problem: null, query, plIds: null, sort: { key: 'album', dir: 1 } } : null), [query])
  const cerca = useMemo(() => (q && !big ? queryTracks(tracks, q) : null), [q, big, tracks])
  useEffect(() => {
    if (!q || !big) return
    let vivo = true
    setLejos(null)
    void window.paila.tableQuery(q, 0).then((r) => window.paila.tableRows(r.ids)).then((rows) => { if (vivo) setLejos(rows.map(toTrack)) })
    return () => { vivo = false }
  }, [q, big, version])
  return big ? lejos : cerca
}

const busquedaDe = (a: Abierto) => (a.tipo === 'disco' ? busquedaDeDisco(a.disco, a.artista, idioma() === 'en') : busquedaDeArtista(a.artista, idioma() === 'en'))

export default function PaginaDisco({ tracks, big, version, onSalir }: { tracks: Track[]; big: boolean; version: number; onSalir: () => void }) {
  const [a, setA] = useState(abierto)
  useEffect(() => alAbrir(() => setA(abierto())), [])
  const temas = useTemasDe(a ? busquedaDe(a) : null, tracks, big, version)
  const antes = anterior()
  if (!a) return <div className="page"><p className="muted">{T.nadaDisco}</p></div>
  return (
    <div className="page pagina-disco">
      <button className="link" onClick={() => (antes ? volver() : onSalir())}>
        <Icon name="chevron" size={13} className="vuelta" /> {antes ? T.volverA(antes.tipo === 'disco' ? antes.disco : antes.artista) : T.volver}
      </button>
      {!temas ? <Cargando>{T.cargando}</Cargando>
        : a.tipo === 'disco' ? <VistaDisco d={resumenDisco(temas)} pedido={a} />
          : <VistaArtista artista={a.artista} temas={temas} />}
    </div>
  )
}

/** Los botones de un grupo de temas: que suenen, a la cola, una playlist, la grilla (vista de DJ), la carpeta y la tabla. */
function Acciones({ ids, nombre, tema, enTuMusica }: { ids: number[]; nombre: string; tema: number | null; enTuMusica: () => void }) {
  const { djTools } = useProfile()
  const playlist = async () => {
    await window.paila.createPlaylist(nombre, 'list', null)
    const nodo = (await window.paila.playlists()).filter((p) => p.name === nombre).sort((x, y) => y.id - x.id)[0]
    if (nodo) { await window.paila.addToPlaylist(nodo.id, ids); window.dispatchEvent(new Event('paila:playlists-cambiaron')); toast(T.playlistHecha(nombre), 'ok') }
  }
  return (
    <div className="row pd-acciones">
      <Boton onClick={() => reproducirTemas(ids, nombre)} disabled={!ids.length}><Icon name="play" size={14} /> {T.reproducir}</Boton>
      <Boton variant="ghost" onClick={() => encolarTemas(ids, 'end')} disabled={!ids.length} title={T.aLaColaTip}>{T.aLaCola}</Boton>
      <Boton variant="ghost" onClick={() => void playlist()} disabled={!ids.length} title={T.playlistTip}>{T.playlist}</Boton>
      {djTools && <Boton variant="ghost" onClick={() => irACalcularGrillaDe(ids, nombre)} disabled={!ids.length} title={T.grillaTip}>{T.grilla}</Boton>}
      {tema != null && <Boton variant="ghost" onClick={() => void window.paila.reveal(tema)}>{T.carpeta}</Boton>}
      <Boton variant="ghost" onClick={enTuMusica} title={T.enTuMusicaTip}>{T.enTuMusica}</Boton>
    </div>
  )
}

/** Una fila de tema: número, título (abre la ficha), artista si no es el del disco, duración, nota y el «⋯» del menú. */
function FilaTema({ t, n, artistaDisco, ids, conDisco }: { t: Track; n: string; artistaDisco: string | null; ids: number[]; conDisco?: boolean }) {
  const d = display(t)
  const otro = d.artist && d.artist !== artistaDisco
  return (
    <div className="pd-tema" onDoubleClick={() => reproducirTemas(ids.slice(ids.indexOf(t.id)))}>
      <span className="num muted">{n}</span>
      <span className="pd-titulo ellipsis"><TemaFicha id={t.id}>{d.title}</TemaFicha>{otro && <span className="muted"> · {d.artist}</span>}{conDisco && t.album && <span className="muted small"> · {t.album}</span>}</span>
      <span className="num muted small">{duration(t.duration)}</span>
      <Nota grade={t.grade} />
      <button type="button" className="pd-menu" title={T.menuTip} aria-label={T.menuTip} onClick={(e) => menuDebajo(e.currentTarget, [t.id], 'pantalla')}>⋯</button>
    </div>
  )
}

function VistaDisco({ d, pedido }: { d: Disco; pedido: Abierto & { tipo: 'disco' } }) {
  const ids = d.temas.map((t) => t.id)
  const titulo = d.titulo || pedido.disco || T.sinNombre
  if (!d.temas.length) return <><h2>{pedido.disco}</h2><p className="muted">{T.nadaDisco}</p></>
  // un CD nuevo: su rótulo antes del primer tema (solo en los dobles)
  const cds = new Set(d.temas.map((t) => cdDe(t)))
  return (
    <>
      <header className="pd-cabeza">
        <Tapa id={d.tapaId} name={d.artista || titulo} className="pd-tapa" />
        <div className="pd-datos">
          <span className="muted small">{T.disco}</span>
          <h2>{titulo}</h2>
          {d.artista ? <button type="button" className="tocable pd-artista" onClick={() => abrir({ tipo: 'artista', artista: d.artista! }, true)}>{d.artista}</button> : <span>{T.varios}</span>}
          <span className="muted small">{[d.anio, d.genero, T.temas(d.temas.length), duration(d.duracion)].filter(Boolean).join(' · ')}</span>
          {d.nota && <span className="small"><Nota grade={d.nota.grade} title={T.notaTip(d.nota.cuantos)} /></span>}
          {d.faltan.length > 0 && <span className="small doubt" title={T.faltanTip}>{T.faltan(d.faltan.join(', '), d.faltan.length)}</span>}
        </div>
      </header>
      <Acciones ids={ids} nombre={titulo} tema={d.tapaId} enTuMusica={() => buscarDisco(pedido.disco, pedido.artista)} />
      <div className="pd-lista">
        {d.temas.map((t, i) => {
          const cd = cdDe(t), nuevoCd = cds.size > 1 && (i === 0 || cdDe(d.temas[i - 1]) !== cd)
          return <div key={t.id}>{nuevoCd && <h4 className="pd-cd">{T.cd(cd)}</h4>}<FilaTema t={t} n={numeroDe(t, i)} artistaDisco={d.artista} ids={ids} /></div>
        })}
      </div>
    </>
  )
}

function VistaArtista({ artista, temas }: { artista: string; temas: Track[] }) {
  const { discos, sueltos } = useMemo(() => discosDelArtista(temas, artista), [temas, artista])
  const todos = [...discos.flatMap((d) => d.temas.map((t) => t.id)), ...sueltos.map((t) => t.id)]
  if (!temas.length) return <><h2>{artista}</h2><p className="muted">{T.nadaArtista}</p></>
  return (
    <>
      <header className="pd-cabeza">
        <Tapa id={discos[0]?.tapaId ?? sueltos[0]?.id ?? null} name={artista} className="pd-tapa redonda" />
        <div className="pd-datos">
          <span className="muted small">{T.artista}</span>
          <h2>{artista}</h2>
          <span className="muted small">{[discos.length ? T.discos(discos.length) : '', T.temas(temas.length)].filter(Boolean).join(' · ')}</span>
        </div>
      </header>
      <Acciones ids={todos} nombre={artista} tema={null} enTuMusica={() => buscarArtista(artista)} />
      {discos.length > 0 && (
        <div className="grilla-tapas discos">
          {discos.map((d) => (
            <div key={d.clave} className="tarjeta">
              <button className="tarjeta-tapa" onClick={() => abrir({ tipo: 'disco', disco: d.titulo, artista: d.artista }, true)} title={T.abrirDisco(d.titulo)}>
                <Tapa id={d.tapaId} name={d.titulo} />
                {d.nota && <span className="tarjeta-nota"><Nota grade={d.nota.grade} title={T.notaTip(d.nota.cuantos)} /></span>}
              </button>
              <button type="button" className="tocable" onClick={() => abrir({ tipo: 'disco', disco: d.titulo, artista: d.artista }, true)}><b>{d.titulo}</b></button>
              <span className="muted small">{[d.anio, T.temas(d.temas.length)].filter(Boolean).join(' · ')}</span>
            </div>
          ))}
        </div>
      )}
      {sueltos.length > 0 && (<>
        <h3 title={T.sueltosTip}>{T.sueltos} <span className="muted small">{T.temas(sueltos.length)}</span></h3>
        <div className="pd-lista">{sueltos.map((t, i) => <FilaTema key={t.id} t={t} n={String(i + 1)} artistaDisco={artista} ids={sueltos.map((x) => x.id)} conDisco />)}</div>
      </>)}
    </>
  )
}

/** El CD del tema («2-05», «Disco (CD 2)», «CD2/…»); 1 si no dice. */
function cdDe(t: Track): number {
  const m = t.track?.match(/^0*(\d{1,2})\s*[-.]\s*\d/) ?? t.album?.match(/(?:cd|dis[ck]o?)\s*0*(\d{1,2})\s*[)\]]?\s*$/i) ?? t.rel.match(/(?:^|\/)(?:cd|dis[ck]o?)\s*0*(\d{1,2})\//i)
  return m ? Number(m[1]) : 1
}
/** El número de pista que se muestra: el del tag sin el total («03/12» → 3), o el lugar en la lista. */
const numeroDe = (t: Track, i: number) => t.track?.replace(/^\d{1,2}\s*[-.]\s*(?=\d)/, '').replace(/\s*\/.*$/, '').replace(/^0+(?=\d)/, '') || String(i + 1)
