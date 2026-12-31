// La pantalla de un disco y la de un artista (el autor, 16/12: «al cliquear un disco por qué no va AL disco en vez de buscarlo»;
// 18/12: «disco + artista a medias»). Se abre desde Discos y desde todo lugar donde se toca un disco o un artista (irAlDisco /
// irAlArtista de buscarEn.ts → verDisco.ts). El disco: tapa, artista, año, género, formato, la nota, sus temas en orden y lo que falta;
// el artista: sus discos en tapas por año y sus temas sueltos. Qué temas son de cada uno: packages/shared/discos.ts.
import { useMemo } from 'react'
import type { Track } from '@paila/shared/types'
import { tapasDeArtista, type Pagina, type PedidoPagina } from '@paila/shared/discos'
import type { Disco } from '@paila/shared/pagina-disco'
import { display, formatoYKbps } from '@paila/shared/trackinfo'
import { alDobleClic, Boton, Cargando, CasillaElegir, Icon, Nota } from '@paila/diseno'
import { T } from './PaginaDisco.textos'
import { T as TT } from './TrackTable.textos'
import BarraTemas from './BarraTemas'
import { useElegidosEn, type UsoElegidos } from './hooks/useElegidos'
import type { UsoSeleccion } from './hooks/useSelection'
import { pedirTapas } from './albumsPestana'
import { COLUMNS, TEMA, type SortKey } from './columnasTabla'
import { CajaDisco } from './Cajas'
import { Tapa, TapaArtista } from './Tapas'
import { TemaFicha } from './ficha'
import { duration } from './format'
import { usePagina, type DeDonde } from './hooks/useDiscos'
import MenuMas from './MenuMas'
import type { PageKey } from './nav'
import { abrirMenuTema, encolarTemas, menuDebajo, reproducirTemas } from './pedidosTema'
import { analizarGrilla } from './AnalizarGrilla'
import { copiarA, T as TC } from './copiarA'
import { T as TA } from './temaAcciones'
import { useProfile } from './profile'
import { useTieneTapa } from './thumbs'
import { toast } from './toast'
import { buscarArtista, buscarDisco } from './buscarEn'
import { abrir, anterior, useAbierto, volver } from './verDisco'

export default function PaginaDisco({ sonando, sel, onSalir, ...de }: DeDonde & { sonando: number | null; sel: UsoSeleccion; onSalir: () => void }) {
  const a = useAbierto()
  const p = usePagina(a, de)
  const antes = anterior()
  // los temas que se ven, en orden: los del disco, o los sueltos del artista
  const orden = useMemo(() => (!p ? [] : p.tipo === 'artista' ? p.sueltos : p.disco?.temas ?? []).map((t) => t.id), [p])
  const elegidos = useElegidosEn(sel.elegidos.base, orden)
  const temas = { sonando, elegidos, elegir: (id: number, mod: { ctrl: boolean; shift: boolean }) => sel.elegir(id, mod, elegidos) }
  if (!a) return <div className="page"><p className="muted">{T.nadaDisco}</p></div>
  return (
    <div className="page pagina-disco">
      <button className="link" onClick={() => (antes ? volver() : onSalir())}>
        <Icon name="chevron" size={13} className="vuelta" /> {antes ? T.volverA(antes.tipo === 'disco' ? antes.disco : antes.artista) : T.volver}
      </button>
      {!p ? <Cargando>{T.cargando}</Cargando>
        : p.tipo === 'artista' ? <VistaArtista artista={a.tipo === 'artista' ? a.artista : ''} p={p} temas={temas} />
          : a.tipo === 'disco' && <VistaDisco d={p.disco} pedido={a} temas={temas} />}
      <BarraTemas elegidos={elegidos} />
    </div>
  )
}

/** Escuchar y Copiar a…, a la vista; lo demás, en el «⋯»: a la cola, una playlist, la grilla (vista de DJ), la carpeta y la tabla. */
function Acciones({ ids, nombre, tema, enTuMusica, children }: { ids: number[]; nombre: string; tema: number | null; enTuMusica: () => void; children?: React.ReactNode }) {
  const { djTools } = useProfile()
  const playlist = async () => {
    await window.paila.createPlaylist(nombre, 'list', null)
    const nodo = (await window.paila.playlists()).filter((p) => p.name === nombre).sort((x, y) => y.id - x.id)[0]
    if (nodo) { await window.paila.addToPlaylist(nodo.id, ids); window.dispatchEvent(new Event('paila:playlists-cambiaron')); toast(T.playlistHecha(nombre), 'ok') }
  }
  return (
    <div className="row pd-acciones">
      <Boton size="lg" onClick={() => reproducirTemas(ids, nombre)} disabled={!ids.length}><Icon name="play" size={16} /> {T.reproducir}</Boton>
      <Boton variant="ghost" onClick={() => copiarA({ tipo: 'disco', nombre, ids })} disabled={!ids.length} title={TC.copiarATip}>{TC.copiarA}</Boton>
      {children}
      <MenuMas tip={T.masTip}>{(cerrar) => {
        const op = (dice: string, hacer: () => void, tip?: string) => <button type="button" title={tip} onClick={() => { cerrar(); hacer() }}>{dice}</button>
        return (<>
          {op(T.aLaCola, () => encolarTemas(ids, 'end'), T.aLaColaTip)}
          {op(T.playlist, () => void playlist(), T.playlistTip)}
          {djTools && op(TA.grilla, () => void analizarGrilla({ ids, nombre }), TA.grillaTip)}
          {tema != null && op(T.carpeta, () => void window.paila.reveal(tema))}
          {op(T.enTuMusica, enTuMusica, T.enTuMusicaTip)}
        </>)
      }}</MenuMas>
    </div>
  )
}

