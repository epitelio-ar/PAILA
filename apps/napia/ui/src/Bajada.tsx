// Bajando, lo que baja o está por bajar (rediseño del 30/12, D254): el recuadro de arriba (Heroe.tsx) con una sola cuenta, «Llegaron N de
// M», la misma del menú y de PAILA (`avanceDe`), y «Parar» o «Bajar»; los avisos (SoulseekQt, el disco lleno, un problema); lo que manda
// Bajando.tsx (`children`: las listas de la tanda) y los temas (Temas.tsx). Apenas se toca Bajar la pantalla ya es la de la bajada, con los
// temas en «Preparando…», aunque sockseek todavía no arrancó. La conexión (el puerto) no se muestra en el camino normal: NAPIA la arregla
// sola; está en el pie (PieBajada.tsx). Lo que terminó es Termino.tsx.
import { useMemo, type ReactNode } from 'react'
import { Aviso, Boton, Icon, Info } from '@paila/diseno'
import { raizDe, type Destino, type FirewallDiag, type PuertoInfo, type RunStatus, type SockseekInfo, type TandaEstado, type TandaItem, type TrackProgress } from '@paila/shared/napia'
import { buscarPedido } from '@paila/shared/como-se-pide'
import { avanceDe, paraEscuchar, sePuedeElegir, yaLlego } from '@paila/shared/napia-en-curso'
import { num } from '@paila/shared/idioma'
import { TIP, n } from './textos'
import Heroe from './Heroe'
import PieBajada from './PieBajada'
import Puerto from './Puerto'
import Temas from './Temas'
import { T } from './Bajada.textos'
import { espacioTanda } from './espacio'
import { FILTRO, claveFila, enLaCarpeta } from './grupos'
import { ahoraFase } from './fase'
import { faltaDe, type ParaReintentar } from './Reintentar'
import { tapasDe } from './tapas'
import { useElegir } from './useElegir'

export interface PropsBajada {
  tanda: TandaEstado
  ready: boolean
  info: SockseekInfo | null
  status: RunStatus | null
  onStatus: (s: RunStatus) => void
  onReintentar: (p: ParaReintentar) => void
  /** Abre la ventana «Cuenta de Soulseek» (si Soulseek no aceptó la cuenta, o falta). */
  onCuenta: () => void
  /** El puerto según la última prueba (antes de bajar). */
  puerto: PuertoInfo | null
  onProbarPuerto: () => void
  /** Cambió el firewall (después de Arreglarlo). */
  onFirewall: (f: FirewallDiag | null) => void
  /** Dónde queda lo bajado (hay que confirmarla la primera vez). */
  destino: Destino | null
  /** Arranca la tanda (App.tsx). `arrancando`: se tocó y sockseek todavía no contestó; `error`: por qué no arrancó. */
  onBajar?: () => void
  arrancando?: boolean
  error?: string | null
  /** Se eligió a mano la versión de un tema (ElegirCual.tsx): la tanda cambió y, si no baja nada, hay que arrancar. */
  onElegida?: (t: TandaEstado) => void
  /** «Van a …» (Bajando.tsx). */
  vanA?: ReactNode
  /** Las listas de la tanda y lo que se sabe de la que espera: entre el recuadro y los temas. */
  children?: ReactNode
}

const gb = (b: number) => `${num(b / 1e9, { maximumFractionDigits: b < 1e10 ? 1 : 0 })} GB`

/** La lista que va a empezar, como si ya bajara: sus temas esperando («Preparando…»), hasta que sockseek conteste. */
function porEmpezar(it: TandaItem): RunStatus {
  const tracks = it.list.tracks.map((t): TrackProgress => ({ artist: t.artist, title: t.title, state: 'espera', percent: null, detail: null, path: null, format: null }))
  return { running: true, preparando: true, tandaId: it.id, listName: it.list.name, folder: null, tracks, counts: { espera: tracks.length, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 }, peerErrors: 0, problem: null, puerto: null, finished: null, log: [], calidad: null }
}

