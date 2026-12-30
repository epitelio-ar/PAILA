// Pantalla Bandeja (D250): qué llegó y qué se hace con cada cosa. Arriba, una frase con lo que hay; después, sus partes en orden: nuevos,
// mejores que los tuyos, «¿Es el mismo tema?», lo que ya tenés, lo que no se pudo leer y lo que se compara. La carpeta vigilada, al pie.
// Las partes salen de bandejaDiscos.ts (una sola cuenta con el número de la solapa) y se dibujan en Bandeja*.tsx. Nada se mueve desde
// acá sin su ventana: pasar y apartar (InboxPlan.tsx), cambiar todas (CopiasMejores.tsx) o una (Replace.tsx).
import { elegirBandeja, sinNadaNuevo } from './inbox-elegir'
import logo from './assets/logo.png'
import { Icon } from './icons'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { ApplyResult, Visto } from '@paila/shared/types'
import { JobPanel, useJob } from './jobs'
import { ignorarEnBandeja, limpiarSoltados, refrescarBandeja, useBandeja } from './hooks/useBandeja'
import { avisarError } from './toast'
import { InboxAddModal, InboxPlanModal } from './InboxPlan'
import { Resultado, type ResultadoTanda } from './Confirmar'
import { Aviso, Boton, Cabecera, Info, PantallaVacia, Rico } from '@paila/diseno'
import { T } from './Inbox.textos'
import { NapiaArriba } from './NapiaBanda'
import AvisoAcoustid from './AvisoAcoustid'
import MenuMas from './MenuMas'
import RastroBajadas from './RastroBajadas'
import type { Acciones } from './BandejaFilas'
import { Mejores, Nuevos } from './BandejaNuevos'
import { Mismo, Soltados } from './BandejaMismo'
import { Comparando, Errores, Pie, YaEstan } from './BandejaResto'
import { useMejores, VentanaMejores } from './CopiasMejores'
import { useEscucha } from './escuchaBandeja'
import BandejaDisco from './BandejaDisco'
import { VentanaElegidos } from './BandejaElegidos'
import { dentroDe, faltanComparar, laVigila, nombreDe, repartir } from './bandejaDiscos'

type Abierta = { cual: 'pasar'; paths: string[] } | { cual: 'elegidos'; pasar: string[]; cambiar: string[] } | { cual: 'sacar'; paths: string[] } | { cual: 'cambiar'; ids: number[] }

export interface InboxProps {
  onReplace: (trackId: number, file: string) => void
  /** «Ver en PAILA» desde NAPIA: solo lo que llegó a esa carpeta (con «Ver toda la Bandeja» para volver). */
  soloDe?: string | null; onVerTodo?: () => void
  /** «Ver dónde quedó lo bajado», desde NAPIA: esa lista, abierta al pie. */
  rastro?: { id: string; at: number } | null
  /** Lo que se propuso va a la barra de arriba; aplicar, con el Aplicar de siempre. */
  onStaged: () => void; onApply: (vistos: Visto[]) => Promise<ApplyResult | string>
}

