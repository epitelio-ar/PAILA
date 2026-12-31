// Los resultados de la caja de búsqueda como un buscador de música (el autor eligió «Tarjetas» el 13/12: DECISIONES 12/12, J):
// el mejor resultado grande con su imagen a la izquierda y los temas a la derecha, como en un reproductor (tapa, escuchar 30
// segundos); artistas, discos y playlists en tarjetas con su imagen. «Tal como lo escribiste» va a la vista cuando lo escrito no
// es el mejor resultado: lo que no está publicado (edits, bootlegs, remixes de DJ) no es un resultado de segunda.
// La lógica (buscar, marcar lo que tenés, bajar) sigue en BuscarMusica.tsx, que le pasa todo por `v`.
import { useState, type ReactNode } from 'react'
import { escritoEsElMejor, literal, type Arriba, type ArtistaHallado, type BuscarApi, type DiscoHallado, type ListaHallada, type Marca, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import type { Calidad } from '@paila/shared/napia'
import { plano } from '@paila/shared/tableview'
import { Boton } from './Boton'
import { EnLaRedBoton } from './BuscarRed'
import { FilaTema, MuestraDeezer, Tapa, mmss, useEscucha, type Escucha } from './BuscarPiezas'
import { TV as T } from './BuscarVista.textos'
import { Aviso } from './Caja'
import { Icon } from './Icono'
import { Info } from './Info'
import { rico } from './Rico'
import { num } from '@paila/shared/idioma'

export interface VistaBuscar {
  /** La calidad elegida en NAPIA, para decir en qué va a bajar lo que hay en la red (BuscarRed.tsx). */
  exige?: Calidad
  api: BuscarApi
  arriba: Arriba | null
  buscado: string
  corregido?: string | null
  /** Buscar lo escrito sin corregir. */
  onTalCual: () => void
  /** Lo que tenés de un tema, con su nota (sin saberlo todavía: null). */
  tuya: (t: TemaHallado) => { marca: Marca; nota: string | null } | null
  ocupado: boolean
  temas: TemaHallado[]
  versionesOcultas: number
  onVerVersiones: () => void
  artistas: ArtistaHallado[]
  discos: DiscoHallado[]
  playlists: PlaylistHallada[]
  /** La marca de lo que ya tenés, y si el tema de arriba se ofrece para bajar (PAILA no baja lo que ya tenés). */
  pildora: (t: TemaHallado) => ReactNode
  sinBoton: (t: TemaHallado) => boolean
  aviso: (de: 'arriba' | 'abajo') => ReactNode
  /** "Bajar" (NAPIA) o "Bajar con NAPIA" (PAILA), y el botón de lo elegido ("Sumar a la tanda", "Ver qué tengo"). */
  etiqueta: string
  accion: string
  onBajarArriba: () => void
  onBajarEscrito: (t: TemaHallado) => void
  onBajarTema: (t: TemaHallado) => void
  onSumar: (l: ListaHallada) => void
  clave: (t: TemaHallado) => string
  sueltos: Set<string>
  onSuelto: (t: TemaHallado) => void
  nombreSueltos: () => string
  cuantos: number
  onCuantos: (n: number) => void
  /** Lo más escuchado de un artista (`cuantos`: si se cambió). */
  onArtista: (a: ArtistaHallado, cuantos?: number) => void
  onDiscografia?: (a: ArtistaHallado) => void
  onDisco?: (d: DiscoHallado) => void
  onPlaylist: (p: PlaylistHallada) => void
  elegida: ListaHallada | null
  elegidaResumen: string
  onVolver?: () => void
}

const img = (v: VistaBuscar, url: string | null | undefined) => (url && v.api.imagen ? v.api.imagen(url) : null)
/** En una lista de un solo artista, el nombre no se repite en cada renglón. */
const unSolo = (ts: TemaHallado[]) => ts.length > 1 && new Set(ts.map((t) => plano(t.artist))).size === 1
/** Abrir el disco de un tema (si Deezer dio su número y la caja sabe abrir discos); si no, undefined. */
export const abrirDisco = (v: Pick<VistaBuscar, 'onDisco'>, t: TemaHallado): (() => void) | undefined =>
  v.onDisco && t.albumId && t.album ? () => v.onDisco!({ id: t.albumId!, titulo: t.album!, artista: t.artist, temas: 0, tapa: t.tapa ?? null }) : undefined

/** «Tal como lo escribiste»: siempre a la vista, igual de grande que lo del catálogo, con su dibujo. Se puede corregir a mano. */
function Escrito({ v, primero, lado }: { v: VistaBuscar; primero: boolean; lado: number }) {
  const [edit, setEdit] = useState<string | null>(null)
  const t = literal(edit ?? v.buscado)
  const bajar = () => v.onBajarEscrito(t)
  return (
    <div className={`bv-tarjeta bv-escrito${primero ? ' primero' : ''}`}>
      <Tapa nombre={v.buscado} lado={lado} dibujo="onda" />
      <div className="bv-tarjeta-que">
        <span className="bv-rotulo">{T.talCual}<Info tip={T.talCualTip} /></span>
        {edit != null
          ? <input autoFocus value={edit} aria-label={T.cambiar} title={T.cambiarTip} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && edit.trim() && !v.ocupado) bajar(); if (e.key === 'Escape') setEdit(null) }} />
          : <b className="bv-titulo ellipsis" title={v.buscado}>{t.artist ? `${t.artist} - ${t.title}` : t.title}</b>}
        <span className="muted small">{T.talCualSub}</span>
        <div className="row bv-botones">
          <Boton disabled={v.ocupado || (edit != null && !edit.trim())} onClick={bajar}>{v.etiqueta}</Boton>
          <button className="link small" title={T.cambiarTip} onClick={() => setEdit(edit == null ? (t.artist ? `${t.artist} - ${t.title}` : t.title) : null)}>{edit == null ? T.cambiar : T.comoEstaba}</button>
        </div>
        <EnLaRedBoton red={v.api.red} exige={v.exige} texto={t.artist ? `${t.artist} - ${t.title}` : t.title} />
      </div>
    </div>
  )
}