const columna = (k: SortKey) => COLUMNS.find((c) => c.key === k)!

/** Lo que las dos vistas le pasan a su lista: el que suena y cómo se eligen. */
interface UsoTemas { sonando: number | null; elegidos: UsoElegidos; elegir: (id: number, mod: { ctrl: boolean; shift: boolean }) => void }

/** Los temas: la casilla para elegirlo, número (o el play, al pasar por encima), título (abre la ficha), cuánto dura, el formato, la nota y el «⋯» del menú. */
function Temas({ temas, sonando, elegidos, elegir, artista, numero, cdNuevo, conDisco }: {
  temas: Track[]; /** De quién es: en la fila se escribe solo si es otro. */ artista: string | null
  numero: (t: Track, i: number) => string; /** El CD que empieza en esta fila, si el disco tiene más de uno. */ cdNuevo?: (i: number) => number | null; conDisco?: boolean
} & UsoTemas) {
  const { djTools } = useProfile()
  const cols = (djTools ? ['bpm', 'camelot'] as const : [])
  const ids = temas.map((t) => t.id)
  return (
    <div className={`pd-lista${djTools ? ' con-dj' : ''}`}>
      <div className="pd-tema pd-titulos">
        <CasillaElegir si={elegidos.todos} algunos={elegidos.algunos} nombre={elegidos.todos ? TT.soltarTodos : TT.elegirTodos} onTocar={elegidos.tocarTodos} /><span /><span>{TEMA.label}</span>{cols.map((k) => <span key={k} title={columna(k).help}>{columna(k).label}</span>)}
        <span className="der">{T.dura}</span><span title={columna('format').help}>{columna('format').label}</span><span title={columna('grade').help}>{columna('grade').label}</span><span />
      </div>
      {temas.map((t, i) => {
        const d = display(t), cd = cdNuevo?.(i), desde = () => reproducirTemas(ids.slice(i)), elegido = elegidos.ids.has(t.id), menu = elegido ? elegidos.lista : [t.id]
        return (
          <div key={t.id}>
            {cd != null && <h4 className="pd-cd">{T.cd(cd)}</h4>}
            <div className={`pd-tema${sonando === t.id ? ' suena' : ''}${elegido ? ' sel' : ''}`} {...alDobleClic(desde)}
              // Ctrl o Mayús sobre el renglón lo tildan, como en la tabla de Temas
              onClickCapture={(e) => { if (!(e.ctrlKey || e.metaKey || e.shiftKey) || (e.target as HTMLElement).matches('.elegir')) return; e.preventDefault(); e.stopPropagation(); elegir(t.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }) }} onContextMenu={(e) => { e.preventDefault(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids: menu, desde: 'pantalla', de: e.currentTarget }) }}>
              <CasillaElegir si={elegido} nombre={TT.elegir(d.title)} onTocar={(shift) => elegir(t.id, { ctrl: false, shift })} />
              <button type="button" className="pd-n" title={T.escucharTema(d.title)} aria-label={T.escucharTema(d.title)} onClick={desde}><span className="num">{numero(t, i)}</span><Icon name="play" size={13} /></button>
              <span className="pd-titulo ellipsis"><TemaFicha id={t.id}>{d.title}</TemaFicha>{d.artist && d.artist !== artista && <span className="muted"> · {d.artist}</span>}{conDisco && t.album && <span className="muted small"> · {t.album}</span>}</span>
              {cols.map((k) => <span key={k}>{columna(k).render!(t)}</span>)}
              <span className="num">{duration(t.duration)}</span>
              <span className={`fmt fmt-${t.ext}`}>{formatoYKbps(t)}</span>
              <span>{columna('grade').render!(t)}</span>
              <button type="button" className="pd-menu" title={T.menuTip} aria-label={T.menuTip} onClick={(e) => menuDebajo(e.currentTarget, menu, 'pantalla')}>⋯</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function VistaDisco({ d, pedido, temas }: { d: Disco | null; pedido: PedidoPagina & { tipo: 'disco' }; temas: UsoTemas }) {
  // «ponele tapa» mira solo lo de adentro: la de la carpeta se ve, pero los archivos siguen sin la suya
  const sinTapa = useTieneTapa(d?.tapaId ?? null, 0, true) === null
  if (!d) return <><h2>{pedido.disco}</h2><p className="muted">{T.nadaDisco}</p></>
  const ids = d.temas.map((t) => t.id), titulo = d.titulo || pedido.disco || T.sinNombre
  const { cds } = d, varios = new Set(cds).size > 1
  const ponerTapa = () => { pedirTapas(); window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'albums' })) }
  return (
    <>
      <header className="pd-cabeza">
        <Tapa id={d.tapaId} name={titulo} className="pd-tapa" disco />
        <div className="pd-datos">
          <span className="rotulo">{T.disco}</span>
          <h2>{titulo}</h2>
          <span className="pd-meta">
            {d.artista ? <button type="button" className="tocable" onClick={() => abrir({ tipo: 'artista', artista: d.artista! }, true)}>{d.artista}</button> : T.varios}
            {d.anio && ` · ${d.anio}`}
            {d.generos.length > 0 && <> · <span title={d.generos.length > 2 ? d.generos.join(', ') : undefined}>{d.generos.slice(0, 2).join(', ')}</span></>}
            {[T.temas(ids.length), duration(d.duracion), d.formato].filter(Boolean).map((x) => ` · ${x}`)}
            {d.nota && <> <Nota grade={d.nota.grade} title={T.notaTip(d.nota.cuantos)} /></>}
          </span>
          {d.faltan.length > 0 && <span className="small doubt" title={T.faltanTip}>{T.faltan(d.faltan.join(', '), d.faltan.length)}</span>}
          <Acciones ids={ids} nombre={titulo} tema={d.tapaId} enTuMusica={() => buscarDisco(pedido.disco, pedido.artista)}>
            {d.temas[0].kind === 'musica' && sinTapa && <button type="button" className="link" onClick={ponerTapa}>{T.ponerTapa}</button>}
          </Acciones>
        </div>
      </header>
      <Temas {...temas} temas={d.temas} artista={d.artista} numero={(t, i) => numeroDe(t, i)} cdNuevo={(i) => (varios && cds[i] !== cds[i - 1] ? cds[i] : null)} />
    </>
  )
}

function VistaArtista({ artista, p: { discos, sueltos }, temas }: { artista: string; p: Pagina & { tipo: 'artista' }; temas: UsoTemas }) {
  const todos = [...discos.flatMap((d) => d.temas), ...sueltos].map((t) => t.id)
  if (!todos.length) return <><h2>{artista}</h2><p className="muted">{T.nadaArtista}</p></>
  return (
    <>
      <header className="pd-cabeza">
        <TapaArtista ids={tapasDeArtista({ discos, sueltos })} name={artista} className="pd-tapa redonda" />
        <div className="pd-datos">
          <span className="rotulo">{T.artista}</span>
          <h2>{artista}</h2>
          <span className="pd-meta">{[discos.length ? T.discos(discos.length) : '', T.temas(todos.length)].filter(Boolean).join(' · ')}</span>
          <Acciones ids={todos} nombre={artista} tema={null} enTuMusica={() => buscarArtista(artista)} />
        </div>
      </header>
      {discos.length > 0 && (
        <div className="discos-fila suelta">
          {discos.map((d) => (
            <CajaDisco key={d.tapaId} id={d.tapaId} titulo={d.titulo} sub={[d.anio, T.temas(d.temas.length)].filter(Boolean).join(' · ')} tip={T.abrirDisco(d.titulo)} ids={d.temas.map((t) => t.id)}
              onAbrir={() => abrir({ tipo: 'disco', disco: d.titulo, artista: d.artista, id: d.tapaId }, true)} extra={d.nota && <span className="tarjeta-nota"><Nota grade={d.nota.grade} title={T.notaTip(d.nota.cuantos)} /></span>} />
          ))}
        </div>
      )}
      {sueltos.length > 0 && (<>
        <h3 title={T.sueltosTip}>{T.sueltos} <span className="muted small">{T.temas(sueltos.length)}</span></h3>
        <Temas {...temas} temas={sueltos} artista={artista} numero={(_, i) => String(i + 1)} conDisco />
      </>)}
    </>
  )
}

/** El número de pista que se muestra: el del tag sin el total («03/12» → 3), o el lugar en la lista. */
const numeroDe = (t: Track, i: number) => t.track?.replace(/^\d{1,2}\s*[-.]\s*(?=\d)/, '').replace(/\s*\/.*$/, '').replace(/^0+(?=\d)/, '') || String(i + 1)