export default function Inbox({ onReplace, soloDe, onVerTodo, rastro, onStaged, onApply }: InboxProps) {
  // lo que hay, con el mismo dueño que el número de la solapa (hooks/useBandeja.ts)
  const { vigia: st, llegaron: todos, soltados } = useBandeja()
  // la carpeta donde guarda NAPIA, si la Bandeja todavía no la mira: se ofrece
  const [napia, setNapia] = useState<string | null>(null)
  useEffect(() => { void window.paila.napiaFolder().then(setNapia) }, [st?.folder])
  const [ventana, setVentana] = useState<Abierta | null>(null)
  const [res, setRes] = useState<ResultadoTanda | null>(null)
  const [ayuda, setAyuda] = useState(false)
  // las casillas de los nuevos que tocaste; las demás vienen tildadas, menos la del que ya tenés con el mismo nombre
  const [tocadas, setTocadas] = useState<Map<string, boolean>>(new Map())
  // el disco abierto, por su carpeta: si se queda sin nada nuevo, vuelve sola a la Bandeja
  const [abierto, setAbierto] = useState<string | null>(null), salioDe = useRef<string | null>(null)
  // al volver, el teclado (y la vista) quedan en el renglón de ese disco
  useEffect(() => {
    if (abierto) { salioDe.current = abierto; return }
    if (salioDe.current) [...document.querySelectorAll<HTMLElement>('.bj-abrir')].find((b) => b.dataset.carpeta === salioDe.current)?.focus()
    salioDe.current = null
  }, [abierto])
  const job = useJob('inbox'), e = useEscucha()

  const load = () => refrescarBandeja().catch(avisarError)
  useEffect(() => { void load() }, [])
  useEffect(() => { if (job && !job.running) void load() }, [job])

  const pick = () => elegirBandeja(load) // si no la toma, dice por qué
  const revisar = () => void window.paila.inboxRescan().then(load, avisarError)
  const auto = (on: boolean) => void window.paila.setInboxAuto(on).then(load, avisarError)
  const conseguir = () => void window.paila.traerNapia(true).then(load, avisarError)
  const onFuera = (paths: string[], sacar: boolean) => setTocadas((s) => { const o = new Map(s); for (const p of paths) o.set(p, !sacar); return o })
  const a: Acciones = {
    comparar: onReplace, pasar: (paths) => setVentana({ cual: 'pasar', paths }), carpeta: (p) => void window.paila.inboxReveal(p).catch(avisarError),
    ignorar: (p) => void ignorarEnBandeja(p).catch(avisarError), revisar: (p) => void window.paila.inboxRecheck(p).then(load, avisarError),
  }

  const shown = soloDe ? todos.filter((r) => dentroDe(r.path, soloDe)) : todos
  // la carpeta pedida desde NAPIA no está dentro de la que mira la Bandeja: lo de ahí no se revisa
  const ajena = !!soloDe && !!st && !laVigila(st.folder, soloDe)
  const p = repartir(shown, st?.folder ?? null, st?.porRevisar ?? []), { cuenta: c } = p
  const nuevos = [...p.discos.flatMap((d) => d.nuevos), ...p.sueltos], fuera = new Set(nuevos.filter((r) => !(tocadas.get(r.path) ?? !r.yaTenes)).map((r) => r.path))
  const aSabiendas = nuevos.filter((r) => r.yaTenes).map((r) => r.path)
  const comparando = faltanComparar(st?.porRevisar ?? [], todos, soloDe), sueltos = soloDe ? [] : soltados
  const { mejores, tildar } = useMejores(p.mejores.map((r) => r.path).join('\n'), onStaged, load)
  const hay = { nuevos: c.nuevos, mejores: c.mejores, mismo: c.mirar, soltados: sueltos.length }
  const frase = T.frase(hay) || (c.noSirven ? T.fraseYaEstan : comparando.length ? T.fraseComparando : '')
  const nada = sinNadaNuevo(st, shown.length + comparando.length) && !sueltos.length && !soloDe
  const disco = p.discos.find((d) => d.carpeta === abierto)
  const cerrar = () => setVentana(null), hecho = (r: ResultadoTanda) => { cerrar(); setRes(r); void load() }

  const tarea = <>
    {job && (job.running || !res) && <JobPanel job={job} unit={T.unidad} onDismiss={() => window.paila.dismissJob('inbox')}>{job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('inbox')}>{T.cancelar}</Boton>}</JobPanel>}
    {res && <Resultado r={res} onCerrar={() => setRes(null)} />}
  </>
  const encima = <>
    {e.audio}
    {ventana?.cual === 'sacar' && <InboxPlanModal solo={ventana.paths} onClose={cerrar} onDone={hecho} />}
    {ventana?.cual === 'pasar' && <InboxAddModal solo={ventana.paths} comoNuevos={nuevos.map((r) => r.path)} aSabiendas={aSabiendas} onClose={cerrar} onDone={hecho} />}
    {ventana?.cual === 'cambiar' && <VentanaMejores solo={ventana.ids} onApply={onApply} onClose={cerrar} onDone={hecho} />}
    {ventana?.cual === 'elegidos' && <VentanaElegidos pasar={ventana.pasar} cambiar={ventana.cambiar} aSabiendas={aSabiendas} onClose={cerrar} onDone={hecho} />}
  </>
  const elDisco = disco && (
    <Fragment key="disco">
      <BandejaDisco key={disco.carpeta} d={disco} e={e} a={a} fuera={fuera} onFuera={onFuera} onVolver={() => setAbierto(null)}
        onIr={(pasar, cambiar) => setVentana(cambiar.length ? { cual: 'elegidos', pasar, cambiar } : { cual: 'pasar', paths: pasar })} />
      {tarea}
    </Fragment>
  )
  const todo = !disco && (
    <Fragment key="todo">
      <Cabecera nivel={2} titulo={T.titulo} sub={frase} acciones={<>
        {!nada && <Boton variant="ghost" title={T.conseguirTip} onClick={conseguir}>{T.conseguir}</Boton>}
        <span className="bj-menu"><MenuMas tip={T.mas}>{(cerrarMenu) => <>
          {st?.folder && <label className="bj-auto small"><input type="checkbox" checked={!!st.auto} onChange={(x) => auto(x.target.checked)} />{T.autoLabel}<Info tip={T.autoTip(T.huella)} /></label>}
          {st?.auto && st.autoHechos > 0 && <p className="bj-porque muted small">{T.autoHechos(st.autoHechos)}</p>}
          {soltados.length > 0 && <button type="button" onClick={() => { cerrarMenu(); limpiarSoltados() }}>{T.limpiarArrastrado}</button>}
          <button type="button" onClick={() => { cerrarMenu(); setAyuda(!ayuda) }}>{T.comoFunciona}</button>
        </>}</MenuMas></span>
      </>} />
      {ayuda && <div className="cabecera-ayuda muted"><Rico texto={T.ayuda} /></div>}
      <NapiaArriba />
      <AvisoAcoustid antes que="bandeja" />
      {napia && (
        <Aviso className="bj-aviso">
          <Rico texto={T.avisoNapia(!!st?.folder)} partes={{ carpeta: <b>{napia}</b> }} />{' '}
          <Boton size="sm" onClick={() => void window.paila.useNapiaFolder().then((si) => { if (si) void load() }, avisarError)}>{T.vigilarNapia}</Boton>
        </Aviso>
      )}
      {soloDe && (
        <Aviso className="bj-aviso">
          <Rico texto={T.soloDe} partes={{ carpeta: <b title={soloDe}>«{nombreDe(soloDe)}»</b> }} />{' '}
          {ajena ? T.fuera : !shown.length && !comparando.length ? T.nadaPorRevisar : ''}{' '}
          <Boton size="sm" variant="ghost" onClick={onVerTodo}>{T.verTodaBandeja}</Boton>
        </Aviso>
      )}
      {st?.error && <p className="warn-inline"><Icon name="alert" size={13} className="ic-inline" /> {st.error}{st.dejado && <> <Boton variant="ghost" size="sm" onClick={revisar}>{T.probarDeNuevo}</Boton></>}</p>}
      {tarea}

      {st && !st.folder && !sueltos.length && <PantallaVacia imagen={logo} titulo={T.sinCarpetaTitulo} accion={<Boton onClick={pick}>{T.elegirCarpeta}</Boton>}>{T.sinCarpetaTexto}</PantallaVacia>}
      {nada && <PantallaVacia imagen={logo} titulo={T.vacioTitulo} accion={<Boton title={T.conseguirTip} onClick={conseguir}>{T.conseguir}</Boton>}>{napia ? T.vacioOtra : T.vacio}</PantallaVacia>}

      <Nuevos p={p} e={e} a={a} fuera={fuera} onFuera={onFuera} onAbrir={(d) => setAbierto(d.carpeta)} />
      <Mejores rs={p.mejores} m={mejores} e={e} a={a} onTildar={tildar} onCambiar={(ids) => setVentana({ cual: 'cambiar', ids })} />
      <Mismo rs={p.mismo} e={e} a={a} />
      <Soltados xs={sueltos} e={e} a={a} />
      <YaEstan rs={p.yaEstan} e={e} a={a} onSacar={() => setVentana({ cual: 'sacar', paths: p.yaEstan.map((r) => r.path) })} />
      <Errores rs={p.errores} a={a} />
      <Comparando paths={comparando} hayArriba={shown.length > 0} />

      {st && <Pie st={st} onCambiar={pick} onRevisar={revisar} />}
      <RastroBajadas pedido={rastro} />
    </Fragment>
  )
  // las ventanas van en el mismo lugar con el disco abierto o cerrado: si mientras se aplica el disco se queda sin nada nuevo, la que está
  // abierta sigue siendo la misma hasta terminar
  return <div className="page bandeja">{elDisco || todo}<Fragment key="encima">{encima}</Fragment></div>
}
