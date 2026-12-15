// Bajando, las listas de la tanda (rediseño del 14/12: sin «Paso 1»): una lista sola en espera se ve entera (su nombre, «Revisar
// la lista» y los primeros temas); con varias, una fila por lista (nombre, cuántos temas, cómo va, subir o bajar, revisar, sacar). La
// tanda vive en el proceso principal: sigue aunque la pantalla se recargue. Lo que se suma viene de la sección Buscar (Buscar.tsx).
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Aviso, Barra, Boton, Campo, Info, Pildora, SenalRed, type TonoPildora } from '@paila/diseno'
import type { FaseCarpeta, NapiaList, RunStatus, TandaEstado, TandaItem } from '@paila/shared/napia'
import { esAFondo } from '@paila/shared/napia'
import type { ParaReintentar } from './Reintentar'
import { cant, plural, textos } from '@paila/shared/idioma'
import { TIP, mmss, n } from './textos'
import { RevisarBoton, RevisarEstado, useExige, useRevision } from './Revisar'

const T = textos({
  laLista: { es: 'La lista', en: 'The list' },
  tanda: { es: (c: string) => `La tanda: ${c} listas`, en: (c: string) => `The batch: ${c} lists` },
  sacarLista: { es: 'Sacarla', en: 'Remove it' },
  sacarListaTip: { es: 'La saca de la tanda: para elegir otra, andá a Buscar', en: 'Takes it out of the batch: to choose another one, go to Search' },
  sacarTerminadas: { es: 'Sacar las terminadas', en: 'Remove finished ones' },
  cambiarLista: { es: 'Cambiar la lista', en: 'Change the list' },
  nombreLista: { es: 'Nombre de la lista', en: 'List name' },
  tema: { es: (c: number) => plural(c, 'tema', 'temas'), en: (c: number) => plural(c, 'track', 'tracks') },
  otraBusqueda: { es: 'Otra búsqueda', en: 'Another search' },
  aFondo: { es: 'Búsqueda a fondo', en: 'Deep search' },
  aFondoMin: { es: ' · búsqueda a fondo', en: ' · deep search' },
  yMas: { es: (c: string) => `y ${c} más`, en: (c: string) => `and ${c} more` },
  renglones: {
    es: (c: number, ej: string, mas: boolean) => `${cant(c, 'renglón no se entendió y no va', 'renglones no se entendieron y no van')}: ${ej}${mas ? '…' : ''}`,
    en: (c: number, ej: string, mas: boolean) => `${cant(c, "line couldn't be understood and is left out", "lines couldn't be understood and are left out")}: ${ej}${mas ? '…' : ''}`,
  },
  listasTanda: { es: 'Las listas de la tanda', en: 'The lists in the batch' },
  espera: { es: 'En espera', en: 'Waiting' },
  bajando: { es: 'Bajando', en: 'Downloading' },
  terminada: { es: 'Terminada', en: 'Finished' },
  cortada: { es: 'Parada', en: 'Stopped' },
  frenada: { es: 'Se frenó', en: 'Paused' },
  temasBuscan: {
    es: (t: string, b: string) => `${t} ${t === '1' ? 'tema' : 'temas'} · se ${b === '1' ? 'busca' : 'buscan'} ${b}`,
    en: (t: string, b: string) => `${t} ${t === '1' ? 'track' : 'tracks'} · searching for ${b}`,
  },
  otraBusquedaMin: { es: ' · otra búsqueda', en: ' · another search' },
  bajados: { es: (c: number) => plural(c, 'bajado', 'bajados'), en: () => 'downloaded' },
  yaEstaban: { es: (c: number) => plural(c, 'ya estaba', 'ya estaban'), en: () => 'already had' },
  yaEnPaila: { es: 'ya en PAILA', en: 'already in PAILA' },
  noEncontrados: { es: (c: number) => plural(c, 'no se encontró', 'no se encontraron'), en: () => 'not found' },
  noSePudieron: { es: (c: number) => plural(c, 'no se pudo bajar', 'no se pudieron bajar'), en: () => "couldn't get" },
  deN: { es: (a: string, b: string) => `${a} de ${b}`, en: (a: string, b: string) => `${a} of ${b}` },
  antes: { es: 'Que se baje antes', en: 'Download it earlier' },
  despues: { es: 'Que se baje después', en: 'Download it later' },
  moverAntes: { es: 'Mover antes', en: 'Move earlier' },
  moverDespues: { es: 'Mover después', en: 'Move later' },
  reintentar: { es: 'Buscar de otra forma…', en: 'Search another way…' },
  reintentarTip: { es: 'Buscar de otra forma lo que no se encontró', en: "Search another way for what wasn't found" },
  abrirCarpeta: { es: 'Abrir la carpeta', en: 'Open folder' },
  otraVez: { es: 'Otra vez', en: 'Again' },
  otraVezTip: { es: 'La vuelve a poner en espera: lo que ya se bajó no se baja de nuevo', en: "Puts it back to waiting: what's already downloaded isn't downloaded again" },
  sacar: { es: 'Sacar', en: 'Remove' },
  sacarTip: { es: 'La saca de la tanda (lo bajado queda donde está)', en: 'Removes it from the batch (what was downloaded stays where it is)' },
  nombreCarpeta: { es: 'Es el nombre de la carpeta donde quedan sus temas', en: 'This is the name of the folder where its tracks end up' },
  sinTemas: {
    es: (nombre: string) => `No encontramos temas en "${nombre}". Fijate que tenga columnas de artista y título, o un "Artista - Tema" por renglón.`,
    en: (nombre: string) => `We didn't find any tracks in "${nombre}". Make sure it has artist and title columns, or one "Artist - Track" per line.`,
  },
  carpetaEntera: { es: (l: string, d: string, t: number) => ` · carpeta entera: ${l} de ${d}${t ? `, ${cant(t, 'trucho', 'truchos')}` : ''}`, en: (l: string, d: string, t: number) => ` · whole folder: ${l} of ${d}${t ? `, ${t} bogus` : ''}` },
  faseBuscando: { es: (a: string, otro: boolean) => otro ? ` (buscándola como «${a}»)` : ' (buscándola)', en: (a: string, otro: boolean) => otro ? ` (searching for it as “${a}”)` : ' (searching for it)' },
  faseTurno: { es: ' (esperando turno de Soulseek para buscar)', en: ' (waiting for a turn on Soulseek to search)' },
  faseCola: {
    es: (c: string | null) => c ? ` (la encontró: en la cola de quien la tiene, ${c} antes; todavía no empezó a mandarla)` : ' (la encontró: conectando con quien la tiene)',
    en: (c: string | null) => c ? ` (found it: in the queue of whoever has it, ${c} ahead; it hasn't started sending yet)` : ' (found it: connecting to whoever has it)',
  },
  faseBajando: { es: (a: number, p: string) => ` (bajando ${cant(a, 'archivo', 'archivos')}, ${p} %)`, en: (a: number, p: string) => ` (downloading ${a} ${a === 1 ? 'file' : 'files'}, ${p}%)` },
  formatos: {
    es: 'CSV de Exportify, Chosic, TuneMyMusic o Spotify · un .txt con un "Artista - Tema" por renglón · lo que exporta PAILA desde «Mejorar calidad» o desde una lista que trajiste',
    en: 'CSV from Exportify, Chosic, TuneMyMusic or Spotify · a .txt with one "Artist - Track" per line · what PAILA exports from "Improve quality" or from a list you brought in',
  },
  placeholder: {
    es: 'Un tema por renglón, por ejemplo:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
    en: 'One track per line, for example:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
  },
})

