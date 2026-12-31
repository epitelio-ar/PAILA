// Bajando, las listas de la tanda: una lista sola en espera se ve entera (su nombre, «Revisar la lista» y los primeros temas); con varias,
// una fila por lista (nombre, cuántos temas, cómo va, subir o bajar, revisar, sacar). La que baja no está acá: es lo de arriba (Bajada.tsx). La
// tanda vive en el proceso principal: sigue aunque la pantalla se recargue. Lo que se suma viene de la sección Buscar (Buscar.tsx).
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Aviso, Boton, Campo, Info, Pildora, SenalRed, type TonoPildora } from '@paila/diseno'
import type { NapiaList, RunStatus, TandaEstado, TandaItem } from '@paila/shared/napia'
import { esAFondo } from '@paila/shared/napia'
import { fraseEscuchar, noConseguidosDe } from '@paila/shared/napia-en-curso'
import { useVerMas } from './verMas'
import type { ParaReintentar } from './Reintentar'
import { cant, plural, textos } from '@paila/shared/idioma'
import { TIP, mmss, n } from './textos'
import { fraseFase } from './fase'
import { RevisarBoton, RevisarEstado, useExige, useRevision } from './Revisar'

const T = textos({
  laLista: { es: 'La lista', en: 'The list' },
  elegido: { es: 'Lo que elegiste', en: 'What you picked' },
  elegidoMin: { es: ' · lo que elegiste', en: ' · what you picked' },
  tanda: { es: (c: string) => `Las ${c} listas`, en: (c: string) => `The ${c} lists` },
  otras: { es: (k: number): string => (k === 1 ? 'La otra lista' : 'Las otras listas'), en: (k: number): string => (k === 1 ? 'The other list' : 'The other lists') },
  sacarLista: { es: 'Sacarla', en: 'Remove it' },
  sacarListaTip: { es: 'La saca de la tanda: para elegir otra, andá a Buscar', en: 'Takes it out of the batch: to choose another one, go to Search' },
  sacarTerminadas: { es: 'Sacar las terminadas', en: 'Remove finished ones' },
  nombreLista: { es: 'Nombre de la lista', en: 'List name' },
  tema: { es: (c: number) => plural(c, 'tema', 'temas'), en: (c: number) => plural(c, 'track', 'tracks') },
  otraBusqueda: { es: 'Otra búsqueda', en: 'Another search' },
  aFondo: { es: 'Búsqueda a fondo', en: 'Deep search' },
  aFondoMin: { es: ' · búsqueda a fondo', en: ' · deep search' },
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
  noConseguidos: { es: (c: number) => plural(c, 'no se consiguió', 'no se consiguieron'), en: () => "couldn't be obtained" },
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
  carpetaEntera: { es: (l: string, d: string, t: number) => ` · carpeta entera: ${l} de ${d}${t ? `, ${cant(t, 'trucho', 'truchos')}` : ''}`, en: (l: string, d: string, t: number) => ` · whole folder: ${l} of ${d}${t ? `, ${t} bogus` : ''}` },
})

const FILAS = 200

interface Props {
  tanda: TandaEstado
  running: boolean
  status: RunStatus | null
  onTanda: (t: TandaEstado) => void
  onReintentar: (p: ParaReintentar) => void
}

export default function Entrada({ tanda, running, status, onTanda, onReintentar }: Props) {
  // la que baja tiene su lugar arriba (Bajada.tsx): acá, las otras
  const items = tanda.items.filter((i) => !(running && i.id === status?.tandaId)), espera = items.filter((i) => i.estado === 'espera')
  if (!items.length) return null
  const sola = items.length === 1 && espera.length === 1 && !running ? items[0] : null
  if (sola) {
    const list = sola.list
    return (
      <section className="caja-lista">
        <header className="res-cab"><h2 className="titulo">{T.laLista}</h2><Info tip={TIP.lista} />
          <button type="button" className="link" title={T.sacarListaTip} onClick={async () => onTanda(await window.napia.sacarDeTanda(sola.id))}>{T.sacarLista}</button></header>
        <ListaRevisable key={sola.id} list={list}>
          <Campo label={T.nombreLista} info={TIP.nombre}>
            <Nombre it={sola} onTanda={onTanda} style={{ width: 320, maxWidth: '100%' }} />
          </Campo>
          <span><b className="num">{n(list.tracks.length)}</b> {T.tema(list.tracks.length)} <Pildora>{sola.eleccion ? T.elegido : sola.reintento ? T.otraBusqueda : esAFondo(list.source) ? T.aFondo : list.source}</Pildora></span>
        </ListaRevisable>
        {list.skipped.length > 0 && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-3)' }}>{T.renglones(list.skipped.length, list.skipped.slice(0, 3).map((s) => `«${s}»`).join(', '), list.skipped.length > 3)}</Aviso>}
      </section>
    )
  }
  return (
    <section className="caja-lista">
      <header className="res-cab"><h2 className="titulo">{running ? T.otras(items.length) : items.length > 1 ? T.tanda(n(items.length)) : T.laLista}</h2><Info tip={TIP.tanda} />
        {items.some((i) => i.estado !== 'espera') && <button type="button" className="link" onClick={async () => onTanda(await window.napia.limpiarTanda())}>{T.sacarTerminadas}</button>}</header>
      <div className="tanda" role="table" aria-label={T.listasTanda}>
        {items.map((it) => <FilaTanda key={it.id} it={it} n={tanda.items.indexOf(it) + 1} primeraEnEspera={espera[0]?.id === it.id} ultimaEnEspera={espera[espera.length - 1]?.id === it.id} onTanda={onTanda} onReintentar={onReintentar} />)}
      </div>
    </section>
  )
}

