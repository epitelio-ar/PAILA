// La pantalla de NAPIA (rediseño del 14/12, el autor: «mejoraste el menú superficialmente nomás»): una barra lateral fija con cinco
// secciones (secciones.ts) y, abajo de ella, lo que está pasando con la bajada (se ve desde cualquier sección); a la derecha, la
// sección elegida: Buscar (el buscador y las otras formas de traer una lista), Bajando (la tanda y su avance), Historial,
// Compartir y Ajustes. Arriba de la sección, solo si hay un problema, lo que falta para usar sockseek y el permiso de Windows (el
// firewall, que se mira apenas aparece sockseek). La tanda vive en el proceso principal: sigue aunque la pantalla se recargue.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Destino, EntradaHistorial, EstadoCompartir, FirewallDiag, NapiaOptions, PuertoInfo, RunStatus, SockseekInfo, TandaEstado } from '@paila/shared/napia'
import Preparar from './Preparar'
import Firewall from './Firewall'
import { firewallMal } from '@paila/shared/firewall'
import BarraLateral from './BarraLateral'
import Buscar from './Buscar'
import Bajando from './Bajando'
import Historial from './Historial'
import { Compartir } from './Compartir'
import Ajustes from './Ajustes'
import Anotar from './Anotar'
import { mirarUso } from '@paila/diseno'
import Cuenta from './Cuenta'
import VersionNueva from './VersionNueva'
import { AvisosDeDatos } from './AvisosDeDatos'
import type { AccionMenu } from '@paila/shared/napia-cuenta'
import Reintentar, { type ParaReintentar } from './Reintentar'
import { estadoBajada, hayQueReleerHistorial, seccionInicial, type Seccion } from './secciones'
import { textos } from '@paila/shared/idioma'

const T = textos({
  yaAbierto: { es: 'PAILA ya está abierto: mirá su Bandeja.', en: "PAILA is already open: check its Inbox." },
  noEsta: { es: 'No encontramos PAILA en esta compu.', en: "We couldn't find PAILA on this computer." },
  abriendo: { es: 'Abriendo PAILA…', en: 'Opening PAILA…' },
  abriendoBandeja: { es: 'Abriendo la Bandeja de PAILA…', en: "Opening PAILA's Inbox…" },
})

const SECCION_MENU: Partial<Record<AccionMenu, Seccion>> = { buscar: 'buscar', bajando: 'bajando', historial: 'historial', compartir: 'compartir', ajustes: 'ajustes' }