const VISTA = 8

interface Props {
  tanda: TandaEstado
  running: boolean
  status: RunStatus | null
  onTanda: (t: TandaEstado) => void
  onReintentar: (p: ParaReintentar) => void
}

export default function Entrada({ tanda, running, status, onTanda, onReintentar }: Props) {
  const items = tanda.items
  if (!items.length) return null
  const sola = items.length === 1 && items[0].estado === 'espera' && !running ? items[0] : null
  const otra = items.some((i) => i.estado !== 'espera' && i.estado !== 'bajando')
    ? <Boton size="sm" variant="ghost" onClick={async () => onTanda(await window.napia.limpiarTanda())}>{T.sacarTerminadas}</Boton>
    : null

  if (sola) {
    const list = sola.list
    return (
      <section className="napia-bloque">
        <header className="napia-bloque-cab"><h3>{T.laLista}<Info tip={TIP.lista} /></h3>
          <Boton size="sm" variant="ghost" className="push-right" title={T.sacarListaTip} onClick={async () => onTanda(await window.napia.sacarDeTanda(sola.id))}>{T.sacarLista}</Boton></header>
        <ListaRevisable key={sola.id} list={list}>
          <Campo label={T.nombreLista} info={TIP.nombre}>
            <Nombre it={sola} onTanda={onTanda} style={{ width: 320, maxWidth: '100%' }} />
          </Campo>
          <span><b className="num">{n(list.tracks.length)}</b> {T.tema(list.tracks.length)} <Pildora>{sola.reintento ? T.otraBusqueda : esAFondo(list.source) ? T.aFondo : list.source}</Pildora></span>
        </ListaRevisable>
        {list.skipped.length > 0 && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-3)' }}>{T.renglones(list.skipped.length, list.skipped.slice(0, 3).map((s) => `«${s}»`).join(', '), list.skipped.length > 3)}</Aviso>}
      </section>
    )
  }

  const enEspera = items.filter((i) => i.estado === 'espera')
  return (
    <section className="napia-bloque">
      <header className="napia-bloque-cab"><h3>{items.length > 1 ? T.tanda(n(items.length)) : T.laLista}<Info tip={TIP.tanda} /></h3><span className="push-right">{otra}</span></header>
      <div className="tanda" role="table" aria-label={T.listasTanda}>
        {items.map((it, i) => <FilaTanda key={it.id} it={it} n={i + 1} status={status} primeraEnEspera={enEspera[0]?.id === it.id} ultimaEnEspera={enEspera[enEspera.length - 1]?.id === it.id} onTanda={onTanda} onReintentar={onReintentar} />)}
      </div>
    </section>
  )
}