/** La lista sola: su cabecera, «Revisar la lista» (Revisar.tsx) y sus temas, cada uno con su señal si se revisó. */
function ListaRevisable({ list, children }: { list: NapiaList; children: React.ReactNode }) {
  const rev = useRevision(list.tracks), exige = useExige(), { tope, mas } = useVerMas(list.tracks.length, FILAS)
  return <>
    <div className="row lista-cab">{children}<RevisarBoton rev={rev} cuantos={list.tracks.length} ghost /></div>
    <RevisarEstado rev={rev} temas={list.tracks} />
    <div className="vista-lista">
      {list.tracks.slice(0, tope).map((t, i) => (
        <div key={i} className={`vista-fila${rev.res ? ' con-senal' : ''}`}><span className="num muted">{i + 1}</span><span className="ellipsis">{t.artist ? `${t.artist} - ` : ''}{t.title}</span>{rev.res && <span>{rev.res[i] && <SenalRed r={rev.res[i]!} exige={exige} />}</span>}<span className="num muted">{mmss(t.duration)}</span></div>
      ))}
      {mas}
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

/** Una lista de la tanda: nombre (se puede cambiar mientras espera), cuántos temas, cómo va y sus botones. */
function FilaTanda({ it, n: num, primeraEnEspera, ultimaEnEspera, onTanda, onReintentar }: { it: TandaItem; n: number; primeraEnEspera: boolean; ultimaEnEspera: boolean; onTanda: (t: TandaEstado) => void; onReintentar: (p: ParaReintentar) => void }) {
  const r = it.resumen
  const rev = useRevision(it.list.tracks)
  const faltan = r ? noConseguidosDe(r) : 0
  const temas = it.aBajar != null && it.aBajar !== it.list.tracks.length ? T.temasBuscan(n(it.list.tracks.length), n(it.aBajar)) : `${n(it.list.tracks.length)} ${T.tema(it.list.tracks.length)}`
  const e = ESTADO[it.estado]
  return (
    <div className="tanda-fila" role="row">
      <span className="num muted">{num}</span>
      <span className="tanda-nombre">
        {it.estado === 'espera'
          ? <Nombre it={it} onTanda={onTanda} />
          : <b className="dos-renglones" title={it.folder ?? undefined}>{it.list.name}</b>}
        <span className="muted small">
          {temas}{it.eleccion ? T.elegidoMin : it.reintento ? T.otraBusquedaMin : esAFondo(it.list.source) ? T.aFondoMin : ''}{it.carpeta && it.carpeta.de > 0 ? T.carpetaEntera(n(it.carpeta.llegaron), n(it.carpeta.de), it.carpeta.truchos) + (it.estado === 'bajando' ? fraseFase(it.carpeta.fase) : '') : ''}
          {r && <> · {cifrasLista(r)}</>}
          {it.problema && <> · {it.problema}</>}
        </span>
        {it.estado === 'espera' && <RevisarEstado rev={rev} temas={it.list.tracks} />}
      </span>
      <Pildora tone={e.tone}>{e.label}</Pildora>
      <span className="tanda-acciones">
        {it.estado === 'espera' && <>
          <Boton size="sm" variant="ghost" disabled={primeraEnEspera} onClick={async () => onTanda(await window.napia.moverEnTanda(it.id, -1))} title={T.antes} aria-label={T.moverAntes}>↑</Boton>
          <Boton size="sm" variant="ghost" disabled={ultimaEnEspera} onClick={async () => onTanda(await window.napia.moverEnTanda(it.id, 1))} title={T.despues} aria-label={T.moverDespues}>↓</Boton>
          <RevisarBoton rev={rev} cuantos={it.list.tracks.length} ghost />
        </>}
        {faltan > 0 && <Boton size="sm" variant="ghost" onClick={async () => { const h = (await window.napia.historial()).find((x) => x.tandaId === it.id); if (h) onReintentar({ nombre: it.list.name, de: it.list.de ?? it.id, faltan: h.faltan }) }} title={T.reintentarTip}>{T.reintentar}</Boton>}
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

/** Lo que pasó con una lista terminada, sin ceros de relleno («0 bajados, 2 no se consiguieron» → «2 no se consiguieron»). */
export function cifrasLista(r: { bajados: number; yaEstaban?: number; yaEnPaila?: number; noEncontrados?: number; noSePudieron?: number; soloFalsa?: number; sinMejor?: number; paraEscuchar?: number }): string {
  const no = noConseguidosDe(r)
  const partes = [
    r.bajados ? `${n(r.bajados)} ${T.bajados(r.bajados)}` : '',
    r.paraEscuchar ? fraseEscuchar(r.paraEscuchar) : '',
    r.yaEstaban ? `${n(r.yaEstaban)} ${T.yaEstaban(r.yaEstaban)}` : '',
    r.yaEnPaila ? `${n(r.yaEnPaila)} ${T.yaEnPaila}` : '',
    no ? `${n(no)} ${T.noConseguidos(no)}` : '',
  ].filter(Boolean)
  return partes.length ? partes.join(', ') : `0 ${T.bajados(0)}`
}