/** El mejor resultado del catálogo, en grande y con su imagen: un tema o un artista (lo más escuchado). */
function Mejor({ v, a, lado, escucha }: { v: VistaBuscar; a: Extract<Arriba, { tipo: 'tema' | 'artista' }>; lado: number; escucha: Escucha }) {
  const t = a.tipo === 'tema' ? a.tema : null
  const suena = !!t?.id && escucha.sonando === t.id
  return (
    <div className="bv-tarjeta primero">
      {a.tipo === 'artista' ? <Tapa src={img(v, a.artista.foto)} nombre={a.artista.nombre} lado={lado} redonda />
        : <Tapa src={img(v, a.tema.tapa)} nombre={a.tema.album || a.tema.artist} lado={lado} />}
      <div className="bv-tarjeta-que">
        <span className="bv-rotulo">{T.mejor}</span>
        <b className="bv-titulo ellipsis">{t ? t.title : a.tipo === 'artista' ? a.artista.nombre : ''}</b>
        {t && <span className="muted small ellipsis">{t.artist}{t.album ? ' · ' : ''}{t.album && abrirDisco(v, t) ? <button type="button" className="link bv-disco-link" title={t.album} onClick={abrirDisco(v, t)}>{t.album}</button> : t.album}{t.duration ? ` · ${mmss(t.duration)}` : ''}</span>}
        {a.tipo === 'artista' && <span className="muted small">{T.artistaFans(num(a.artista.fans))}</span>}
        <div className="row bv-botones">
          {t && v.pildora(t)}
          {!(t && v.sinBoton(t)) && <><Boton variant="primary" disabled={v.ocupado} onClick={v.onBajarArriba}>{a.tipo === 'artista' ? T.bajarLos(v.etiqueta, a.cuantos) : v.etiqueta}</Boton></>}
          {t?.id && t.escucha && escucha.hay && !escucha.noHay.has(t.id) && <Boton size="sm" variant="ghost" onClick={() => escucha.tocar(t.id!)}><Icon name={suena ? 'pause' : 'play'} size={14} /> {suena ? T.parar : T.escuchar}</Boton>}
          {a.tipo === 'artista' && <>
            <select aria-label={T.cuantos} title={T.cuantos} value={v.cuantos} onChange={(e) => v.onCuantos(Number(e.target.value))}>{[10, 25, 50].map((k) => <option key={k} value={k}>{k}</option>)}</select>
            <Boton size="sm" variant="ghost" className="bv-del-artista" disabled={v.ocupado} onClick={() => v.onArtista(a.artista)}>{T.verTemas}</Boton>
            {v.onDiscografia && <Boton size="sm" variant="ghost" className="bv-del-artista" disabled={v.ocupado} title={T.discosTip} onClick={() => v.onDiscografia!(a.artista)}>{T.discos}</Boton>}
          </>}
        </div>
        {t && <EnLaRedBoton red={v.api.red} exige={v.exige} texto={`${t.artist} - ${t.title}`} />}
      </div>
    </div>
  )
}