/** La lista sola: su cabecera, «Revisar la lista» (Revisar.tsx) y los primeros temas, cada uno con su señal si se revisó. */
function ListaRevisable({ list, children }: { list: NapiaList; children: React.ReactNode }) {
  const rev = useRevision(list.tracks), exige = useExige()
  return <>
    <div className="row lista-cab">{children}<RevisarBoton rev={rev} cuantos={list.tracks.length} /></div>
    <RevisarEstado rev={rev} temas={list.tracks} />
    <div className="vista-lista">
      {list.tracks.slice(0, VISTA).map((t, i) => (
        <div key={i} className={`vista-fila${rev.res ? ' con-senal' : ''}`}><span className="num muted">{i + 1}</span><span className="ellipsis">{t.artist ? `${t.artist} - ` : ''}{t.title}</span>{rev.res && <span>{rev.res[i] && <SenalRed r={rev.res[i]!} exige={exige} />}</span>}<span className="num muted">{mmss(t.duration)}</span></div>
      ))}
      {list.tracks.length > VISTA && <div className={`vista-fila muted${rev.res ? ' con-senal' : ''}`}><span /><span>{T.yMas(n(list.tracks.length - VISTA))}</span>{rev.res && <span />}<span /></div>}
    </div>
  </>
}

const ESTADO: Record<TandaItem['estado'], { label: string; tone: TonoPildora }> = {
  espera: { get label() { return T.espera }, tone: 'neutro' },
  bajando: { get label() { return T.bajando }, tone: 'acento' },
  terminada: { get label() { return T.terminada }, tone: 'ok' },
  cortada: { get label() { return T.cortada }, tone: 'neutro' },
  frenada: { get label() { return T.frenada }, tone: 'error' },
}

/** En qué está el intento de la carpeta entera (core/sockseek/disco-correr.ts, faseDeCorrida). */
function fraseFase(f: FaseCarpeta | null | undefined): string {
  if (!f) return ''
  if (f.tipo === 'buscando') return T.faseBuscando(f.artista, f.otroNombre)
  if (f.tipo === 'turno') return T.faseTurno
  if (f.tipo === 'enCola') return T.faseCola(f.cola ? n(f.cola) : null)
  return T.faseBajando(f.archivos, n(f.porcentaje))
}

