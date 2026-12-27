// Bajando, la bajada: avisos antes de arrancar (SoulseekQt abierto), el botón (una lista o la tanda entera), el avance de la tanda
// (el total) y el de la lista que está bajando, con sus cifras y sus temas (Temas.tsx: solo lo que baja o espera; lo que llegó y
// lo que no se consiguió, plegado); cortar todo o saltear la lista actual; y al terminar: cuánto bajó y «Abrir PAILA». Solo se
// festeja si bajó algo; con 0, un aviso con el motivo. La conexión (el puerto) no se muestra en el camino normal: NAPIA la arregla
// sola; el cuadro aparece si nadie pudo mandarte nada, o en «Ver el detalle». La calidad real (Calidad.tsx): arriba, cuántos se
// descartaron y reemplazaron. Lo que solo llegó trucho va con lo que no se bajó.
import logo from './assets/logo.png'
import { useState } from 'react'
import { Aviso, Barra, Boton, Info, Festejo } from '@paila/diseno'
import type { Destino, EntradaHistorial, FirewallDiag, PuertoInfo, RunStatus, SockseekInfo, TandaEstado, TrackProgress } from '@paila/shared/napia'
import type { ParaReintentar } from './Reintentar'
import { num } from '@paila/shared/idioma'
import { TIP, n } from './textos'
import Puerto from './Puerto'
import { T } from './Bajada.textos'
import { ResumenCalidad, TC, sinMejorDe } from './Calidad'
import { ResumenFuentes } from './Fuentes'
import { espacioTanda } from './espacio'
import { escucharTip, fraseEscuchar, paraEscuchar } from '@paila/shared/napia-en-curso'
import { contarTanda } from '@paila/shared/napia-cuantos'
import { FILTRO, enLaCarpeta, falsa } from './grupos'
import { ahoraFase } from './fase'
import Temas from './Temas'

/** Cómo se lleva un tema que no se bajó a «Buscar de otra forma». */
const faltaDe = (t: TrackProgress): Pick<ParaReintentar['faltan'][number], 'estado' | 'detalle' | 'motivo'> => t.calidad?.estado === 'sinMejor'
  ? { estado: 'sinMejor', detalle: sinMejorDe(t.calidad) }
  : falsa(t) ? { estado: 'soloFalsa', detalle: t.calidad?.motivo === 'noEsMusica' ? TC.soloNoMusicaSub : t.calidad?.motivo === 'otraVersion' ? TC.soloOtraSub(t.calidad.otra ?? '') : TC.soloFalsaSub, ...(t.calidad?.motivo ? { motivo: t.calidad.motivo } : {}) } : { estado: t.state as 'noEncontrado' | 'fallo', detalle: t.detail }

interface Props {
  tanda: TandaEstado
  ready: boolean
  info: SockseekInfo | null
  status: RunStatus | null
  onStatus: (s: RunStatus) => void
  onOpenPaila: () => void
  /** Abre la Bandeja de PAILA mostrando lo que llegó a esa carpeta. */
  onVerEnPaila: (folder: string) => void
  onReintentar: (p: ParaReintentar) => void
  /** De ahí sale cuántos temas bajó la tanda, contando lo de antes de un corte (napia-cuantos.ts). */
  historial: EntradaHistorial[]
  onHistorial: () => void
  /** Abre la ventana «Cuenta de Soulseek» (si Soulseek no aceptó la cuenta, o falta). */
  onCuenta: () => void
  onRefresh: () => void
  /** El puerto según la última prueba (antes de bajar). */
  puerto: PuertoInfo | null
  onProbarPuerto: () => void
  /** Cambió el firewall (después de Arreglarlo). */
  onFirewall: (f: FirewallDiag | null) => void
  /** Dónde queda lo bajado (hay que confirmarla la primera vez). */
  destino: Destino | null
}

const gb = (b: number) => `${num(b / 1e9, { maximumFractionDigits: b < 1e10 ? 1 : 0 })} GB`
const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
const vigila = (bandeja: string | null | undefined, folder: string | null | undefined) => !!bandeja && !!folder && (norm(folder) === norm(bandeja) || norm(folder).startsWith(norm(bandeja) + '/'))