export default function App() {
  const [info, setInfo] = useState<SockseekInfo | null>(null)
  // Anotar, solo donde ya existe la carpeta de notas (la PC del autor)
  const [anotar, setAnotar] = useState(false)
  useEffect(() => { void window.napia.notaHay().then(setAnotar, () => setAnotar(false)) }, [])
  const [tanda, setTanda] = useState<TandaEstado>({ items: [], frenada: null })
  const [destino, setDestino] = useState<Destino | null>(null)
  const [options, setOptions] = useState<NapiaOptions | null>(null)
  const [status, setStatus] = useState<RunStatus | null>(null)
  const [paila, setPaila] = useState<string | null>(null)
  const [puerto, setPuerto] = useState<PuertoInfo | null>(null)
  const [firewall, setFirewall] = useState<FirewallDiag | null>(null)
  // se apretó Arreglarlo: el cuadro queda (con cómo salió) aunque ya esté bien
  const [arreglado, setArreglado] = useState(false)
  const [vista, setVista] = useState<Seccion>('buscar')
  // con el modo creador, también cada clic y cada tramo de scroll (@paila/diseno uso.ts; `npm run uso`)
  const vistaActual = useRef(vista); vistaActual.current = vista
  useEffect(() => (anotar ? mirarUso(() => vistaActual.current, (e) => { void window.napia.notaUso(e).catch(() => null) }) : undefined), [anotar])
  const [historial, setHistorial] = useState<EntradaHistorial[]>([])
  const [compartir, setCompartir] = useState<EstadoCompartir | null>(null)
  const [reintentar, setReintentar] = useState<ParaReintentar | null>(null)
  // «Buscar el disco entero» (desde «Buscar de otra forma»): Buscar arranca con ese texto
  const [buscarCon, setBuscarCon] = useState<{ texto: string; n: number } | undefined>()
  // la ventana "Cuenta de Soulseek" (Ajustes o Archivo → Cuenta de Soulseek…)
  const [cuenta, setCuenta] = useState(false)

  // el logo lleva al inicio: Buscar, arriba de todo, con el cursor en el buscador
  const principal = useRef<HTMLElement>(null)
  const irA = (s: Seccion) => { setVista(s); setTimeout(() => principal.current?.scrollTo({ top: 0 }), 0) }
  const irAlInicio = () => {
    setVista('buscar'); setCuenta(false); setReintentar(null)
    setTimeout(() => { principal.current?.scrollTo({ top: 0 }); document.querySelector<HTMLInputElement>('.buscar-caja input')?.focus() }, 0)
  }
  const refresh = useCallback(() => { void window.napia.info().then(setInfo); void window.napia.destino().then(setDestino) }, [])
  const cargarHistorial = useCallback(() => { void window.napia.historial().then(setHistorial) }, [])
  useEffect(() => {
    refresh()
    cargarHistorial()
    void window.napia.options().then(setOptions)
    void window.napia.compartir().then(setCompartir).catch(() => {})
    const conexion = setInterval(() => void window.napia.compartir().then(setCompartir).catch(() => {}), 30_000) // el punto de Compartir sigue a la conexión
    // abre en Bajando si ya está bajando o hay algo esperando; si no, en Buscar
    void Promise.all([window.napia.status(), window.napia.tanda()]).then(([s, t]) => { setStatus(s); setTanda(t); setVista(seccionInicial(!!s?.running, t.items.some((i) => i.estado === 'espera'))) })
    // la lista con la que se abrió NAPIA (por ejemplo desde PAILA) entra a la tanda, si no estaba ya, y se ve en Bajando
    void window.napia.initialList().then(async (l) => { if (l) { setVista('bajando'); const t = await window.napia.tanda(); if (!t.items.some((i) => i.list.name === l.name)) setTanda(await window.napia.sumarATanda(l)) } })
    const offStatus = window.napia.onStatus(setStatus)
    // el historial se relee solo si cambió (no con cada aviso de la tanda: secciones.ts)
    let historialVisto: number | undefined
    const offTanda = window.napia.onTanda((t) => { setTanda(t); if (hayQueReleerHistorial(historialVisto, t.historial)) { historialVisto = t.historial; cargarHistorial() } })
    const onFocus = () => refresh()
    const onList = (e: Event) => { void window.napia.openList((e as CustomEvent<string>).detail).then(async (l) => { if (l) { setTanda(await window.napia.sumarATanda(l)); setVista('bajando') } }) }
    window.addEventListener('focus', onFocus)
    window.addEventListener('napia:list', onList)
    return () => { offStatus(); offTanda(); clearInterval(conexion); window.removeEventListener('focus', onFocus); window.removeEventListener('napia:list', onList) }
  }, [refresh, cargarHistorial])

  // los ajustes estaban tomados al abrir y recién ahora se leyeron: lo que se veía era lo de fábrica
  useEffect(() => { if (tanda.ajustes) { refresh(); void window.napia.options().then(setOptions); void window.napia.compartir().then(setCompartir).catch(() => {}) } }, [tanda.ajustes, refresh])

  const running = !!status?.running
  const ready = !!info?.exe && info.hasUser && info.hasPass
  // con sockseek listo, una vez: ¿el router abre el puerto? (tarda unos segundos; se ve "Probando…")
  const probarPuerto = useCallback(() => {
    setPuerto((p) => (p ? { ...p, probando: true } : p))
    void window.napia.puerto(true).then(setPuerto)
  }, [])
  useEffect(() => { if (ready) probarPuerto() }, [ready, probarPuerto])
  // el firewall solo necesita sockseek; lo que trae la prueba del puerto (o una bajada) lo pone al día
  const exe = info?.exe ?? null
  useEffect(() => { if (exe) void window.napia.firewall().then(setFirewall) }, [exe])
  const fwVisto = status?.puerto?.firewall ?? puerto?.firewall
  useEffect(() => { if (fwVisto) setFirewall(fwVisto) }, [fwVisto])
  const onFirewall = useCallback((f: FirewallDiag | null) => {
    setFirewall(f); setArreglado(true)
    setPuerto((p) => (p ? { ...p, firewall: f } : p))
    setStatus((s) => (s?.puerto ? { ...s, puerto: { ...s.puerto, firewall: f } } : s))
  }, [])
  const avisar = (texto: string) => { setPaila(texto); setTimeout(() => setPaila(null), 5000) }
  const openPaila = async () => { const r = await window.napia.openPaila(); avisar(r === 'yaAbierto' ? T.yaAbierto : r === 'noEsta' ? T.noEsta : T.abriendo) }
  const verEnPaila = async (folder: string) => { const r = await window.napia.verEnPaila(folder); avisar(r === 'noEsta' ? T.noEsta : T.abriendoBandeja) }
  // historial: «Dónde quedó» (PAILA, Sonido) y «Seguir» una lista que quedó sin terminar
  const verRastro = async (id: string) => { const r = await window.napia.verEnPaila('', undefined, id); avisar(r === 'noEsta' ? T.noEsta : T.abriendo) }
  const cambiarOpciones = (o: NapiaOptions) => { setOptions(o); void window.napia.setOptions(o) }
  // el menú de arriba (electron/menu.ts): lo que es de la pantalla
  const menu = useRef<(a: AccionMenu) => void>(() => {})
  menu.current = (a) => {
    if (a === 'abrirLista') void window.napia.openList().then(async (l) => { if (l) { setTanda(await window.napia.sumarATanda(l)); irA('bajando') } }, () => {})
    else if (a === 'carpeta') void window.napia.destino().then((d) => window.napia.openFolder(d.folder))
    else if (a === 'cuenta') { if (info?.exe) setCuenta(true) }
    else if (a === 'abrirPaila') void openPaila()
    else if (a === 'sockseek') void window.napia.openSockseekPage()
    else if (SECCION_MENU[a]) irA(SECCION_MENU[a]!)
  }
  useEffect(() => window.napia.onMenu((a) => menu.current(a)), [])
  const seguir = async (tandaId: string) => {
    setTanda(await window.napia.deNuevoEnTanda(tandaId))
    setStatus(await window.napia.start())
    irA('bajando')
  }

  return (
    <div className="napia">
      <BarraLateral seccion={vista} onSeccion={irA} onInicio={irAlInicio} bajada={estadoBajada(tanda, status, historial)} historial={historial.length}
        compartiendo={!!compartir?.carpeta && compartir.existe && compartir.conectada !== false} onAbrirPaila={openPaila}
        pie={<>{paila && <span className="muted small">{paila}</span>}{anotar && <Anotar vista={vista} />}</>} />
      <main ref={principal} className="napia-main" data-vista={vista}>
        <VersionNueva />
        <AvisosDeDatos datos={tanda.datos} />
        {/* lo que falta para poder bajar va arriba de la sección, solo si falta algo */}
        <Preparar info={info} onChange={setInfo} />
        {firewall && exe && (firewallMal(firewall) || arreglado) && <Firewall firewall={firewall} onCambio={onFirewall} />}
        {vista === 'buscar' && <Buscar tanda={tanda} onTanda={setTanda} onBajando={() => irA('bajando')} inicial={buscarCon} />}
        {vista === 'bajando' && (
          <Bajando tanda={tanda} onTanda={setTanda} options={options} onDestino={setDestino} onIr={irA}
            ready={ready} info={info} status={status} onStatus={setStatus} onOpenPaila={openPaila} onVerEnPaila={verEnPaila} onRefresh={refresh} puerto={puerto} onProbarPuerto={probarPuerto} onFirewall={onFirewall} destino={destino}
            onReintentar={setReintentar} historial={historial} onHistorial={() => irA('historial')} onCuenta={() => setCuenta(true)} />
        )}
        {vista === 'historial' && <Historial items={historial} onCambio={setHistorial} onVerEnPaila={verEnPaila} onReintentar={setReintentar} tanda={tanda} running={running} onSeguir={seguir} onVerRastro={verRastro} />}
        {vista === 'compartir' && <Compartir bajando={running} onCambio={setCompartir} />}
        {vista === 'ajustes' && (
          <Ajustes info={info} onInfo={setInfo} onCuenta={() => setCuenta(true)} destino={destino} onDestino={setDestino}
            options={options} onOptions={cambiarOpciones} compartir={compartir} onCompartir={setCompartir} onIr={irA} running={running} />
        )}
      </main>
      {cuenta && info && <Cuenta info={info} running={running} onChange={setInfo} onClose={() => setCuenta(false)} />}
      {reintentar && <Reintentar para={reintentar} running={running} onClose={() => setReintentar(null)}
        onListo={(t) => { setTanda(t); setReintentar(null); irA('bajando') }}
        onDisco={(texto) => { setReintentar(null); setBuscarCon({ texto, n: Date.now() }); irA('buscar') }} />}
    </div>
  )
}