/** Una lista de la tanda: nombre (se puede cambiar mientras espera), cuántos temas, cómo va y sus botones. */
function FilaTanda({ it, n: num, status, primeraEnEspera, ultimaEnEspera, onTanda, onReintentar }: { it: TandaItem; n: number; status: RunStatus | null; primeraEnEspera: boolean; ultimaEnEspera: boolean; onTanda: (t: TandaEstado) => void; onReintentar: (p: ParaReintentar) => void }) {
  const r = it.resumen
  const rev = useRevision(it.list.tracks)
  const vivo = it.estado === 'bajando' && status?.tandaId === it.id ? status : null
  const c = vivo?.counts
  const hechos = c ? c.bajado + c.yaEstaba + c.noEncontrado + c.fallo + c.cancelado : 0
  const faltan = r ? r.noEncontrados + r.noSePudieron : 0
  const temas = it.aBajar != null && it.aBajar !== it.list.tracks.length ? T.temasBuscan(n(it.list.tracks.length), n(it.aBajar)) : `${n(it.list.tracks.length)} ${T.tema(it.list.tracks.length)}`
  const e = ESTADO[it.estado]
  return (
    <div className="tanda-fila" role="row">
      <span className="num muted">{num}</span>
      <span className="tanda-nombre">
        {it.estado === 'espera'
          ? <Nombre it={it} onTanda={onTanda} />
          : <b className="ellipsis" title={it.folder ?? undefined}>{it.list.name}</b>}
        <span className="muted small">
          {temas}{it.reintento ? T.otraBusquedaMin : esAFondo(it.list.source) ? T.aFondoMin : ''}{it.carpeta ? T.carpetaEntera(n(it.carpeta.llegaron), n(it.carpeta.de), it.carpeta.truchos) + (it.estado === 'bajando' ? fraseFase(it.carpeta.fase) : '') : ''}
          {r && <> · {cifrasLista(r)}</>}
          {it.problema && <> · {it.problema}</>}
        </span>
        {vivo && <Barra value={vivo.tracks.length ? (hechos / vivo.tracks.length) * 100 : null} className="tanda-barra" />}
        {it.estado === 'espera' && <RevisarEstado rev={rev} temas={it.list.tracks} />}
      </span>
      <Pildora tone={e.tone}>{vivo ? `${e.label} · ${T.deN(n(hechos), n(vivo.tracks.length))}` : e.label}</Pildora>
      <span className="tanda-acciones">
        {it.estado === 'espera' && <>
          <Boton size="sm" variant="ghost" disabled={primeraEnEspera} onClick={async () => onTanda(await window.napia.moverEnTanda(it.id, -1))} title={T.antes} aria-label={T.moverAntes}>↑</Boton>
          <Boton size="sm" variant="ghost" disabled={ultimaEnEspera} onClick={async () => onTanda(await window.napia.moverEnTanda(it.id, 1))} title={T.despues} aria-label={T.moverDespues}>↓</Boton>
          <RevisarBoton rev={rev} cuantos={it.list.tracks.length} ghost />
        </>}
        {faltan > 0 && <Boton size="sm" variant="ghost" onClick={async () => { const h = (await window.napia.historial()).find((x) => x.tandaId === it.id); if (h) onReintentar({ nombre: it.list.name, faltan: h.faltan }) }} title={T.reintentarTip}>{T.reintentar}</Boton>}
        {it.folder && it.estado !== 'espera' && <Boton size="sm" variant="ghost" onClick={() => window.napia.openFolder(it.folder!)}>{T.abrirCarpeta}</Boton>}
        {(it.estado === 'terminada' || it.estado === 'cortada' || it.estado === 'frenada') && <Boton size="sm" variant="ghost" onClick={async () => onTanda(await window.napia.deNuevoEnTanda(it.id))} title={T.otraVezTip}>{T.otraVez}</Boton>}
        {it.estado !== 'bajando' && <Boton size="sm" variant="ghost" onClick={async () => onTanda(await window.napia.sacarDeTanda(it.id))} title={T.sacarTip}>{T.sacar}</Boton>}
      </span>
    </div>
  )
}

/** El nombre de una lista en espera (es el de su carpeta). Se escribe acá y le llega a la tanda un momento después. */
function Nombre({ it, onTanda, style }: { it: TandaItem; onTanda: (t: TandaEstado) => void; style?: CSSProperties }) {
  const [v, setV] = useState(it.list.name)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const editando = useRef(false)
  useEffect(() => { if (!editando.current) setV(it.list.name) }, [it.list.name])
  const guardar = (x: string) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { void window.napia.renombrarEnTanda(it.id, x).then(onTanda) }, 300) }
  return <input value={v} aria-label={T.nombreLista} title={T.nombreCarpeta} style={style}
    onFocus={() => { editando.current = true }} onBlur={() => { editando.current = false }} onChange={(e) => { setV(e.target.value); guardar(e.target.value) }} />
}

/** Lo que pasó con una lista terminada, sin ceros de relleno («0 bajados, 2 no se encontraron» → «2 no se encontraron»). */
export function cifrasLista(r: { bajados: number; yaEstaban?: number; yaEnPaila?: number; noEncontrados?: number; noSePudieron?: number }): string {
  const partes = [
    r.bajados ? `${n(r.bajados)} ${T.bajados(r.bajados)}` : '',
    r.yaEstaban ? `${n(r.yaEstaban)} ${T.yaEstaban(r.yaEstaban)}` : '',
    r.yaEnPaila ? `${n(r.yaEnPaila)} ${T.yaEnPaila}` : '',
    r.noEncontrados ? `${n(r.noEncontrados)} ${T.noEncontrados(r.noEncontrados)}` : '',
    r.noSePudieron ? `${n(r.noSePudieron)} ${T.noSePudieron(r.noSePudieron)}` : '',
  ].filter(Boolean)
  return partes.length ? partes.join(', ') : `0 ${T.bajados(0)}`
}