export default function Bajada({ tanda, ready, info, status: real, onStatus, onBajar, arrancando, error, puerto, onProbarPuerto, onFirewall, destino, onReintentar, onCuenta, onElegida, vanA, children }: PropsBajada) {
  const items = tanda.items, espera = items.filter((i) => i.estado === 'espera')
  const status = arrancando && !real?.running && espera.length ? porEmpezar(espera[0]) : real
  const running = !!status?.running, confirmado = !!destino?.confirmado
  const terminadas = items.filter((i) => i.estado !== 'espera' && i.estado !== 'bajando')
  // con una sola lista su renglón ya dice el motivo: se repite solo si agrega algo (prueba de nuevo sola, o ya no)
  const frenadaDiceAlgo = espera.length > 0 || !!tanda.frenada?.sigue || items.some((i) => i.estado === 'frenada' && i.problema !== tanda.frenada?.motivo)
  // cuántos temas se van a buscar: sin lo que ya está en PAILA (null: todavía no se sabe)
  const aBajar = espera.reduce((s, i) => s + (i.aBajar ?? i.list.tracks.length), 0), nada = espera.length > 0 && aBajar === 0
  // si la tanda no entra en el disco de la carpeta elegida, se avisa antes de arrancar
  const espacio = espacioTanda(aBajar, destino?.disco?.libre)

  const itemVivo = items.find((i) => i.id === status?.tandaId) ?? null
  const pedidos = itemVivo?.list.tracks, pedidoDe = useMemo(() => buscarPedido(pedidos ?? []), [pedidos])
  const esta = itemVivo ? raizDe(itemVivo, items) : ''
  // lo que ya se eligió de esta lista espera su turno, primero en la fila: se ve en su lugar, y no como algo por elegir
  const elegidas = new Map(espera.filter((i) => i.eleccion && raizDe(i, items) === esta).flatMap((i) => i.list.tracks.map((t) => [claveFila(t.origen ?? t), t.elegido?.dice ?? ''] as const)))
  const tracks = (status?.tracks ?? []).map((t): TrackProgress => {
    const dice = elegidas.size && !t.sacado ? elegidas.get(claveFila(pedidoDe(t)?.origen ?? t)) : undefined
    return dice === undefined ? t : { ...t, state: 'cancelado', calidad: null, motivo: null, elegido: true, detail: T.elegiste(dice) }
  })
  // los temas a la vista: los de la lista que baja o, parada, los de la última (si lo que espera es otra, eso es lo que importa)
  const conTemas = !!status && (running || !!status.finished) && tracks.length > 0 && (running || !espera.length)
  const { llegaron, total } = avanceDe(tracks)
  const faltanTemas = tracks.filter(FILTRO.faltan), noEncontrados = status?.counts.noEncontrado ?? 0
  // «no se pudieron bajar» cuenta también las que llegaron truchas o no eran mejores
  const noSePudo = faltanTemas.length - noEncontrados
  const reintentar = (ts = faltanTemas) => status && onReintentar({ nombre: status.listName ?? '', de: esta || undefined, carpeta: status.folder, faltan: ts.map((t) => ({ artist: t.artist, title: t.title, album: pedidoDe(t)?.album ?? null, origen: pedidoDe(t)?.origen, renglones: t.renglones, ...faltaDe(t) })) })
  const elegir = useElegir({ temas: tracks.filter(sePuedeElegir), sola: running && !arrancando ? status?.tandaId : null, onOtraForma: (t) => reintentar([t]), onElegida: (t) => onElegida?.(t), deCual: (t) => ({ lista: esta, duration: pedidoDe(t)?.duration ?? null }) })
  // cada fila tiene algo para hacer (la persona 2, 01/11: tocó 55 veces filas que no hacían nada): tu copia, buscarlo de otra forma o verlo en PAILA
  const accionDe = (t: TrackProgress) => t.calidad?.tuya && t.calidad.estado !== 'reemplazado' && !paraEscuchar(t)
    ? <button type="button" className="link small" onClick={() => void window.napia.verEnPaila('', `${t.artist} ${t.title}`)} title={T.verTuyaTip}>{T.verTuya}</button>
    : sePuedeElegir(t) && onElegida ? elegir.accion(t)
    : FILTRO.faltan(t) ? <Boton variant="ghost" onClick={() => reintentar([t])} title={T.otraBusquedaTip}>{T.otraFormaUno}</Boton>
      : yaLlego(t) && enLaCarpeta(t) && status?.folder ? <button type="button" className="fila-tema-icono ver" onClick={() => void window.napia.verEnPaila(status.folder!)} title={T.verBajadoTip} aria-label={T.verBajado}><Icon name="inbox" size={15} /></button> : null

  const nLista = items.findIndex((i) => i.id === status?.tandaId) + 1, parada = !running && !espera.length
  const nombre = status?.listName ?? espera[0]?.list.name ?? items[0]?.list.name ?? ''
  const botonBajar = tanda.frenada && espera.length && terminadas.length ? T.seguirTanda(n(espera.length), espera.length)
    : espera.length > 1 ? T.bajarTanda(n(espera.length), n(aBajar)) : espera.length === 1 ? T.bajarCon(n(aBajar), aBajar) : T.seguir
  const porQueNo = !ready ? T.faltaPreparar : nada ? T.yaEstanTodos(espera.length > 1) : !confirmado ? T.faltaConfirmar : null
  return (
    <>
      {running
        ? <Heroe titulo={T.llegaron(llegaron, n(llegaron), n(total))} barra={total ? (llegaron / total) * 100 : null}
          sub={<>{items.length > 1 && nLista > 0 ? T.laDe(nombre, n(nLista), n(items.length)) : itemVivo?.eleccion ? T.loQueElegiste(nombre) : `«${nombre}». `}{itemVivo?.carpeta?.fase && <b>{ahoraFase(itemVivo.carpeta.fase)} </b>}{T.minimizar}</>}
          derecha={<>
            <Boton variant="ghost" size="lg" disabled={!real?.running} onClick={async () => onStatus(await window.napia.cancel())} title={espera.length ? T.cortarTip : T.pararTip}>{espera.length ? T.cortarTodo : T.cortar}</Boton>
            {espera.length > 0 && !arrancando && <button type="button" className="link" onClick={async () => onStatus(await window.napia.cancel(true))} title={T.saltearTip}>{T.saltear}</button>}
          </>} />
        : <Heroe titulo={parada ? T.llegaron(llegaron, n(llegaron), n(total)) : nada ? T.nadaPara : T.paraBajar(n(aBajar), aBajar)}
          sub={parada ? <>{`«${nombre}». `}{status?.finished?.cancelled ? T.cortasteBajada : ''}</> : <>{espera.length > 1 ? T.enListas(n(espera.length)) : `«${nombre}». `}{vanA}</>}
          barra={parada && total ? (llegaron / total) * 100 : undefined}
          derecha={<Boton size="lg" disabled={!!porQueNo || !onBajar} onClick={onBajar}>{botonBajar}</Boton>}>
          {porQueNo && <p className="heroe-nota">{porQueNo}</p>}
        </Heroe>}

      {info?.exe && !info.freno && !running && <Aviso tone="atencion">{T.sinFreno}<Info tip={TIP.freno} />{T.sinFrenoResto}</Aviso>}
      {info?.soulseekQtOpen && !info.cuentaAuto && !running && <Aviso tone="atencion">{T.soulseekQt}</Aviso>}
      {!running && espacio.noEntra && destino?.disco && <Aviso tone="atencion">{T.noEntra(gb(espacio.ocupa), gb(destino.disco.libre!), destino.disco.raiz)}</Aviso>}
      {error && <Aviso tone="error">{T.noArranco}{error}</Aviso>}
      {tanda.frenada && !running && frenadaDiceAlgo && <Aviso tone="atencion">
        {T.tandaFrenada(tanda.frenada.motivo, espera.length)}
        {tanda.frenada.sigue && <> <button className="link" onClick={async () => onStatus(await window.napia.cancel())}>{T.noProbarMas}</button></>}
      </Aviso>}
      {status?.problem && <Aviso tone="error">{status.problem.text}{(status.problem.kind === 'sinCuenta' || status.problem.kind === 'claveMal') && <> <button className="link" onClick={onCuenta}>{T.abrirCuenta}</button></>}</Aviso>}
      {ready && status?.problem?.kind === 'noConecta' && <Puerto puerto={status.puerto ?? (running ? null : puerto)} urgente onProbar={running ? undefined : onProbarPuerto} onFirewall={onFirewall} />}

      {children}
      {conTemas && <Temas status={{ ...status, tracks }} running={running} carpeta={itemVivo?.carpeta} esDisco={!!itemVivo?.list.disco} tapa={tapasDe(itemVivo?.list)} accionDe={accionDe} abiertoDe={(t) => (sePuedeElegir(t) && onElegida ? elegir.panel(t) : null)} onReintentar={() => reintentar()}
        faltaInfo={T.noConseguidosTip(n(noEncontrados), n(noSePudo))} onSacar={(t) => void window.napia.sacarTema(t.artist, t.title)} />}
      {ready && <PieBajada status={status} running={running} puerto={puerto} onProbarPuerto={onProbarPuerto} onFirewall={onFirewall} vanA={running || parada ? vanA : null} folder={status?.folder && conTemas ? status.folder : null} />}
    </>
  )
}