export default function Bajada({ tanda, ready, info, status, onStatus, onOpenPaila, onVerEnPaila, onRefresh, puerto, onProbarPuerto, onFirewall, destino, onReintentar, historial, onHistorial, onCuenta }: Props) {
  const confirmado = !!destino?.confirmado
  const [detalle, setDetalle] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const running = !!status?.running
  const shown = !!status && (running || !!status.finished) && status.tracks.length + (status.problem ? 1 : 0) > 0
  const items = tanda.items
  const list = items.length ? items : null
  const espera = items.filter((i) => i.estado === 'espera')
  // con una sola lista su renglón ya dice el motivo: se repite solo si agrega algo (prueba de nuevo sola, o ya no)
  const frenadaDiceAlgo = espera.length > 0 || !!tanda.frenada?.sigue || items.some((i) => i.estado === 'frenada' && i.problema !== tanda.frenada?.motivo)
  const terminadas = items.filter((i) => i.estado !== 'espera' && i.estado !== 'bajando')
  // cuántos temas se van a buscar: sin lo que ya está en PAILA (null: todavía no se sabe)
  const aBajar = espera.reduce((s, i) => s + (i.aBajar ?? i.list.tracks.length), 0)
  const start = async () => {
    if (!items.length) return
    setError(null); setSaved(null); onRefresh()
    try {
      // sin nada en espera: vuelve a bajar las que ya terminaron (lo ya bajado se saltea)
      if (!espera.length) for (const i of terminadas) await window.napia.deNuevoEnTanda(i.id)
      onStatus(await window.napia.start())
    } catch (e) { setError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) }
  }

  const c = status?.counts
  const q = status?.calidad ?? null
  const total = status?.tracks.length ?? 0
  const terminados = c ? c.bajado + c.yaEstaba + c.noEncontrado + c.fallo + c.cancelado : 0
  const tracks = status?.tracks ?? []
  const bajados = tracks.filter((t) => t.state === 'bajado' && FILTRO.listos(t)).length
  const faltanTemas = tracks.filter(FILTRO.faltan)
  const faltan = faltanTemas.length
  // «no se pudieron bajar» cuenta también las que llegaron truchas o no eran mejores: con «no se encontraron» suma lo de la pestaña «No se bajaron»
  const noSePudo = faltan - (c?.noEncontrado ?? 0)
  // los «ya estaban» también salen de las filas, con la misma regla que lo bajado: uno que no pasó a tu carpeta o no servía no es conseguido
  const yaEstaban = tracks.filter((t) => t.state === 'yaEstaba' && FILTRO.listos(t)).length
  const conseguidos = c ? bajados + yaEstaban : 0
  const escuchar = tracks.filter(paraEscuchar).length // ni bajados ni faltan: están en la Bandeja
  const fin = status?.finished
  const terminoBien = !!fin && !fin.cancelled && !status?.problem
  // no se conectó con nadie o el router se trabó: no se festeja ni se dice "cortes normales"
  const sinConexion = status?.problem?.kind === 'noConecta' || status?.problem?.kind === 'routerTrabado'
  // el puerto de esta corrida (con la prueba desde afuera) o, antes de bajar, el de la última prueba
  const p = status?.puerto ?? (running ? null : puerto)
  const guardar = faltan > 0 && <Boton variant="ghost" onClick={async () => setSaved(await window.napia.saveMissing())}>{T.guardarFaltan(n(faltan))}</Boton>
  // el disco de cada tema (de la lista pedida), para «Buscar el disco entero»
  const itemVivo = items.find((i) => i.id === status?.tandaId) ?? null
  const pedidos = itemVivo?.list.tracks ?? []
  const pedidoDe = (t: TrackProgress) => pedidos.find((x) => x.artist === t.artist && x.title === t.title)
  const reintentar = (ts = faltanTemas) => status && onReintentar({ nombre: status.listName ?? '', carpeta: status.folder, faltan: ts.map((t) => ({ artist: t.artist, title: t.title, album: pedidoDe(t)?.album ?? null, origen: pedidoDe(t)?.origen, ...faltaDe(t) })) })
  // cada fila tiene algo para hacer (la persona 2, 01/11: tocó 55 veces filas que no hacían nada): tu copia, buscarlo de otra forma o verlo en PAILA
  const accionDe = (t: TrackProgress) => t.calidad?.tuya && t.calidad.estado !== 'reemplazado' && !paraEscuchar(t)
    ? <Boton size="sm" variant="ghost" onClick={() => void window.napia.verEnPaila('', `${t.artist} ${t.title}`)} title={T.verTuyaTip}>{T.verTuya}</Boton>
    : FILTRO.faltan(t) ? <Boton size="sm" variant="ghost" onClick={() => reintentar([t])} title={T.otraBusquedaTip}>{T.otraFormaUno}</Boton>
      : enLaCarpeta(t) && status?.folder ? <Boton size="sm" variant="ghost" onClick={() => void window.napia.verEnPaila(status.folder!)} title={T.verBajadoTip}>{T.verBajado}</Boton> : null
  // la tanda: varias listas o una que ya pasó. El total suma lo terminado, lo que está bajando y lo que espera
  const enTanda = items.length > 1
  const vivo = status?.running ? status : null
  const tot = items.reduce((a, i) => {
    if (i.estado === 'espera') return { hechos: a.hechos, total: a.total + (i.aBajar ?? i.list.tracks.length) }
    if (i.estado === 'bajando' && vivo?.tandaId === i.id) return { hechos: a.hechos + terminados, total: a.total + total }
    const r = i.resumen
    return r ? { hechos: a.hechos + r.total - r.sinTerminar, total: a.total + r.total } : a
  }, { hechos: 0, total: 0 })
  const nLista = items.findIndex((i) => i.estado === 'bajando') + 1
  const tandaTermino = enTanda && !running && !espera.length && terminadas.length === items.length
  const { bajados: bajadosTanda, paraEscuchar: escucharTanda } = contarTanda(items, historial)
  const nada = espera.length > 0 && aBajar === 0
  // si la tanda no entra en el disco de la carpeta elegida, se avisa antes de arrancar
  const espacio = espacioTanda(aBajar, destino?.disco?.libre)
  const botonBajar = tanda.frenada && espera.length && terminadas.length ? T.seguirTanda(n(espera.length), espera.length)
    : espera.length > 1 ? T.bajarTanda(n(espera.length), n(aBajar))
      : espera.length === 1 ? T.bajarCon(n(aBajar))
        : terminadas.length > 1 ? T.volverListas : T.volverLista

  return (
    <section className="napia-bloque napia-bajada">
      {info?.exe && !info.freno && !running && <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-3)' }}>{T.sinFreno}<Info tip={TIP.freno} />{T.sinFrenoResto}</Aviso>}
      {info?.soulseekQtOpen && !info.cuentaAuto && !running && <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-3)' }}>{T.soulseekQt}</Aviso>}
      <div className="row">
        {running
          ? <>
            <Boton variant="danger" size="lg" onClick={async () => onStatus(await window.napia.cancel())} title={espera.length ? T.cortarTip : T.pararTip}>{espera.length ? T.cortarTodo : T.cortar}</Boton>
            {espera.length > 0 && <Boton variant="ghost" onClick={async () => onStatus(await window.napia.cancel(true))} title={T.saltearTip}>{T.saltear}</Boton>}
          </>
          : <Boton size="lg" disabled={!list || !ready || !confirmado || nada} onClick={start}>{botonBajar}</Boton>}
        {!list && <span className="muted">{T.primeroElegi}</span>}
        {list && !ready && !running && <span className="muted">{T.faltaPreparar}</span>}
        {list && ready && nada && !running && <span className="muted">{T.yaEstanTodos(espera.length > 1)}</span>}
        {list && ready && !confirmado && !running && <span className="muted">{T.faltaConfirmar}</span>}
        {running && <span><b>{itemVivo?.carpeta?.fase ? ahoraFase(itemVivo.carpeta.fase) : T.esnifando}</b> <span className="muted">{T.minimizar}</span></span>}
      </div>
      {!running && espacio.noEntra && destino?.disco && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-3)' }}>{T.noEntra(gb(espacio.ocupa), gb(destino.disco.libre!), destino.disco.raiz)}</Aviso>}
      {error && <Aviso tone="error" style={{ marginTop: 'var(--sp-3)' }}>{T.noArranco}{error}</Aviso>}
      {tanda.frenada && !running && frenadaDiceAlgo && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-3)' }}>
        {T.tandaFrenada(tanda.frenada.motivo, espera.length)}
        {tanda.frenada.sigue && <> <button className="link" onClick={async () => onStatus(await window.napia.cancel())}>{T.noProbarMas}</button></>}
      </Aviso>}

      {tandaTermino && (
        <Festejo imagen={logo} titulo={T.festejoTanda(bajadosTanda, n(items.length), escucharTanda)}
          acciones={<><Boton onClick={onOpenPaila}>{T.abrirPaila}</Boton><Boton variant="ghost" onClick={onHistorial}>{T.verHistorial}</Boton></>}>
          {escucharTanda > 0 && <><b>{fraseEscuchar(escucharTanda)}</b><Info tip={escucharTip()} />. </>}{T.cadaCarpeta}
        </Festejo>
      )}

      {status?.problem && <Aviso tone="error" style={{ marginTop: 'var(--sp-3)' }}>{status.problem.text}{(status.problem.kind === 'sinCuenta' || status.problem.kind === 'claveMal') && <> <button className="link" onClick={onCuenta}>{T.abrirCuenta}</button></>}</Aviso>}
      {list && ready && status?.problem?.kind === 'noConecta' && <div style={{ marginTop: 'var(--sp-3)' }}><Puerto puerto={p} urgente onProbar={running ? undefined : onProbarPuerto} onFirewall={onFirewall} /></div>}

      {/* terminada una tanda de varias listas, el festejo de la tanda es el resumen: el detalle de la última lista (a veces la
          «Búsqueda a fondo» con un tema) decía «no bajó nada» debajo de «la tanda bajó 5» (15/12); cada lista está en Historial */}
      {shown && c && !tandaTermino && (
        <>
          {/* una sola barra: la de la lista que baja; la tanda, chico al lado (14/12) */}
          <div className="avance-cab">
            <Barra big value={total ? (terminados / total) * 100 : null} tone={fin && !fin.cancelled && conseguidos > 0 ? 'ok' : 'acento'} />
            <span className="num muted">{T.de(n(terminados), n(total))}</span>
            {enTanda && running && nLista > 0 && <span className="muted small">{T.tandaVa(n(nLista), n(items.length), n(tot.hechos), n(tot.total))}</span>}
          </div>
          <Temas status={status} running={running} carpeta={itemVivo?.carpeta} esDisco={!!itemVivo?.list.disco} accionDe={accionDe} faltaInfo={T.noConseguidosTip(n(c.noEncontrado), n(noSePudo))} onReintentar={(ts) => reintentar(ts?.filter(FILTRO.faltan))} onSacar={(t) => void window.napia.sacarTema(t.artist, t.title)}>
            {q && <ResumenCalidad cuenta={q} />}
            <ResumenFuentes fama={status.fama} />
            {status.peerErrors > 0 && !sinConexion && <p className="muted small">{T.cortesNormales(n(status.peerErrors))}<Info tip={TIP.cortes} /></p>}
            {fin && escuchar > 0 && conseguidos === 0 && (
              <Aviso style={{ marginTop: 'var(--sp-3)' }}><b>{fraseEscuchar(escuchar)}</b><Info tip={escucharTip()} />{status.folder && <div className="row" style={{ marginTop: 'var(--sp-2)' }}><Boton size="sm" onClick={() => onVerEnPaila(status.folder!)} title={T.verEnPailaTip}>{T.verEnPaila}</Boton>{guardar}</div>}</Aviso>
            )}
            {terminoBien && conseguidos > 0 && !tandaTermino && (
              <Festejo imagen={logo} titulo={T.festejo(bajados, yaEstaban)}
                acciones={<>
                  {/* lo resaltado es ver lo bajado en PAILA, no abrirla sin más (el autor, 04/12) */}
                  {status.folder && <Boton onClick={() => onVerEnPaila(status.folder!)} title={T.verEnPailaTip}>{T.verEnPaila}</Boton>}
                  <Boton variant={status.folder ? 'ghost' : undefined} onClick={onOpenPaila}>{T.abrirPaila}</Boton>
                  {status.folder && <Boton variant="ghost" onClick={() => window.napia.openFolder(status.folder!)}>{T.abrirCarpeta}</Boton>}
                  {guardar}
                </>}>
                {status.folder && <span>{T.quedaronEn}<b>{status.folder}</b>. </span>}
                {vigila(destino?.bandeja, status.folder)
                  ? <span>{T.laBandeja}<Info tip={TIP.bandeja} />{T.loRevisa}</span>
                  : <span>{T.abriPaila}<Info tip={TIP.bandeja} />{T.teOfrece}</span>}
                {saved && <div className="small">{T.guardada(saved)}</div>}
              </Festejo>
            )}
            {fin && !fin.cancelled && conseguidos === 0 && !escuchar && !sinConexion && (
              <Aviso tone="atencion" style={{ marginTop: 'var(--sp-3)' }}>
                <b>{T.noBajoNada}</b>{' '}
                {c.fallo ? (c.fallo === 1 ? T.encontro1 : T.encontroVarios(n(c.fallo))) + T.motivoCadaUno : c.noEncontrado ? T.noEncontroNinguno : T.miraDetalle}
                {guardar && <div className="row" style={{ marginTop: 'var(--sp-2)' }}>{guardar}</div>}
                {saved && <div className="small">{T.guardada(saved)}</div>}
              </Aviso>
            )}
            {fin?.cancelled && <Aviso style={{ marginTop: 'var(--sp-3)' }}>{T.cortasteBajada}</Aviso>}
          </Temas>
        </>
      )}

      {list && ready && (
        <div className="detalle">
          <button className="link" onClick={() => setDetalle(!detalle)}>{detalle ? T.ocultarDetalle : status?.log.length ? T.verDetalle : T.verConexion}</button>
          {detalle && status?.problem?.kind !== 'noConecta' && <div style={{ marginTop: 'var(--sp-2)' }}><Puerto puerto={p} onProbar={running ? undefined : onProbarPuerto} onFirewall={onFirewall} /></div>}
          {detalle && !!status?.log.length && <pre className="registro">{status.log.join('\n')}</pre>}
        </div>
      )}
    </section>
  )
}