function Temas({ v, ts, escucha, titulo, tope }: { v: VistaBuscar; ts: TemaHallado[]; escucha: Escucha; titulo: string; tope?: number }) {
  const [todos, setTodos] = useState(false)
  const solo = unSolo(ts), ver = tope && !todos ? ts.slice(0, tope) : ts
  if (!ts.length && !v.versionesOcultas) return null
  return (
    <section className="bv-seccion">
      <h4>{titulo}</h4>
      <div className="bv-temas">
        {ver.map((t) => <FilaTema key={v.clave(t)} t={t} tapa={img(v, t.tapa)} sinArtista={solo} marca={v.pildora(t)} onAlbum={abrirDisco(v, t)} escucha={escucha} elegido={v.sueltos.has(v.clave(t))} onElegir={() => v.onSuelto(t)}
          bajar={v.sinBoton(t) ? undefined : { etiqueta: v.etiqueta, fn: () => v.onBajarTema(t), apagado: v.ocupado }} />)}
      </div>
      {ver.length < ts.length && <button className="link small" onClick={() => setTodos(true)}>{T.verTodos(ts.length)}</button>}
      {v.versionesOcultas > 0 && <div className="row muted small">{T.versiones(v.versionesOcultas)}<Info tip={T.versionesTip} /><button className="link" onClick={v.onVerVersiones}>{T.mostrar}</button></div>}
    </section>
  )
}

/** Un artista, un disco o una playlist: una tarjeta, con la imagen grande y el nombre abajo. */
function Cosa({ src, nombre, redonda, sub, onAbrir, apagado, extra }: { src: string | null; nombre: string; redonda?: boolean; sub: string; onAbrir?: () => void; apagado: boolean; extra?: ReactNode }) {
  return (
    <div className="bv-cosa">
      <button type="button" className="bv-cosa-abrir" disabled={apagado || !onAbrir} onClick={onAbrir} title={nombre}>
        <Tapa src={src} nombre={nombre} lado={112} redonda={redonda} />
        <b className="dos-renglones">{nombre}</b><span className="muted small dos-renglones">{sub}</span>
      </button>
      {extra}
    </div>
  )
}

function Grupos({ v }: { v: VistaBuscar }) {
  // el artista que ya está arriba, en grande, no se repite abajo
  const artistas = v.arriba?.tipo === 'artista' ? v.artistas.filter((x) => x.id !== (v.arriba as { artista: ArtistaHallado }).artista.id) : v.artistas
  const cuerpo = (hijos: ReactNode) => <div className="bv-grilla">{hijos}</div>
  return <>
    {artistas.length > 0 && <section className="bv-seccion"><h4>{T.artistas}</h4>{cuerpo(artistas.map((a) => (
      <Cosa key={a.id} src={img(v, a.foto)} nombre={a.nombre} redonda sub={T.fans(num(a.fans), a.discos)} apagado={v.ocupado} onAbrir={() => v.onArtista(a)}
        extra={v.onDiscografia && <button className="link small" disabled={v.ocupado} title={T.discosTip} onClick={() => v.onDiscografia!(a)}>{T.discos}</button>} />
    )))}</section>}
    {v.discos.length > 0 && v.onDisco && <section className="bv-seccion"><h4>{T.discos}</h4>{cuerpo(v.discos.map((d) => (
      <Cosa key={d.id} src={img(v, d.tapa)} nombre={d.titulo} sub={T.deDisco(d.artista, d.temas)} apagado={v.ocupado} onAbrir={() => v.onDisco!(d)} />
    )))}</section>}
    {v.playlists.length > 0 && <section className="bv-seccion"><h4>{T.playlists}<Info tip={T.playlistsTip} /></h4>{cuerpo(v.playlists.map((p) => (
      <Cosa key={p.id} src={img(v, p.foto)} nombre={p.titulo} sub={T.dePl(p.temas, p.de)} apagado={v.ocupado} onAbrir={() => v.onPlaylist(p)} />
    )))}</section>}
  </>
}

/** Una lista abierta (lo más escuchado de un artista, un disco, una playlist): su tapa, cuánto es y los temas, numerados. */
function Elegida({ v, l, escucha }: { v: VistaBuscar; l: ListaHallada; escucha: Escucha }) {
  const TOPE = 200, solo = unSolo(l.temas)
  return (
    <div className="bv-elegida">
      <div className="bv-tarjeta">
        <Tapa src={img(v, l.temas[0]?.tapa)} nombre={l.nombre} lado={72} />
        <div className="bv-tarjeta-que">
          <span className="bv-rotulo">{l.fuente}</span>
          <b className="bv-titulo ellipsis">{l.nombre}</b>
          <span className="muted small">{v.elegidaResumen}</span>
          <div className="row bv-botones">
            <Boton variant="primary" disabled={!l.temas.length || v.ocupado} onClick={() => v.onSumar(l)}>{v.accion}</Boton>
            {v.onVolver && <Boton variant="ghost" onClick={v.onVolver}>{T.volver}</Boton>}
          </div>
        </div>
      </div>
      {l.cortada && <Aviso tone="atencion">{T.cortada(num(l.temas.length))}</Aviso>}
      {v.aviso('abajo')}
      <div className="bv-temas bv-temas-alto">
        {l.temas.slice(0, TOPE).map((t, i) => <FilaTema key={i} t={t} n={i + 1} sinArtista={solo} marca={v.pildora(t)} escucha={escucha} />)}
        {l.temas.length > TOPE && <div className="tema-fila muted"><span /><span>{T.yMas(num(l.temas.length - TOPE))}</span></div>}
      </div>
    </div>
  )
}

export function BuscarVista({ v }: { v: VistaBuscar }) {
  const escucha = useEscucha(v.api.escucha)
  // la muestra de 30 s suena en el reproductor de Deezer, abajo de lo que se esté viendo
  return <>{vista(v, escucha)}<MuestraDeezer escucha={escucha} /></>
}

function vista(v: VistaBuscar, escucha: Escucha) {
  const a = v.arriba
  if (v.elegida && a?.tipo !== 'lista') return <Elegida v={v} l={v.elegida} escucha={escucha} />
  if (!a) return null
  if (a.tipo === 'lista') return <Elegida v={v} l={a.lista} escucha={escucha} />

  const elegidos = v.temas.filter((t) => v.sueltos.has(v.clave(t)))
  const arriba = (
    <div className="bv-arriba bv-arriba-tarjetas">
      {v.corregido && <p className="muted small bv-corregido">{rico(T.mostrando(v.corregido))} <button type="button" className="link" disabled={v.ocupado} onClick={v.onTalCual}>{T.talCualAsi(v.buscado)}</button></p>}
      {a.tipo !== 'literal' && <Mejor v={v} a={a} lado={88} escucha={escucha} />}
      {!escritoEsElMejor(a, v.buscado) && <Escrito key={v.buscado} v={v} primero={a.tipo === 'literal'} lado={a.tipo === 'literal' ? 88 : 44} />}
      {v.aviso('arriba')}
    </div>
  )
  const sueltos = elegidos.length > 0 && (
    <div className="bv-elegidos">
      {v.aviso('abajo')}
      <div className="row"><span className="small">{T.sumarSueltos(elegidos.length)}</span><Boton variant="primary" disabled={v.ocupado} onClick={() => v.onSumar({ nombre: v.nombreSueltos(), fuente: 'Deezer', temas: elegidos })}>{v.accion}</Boton></div>
    </div>
  )
  // el título de los temas: "Temas" si arriba hay un artista (son los suyos); "Otros temas" si arriba ya hay uno
  const tituloTemas = a.tipo === 'tema' ? T.otros : T.temas

  return (
    <div className="bv">
      <div className="bv-dos">{arriba}<Temas v={v} ts={v.temas} escucha={escucha} titulo={tituloTemas} tope={5} /></div>
      {sueltos}
      <Grupos v={v} />
    </div>
  )
}
