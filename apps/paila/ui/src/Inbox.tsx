// Pantalla Bandeja: lo que llega a la carpeta vigilada (o arrastrás a la ventana), emparejado con tus temas y verificado.
// La vigilancia corre en el proceso principal; acá se ve el resultado y se compara a oído. Las copias mejores se proponen solo en Sonido
// de un vistazo y en lo que vas a aplicar (el autor, 13/11): acá hay un botón que lleva ahí, y "Apartar" para lo que no sirve.
import { elegirBandeja, sinNadaNuevo } from './inbox-elegir'
import logo from './assets/logo.png'
import { Icon } from './icons'
import { useEffect, useState } from 'react'
import type { InboxDecision, InboxItem, InboxResult } from '@paila/shared/types'
import { bytes, n } from './format'
import { JobPanel, useJob } from './jobs'
import { ignorarEnBandeja, limpiarSoltados, refrescarBandeja, useBandeja } from './hooks/useBandeja'
import { toast } from './toast'
import { InboxAddModal, InboxPlanModal } from './InboxPlan'
import { Resultado, type ResultadoTanda } from './Confirmar'
import { alDobleClic, Aviso, Boton, Info, Nota, Pildora, Cabecera, PantallaVacia, Rico } from '@paila/diseno'
import { fechaHora } from '@paila/shared/idioma'
import { T } from './Inbox.textos'
import { NapiaArriba } from './NapiaBanda'
import AvisoAcoustid from './AvisoAcoustid'
import { TemaFicha } from './ficha'
import { agruparNuevos, faltanComparar, nombreDe, type DiscoNuevo } from './bandejaDiscos'
import { cuentaLlegadas, esNuevo } from '@paila/shared/llegadas'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const fmt = (x: { ext: string; kbps: number | null }) => `${x.ext.toUpperCase()}${x.kbps ? ` ${x.kbps} kbps` : ''}`
const base = (rel: string) => rel.split('/').pop() ?? rel
const Grade = ({ g }: { g: string | null }) => <Nota grade={g} />

const SECTIONS: { key: InboxDecision[]; title: string; help: string }[] = [
  { key: ['reemplazar'], title: T.secReemplazar, help: T.secReemplazarH(T.huella) },
  { key: ['falta'], title: T.secFalta, help: T.secFaltaH },
  { key: ['mirar'], title: T.secMirar, help: T.secMirarH },
  { key: ['no-sirve'], title: T.secNoSirve, help: T.secNoSirveH },
  { key: ['sin-pareja', 'error'], title: T.secSinPareja, help: T.secSinParejaH },
]

const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
/** ¿El archivo está en esa carpeta (o en una de adentro)? */
const dentroDe = (file: string, folder: string) => norm(file).startsWith(norm(folder) + '/')
const ultimo = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? p

/**
 * Bandeja: la carpeta vigilada y lo arrastrado a la ventana. PAILA no descarga música. `onSonido`: ir a Sonido de un vistazo.
 * `soloDe`: "Ver en PAILA" desde NAPIA: se muestra solo lo que llegó a esa carpeta (con "Ver todo" para volver). */
export default function Inbox({ onReplace, soloDe, onVerTodo, onSonido }: { onReplace: (trackId: number, file: string) => void; soloDe?: string | null; onVerTodo?: () => void; onSonido?: () => void }) {
  // lo que hay, con el mismo dueño que el número de la solapa (hooks/useBandeja.ts)
  const { vigia: st, llegaron: todos, soltados } = useBandeja()
  // la carpeta donde guarda NAPIA, si la Bandeja todavía no la vigila: se ofrece
  const [napia, setNapia] = useState<string | null>(null)
  useEffect(() => { void window.paila.napiaFolder().then(setNapia) }, [st?.folder])
  const [planning, setPlanning] = useState(false)
  // «Pasar a tu Música»: todo lo nuevo (true) o solo esos archivos (un disco)
  const [adding, setAdding] = useState<boolean | string[]>(false)
  const [res, setRes] = useState<ResultadoTanda | null>(null)
  const job = useJob('inbox')

  const load = () => refrescarBandeja().catch((e) => toast(clean(e), 'error'))
  useEffect(() => { void load() }, [])
  useEffect(() => { if (job && !job.running) void load() }, [job])

  const pick = () => elegirBandeja(load) // si no la toma, dice por qué
  const ignore = (p: string) => ignorarEnBandeja(p).catch((e) => toast(clean(e), 'error'))
  const setAuto = async (on: boolean) => { await window.paila.setInboxAuto(on); void load() }
  const revisar = async () => { await window.paila.inboxRescan(); void load() }

  // "Ver en Sonido", "Apartar" y "Pasar a tu Música" son de toda la Bandeja: sus números no dependen de lo que se muestra
  const shown = soloDe ? todos.filter((r) => dentroDe(r.path, soloDe)) : todos
  // la carpeta pedida desde NAPIA no está dentro de la que vigila la Bandeja: lo de ahí no se revisa
  const fuera = !!soloDe && !!st && (!st.folder || !(norm(soloDe) === norm(st.folder) || dentroDe(soloDe, st.folder)))
  const { mejores: ready, archivosMejores, noSirven: rejects } = cuentaLlegadas(todos)
  // lo que abre «Pasar a tu Música»: lo nuevo y lo que viene con su disco (decía 2 y la ventana traía 3)
  const nuevosDe = agruparNuevos(todos, st?.folder ?? null)
  const fresh = nuevosDe.discos.reduce((a, d) => a + d.temas.length, 0) + nuevosDe.sueltos.filter(esNuevo).length
  // el caso común: un disco nuevo, junto y con un solo botón; lo que todavía se compara, aparte (lo de arriba ya se puede usar)
  const { discos, sueltos } = agruparNuevos(shown, st?.folder ?? null, st?.porRevisar ?? [])
  const comparando = faltanComparar(st?.porRevisar ?? [], todos, soloDe)

  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<Rico texto={T.ayuda} />} />
      <NapiaArriba />
      <AvisoAcoustid antes que="bandeja" />
      <div className="row">
        <Boton variant="ghost" onClick={pick}>{st?.folder ? T.cambiarCarpeta : T.elegirCarpeta}</Boton>
        <span className="muted small" title={st?.folder ?? ''}>{st?.folder ?? T.sinCarpeta}</span>
        {st?.folder && <Boton variant="ghost" size="sm" onClick={revisar}>{T.revisarAhora}</Boton>}
        {soltados.length > 0 && <button className="link" onClick={limpiarSoltados}>{T.limpiarArrastrado}</button>}
      </div>
      {napia && (
        <Aviso style={{ marginTop: 'var(--sp-2)' }}>
          <Rico texto={T.avisoNapia(!!st?.folder)} partes={{ carpeta: <b>{napia}</b> }} />
          <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
            <Boton size="sm" onClick={async () => { if (await window.paila.useNapiaFolder()) void load() }}>{T.vigilarNapia}</Boton>
          </div>
        </Aviso>
      )}
      {soloDe && (
        <Aviso style={{ marginTop: 'var(--sp-2)' }}>
          <Rico texto={T.soloDe} partes={{ carpeta: <b title={soloDe}>«{ultimo(soloDe)}»</b> }} />{' '}
          {fuera ? T.fuera : !shown.length ? T.nadaPorRevisar : ''}
          <div className="row" style={{ marginTop: 'var(--sp-2)' }}><Boton size="sm" variant="ghost" onClick={onVerTodo}>{T.verTodaBandeja}</Boton></div>
        </Aviso>
      )}
      {st?.folder && (
        <p className="small muted">
          {st.watching ? <><Icon name="dot" size={12} className="ic-inline" />{T.vigilando}</> : <><Icon name="ring" size={12} className="ic-inline" />{T.sinVigilar}</>}
          {st.current ? T.revisando(st.current) : ''}{st.queue > (st.current ? 1 : 0) ? T.enEspera(n(st.queue - (st.current ? 1 : 0))) : ''}
          {st.lastFullScan ? T.ultimaRevision(fechaHora(st.lastFullScan, { hour: '2-digit', minute: '2-digit' })) : ''}
          <Info tip={T.vigilaTip} />
        </p>
      )}
      {!st?.folder && !soltados.length && <PantallaVacia imagen={logo} titulo={T.vacioTitulo} accion={<Boton onClick={pick}>{T.elegirCarpeta}</Boton>}>{T.vacio}</PantallaVacia>}
      {st?.error && <p className="warn-inline"><Icon name="alert" size={13} className="ic-inline" /> {st.error}{st.dejado && <> <Boton variant="ghost" size="sm" onClick={revisar}>{T.probarDeNuevo}</Boton></>}</p>}

      {st?.folder && (
        <div className="row">
          {ready > 0 && onSonido && <Boton onClick={onSonido} title={T.verEnSonidoTip}>{T.verEnSonido(ready)}{archivosMejores > ready && T.deArchivos(archivosMejores)}</Boton>}
          {rejects > 0 && <Boton variant="ghost" onClick={() => setPlanning(true)} title={T.apartarTip}>{T.apartar(rejects)}</Boton>}
          {fresh > 0 && <Boton variant="ghost" onClick={() => setAdding(true)} title={T.pasarTip}>{T.pasar} ({n(fresh)})</Boton>}
          <label className="small">
            <input type="checkbox" checked={!!st.auto} onChange={(e) => setAuto(e.target.checked)} />{T.autoLabel}
            <Info tip={T.autoTip(T.huella)} />
          </label>
          {st.auto && st.autoHechos > 0 && <span className="small muted">{T.autoHechos(st.autoHechos)}</span>}
        </div>
      )}
      {job && <JobPanel job={job} unit={T.unidad} onDismiss={() => window.paila.dismissJob('inbox')}>{job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('inbox')}>{T.cancelar}</Boton>}</JobPanel>}
      {res && <Resultado r={res} onCerrar={() => setRes(null)} />}

      {sinNadaNuevo(st, shown.length + comparando.length) && <p className="muted">{T.sinArchivos}</p>}
      {discos.length > 0 && (
        <div>
          <h4>{T.secNuevos} ({n(discos.length)})<Info tip={T.secNuevosH} /></h4>
          {discos.map((d) => <DiscoFila key={d.carpeta} d={d} onPasar={() => setAdding(d.temas.map((t) => t.path))} onReplace={onReplace} />)}
        </div>
      )}
      {SECTIONS.map((s) => {
        const items = sueltos.filter((r) => s.key.includes(r.decision))
        if (!items.length) return null
        return (
          <div key={s.title}>
            <h4>{s.title} ({n(items.length)})<Info tip={s.help} /></h4>
            <div className="bj-tabla" role="table"><Cabeza />{items.map((r) => <ResultRow key={r.path} r={r} onReplace={onReplace} onIgnore={() => ignore(r.path)} onRecheck={async () => { await window.paila.inboxRecheck(r.path); load() }} onPasar={() => setAdding([r.path])} />)}</div>
          </div>
        )
      })}

      {comparando.length > 0 && (
        <div>
          <h4>{T.secComparando(comparando.length)}<Info tip={T.secComparandoH} /></h4>
          <p className="small muted">{T.comparandoNota}</p>
          <ul className="small muted bj-comparando">
            {comparando.slice(0, 8).map((p) => <li key={p} className="ellipsis" title={p}>{nombreDe(p)}</li>)}
            {comparando.length > 8 && <li>{T.yMas(comparando.length - 8)}</li>}
          </ul>
        </div>
      )}

      <div className="drop-zone">{T.soltar}</div>
      {soltados.length > 0 && <h4>{T.arrastraste(n(soltados.length))}</h4>}
      {soltados.length > 0 && <div className="bj-tabla" role="table"><Cabeza />{soltados.map((it) => <DroppedRow key={it.path} it={it} onReplace={onReplace} onIgnore={() => ignore(it.path)} />)}</div>}

      {planning && <InboxPlanModal onClose={() => setPlanning(false)} onDone={(r) => { setPlanning(false); setRes(r); load() }} />}
      {adding && <InboxAddModal solo={Array.isArray(adding) ? adding : undefined} onClose={() => setAdding(false)} onDone={(r) => { setAdding(false); setRes(r); load() }} />}
    </div>
  )
}

const KIND_LABEL: Record<string, string> = { mismo: T.kMismo, version: T.kVersion, dudoso: T.kDudoso, probable: T.kProbable }
const KIND_HELP: Record<string, string> = { mismo: T.kMismoH(T.huella), version: T.kVersionH, dudoso: T.kDudosoH, probable: T.kProbableH }

/** Encabezado de la tabla de la Bandeja (una fila por archivo: qué llegó · qué tenés · acciones). */
function Cabeza() {
  return <div className="bj-fila bj-cab" role="row"><span>{T.colLlego}</span><span>{T.colBiblioteca}</span><span /></div>
}

function ResultRow({ r, onReplace, onIgnore, onRecheck, onPasar }: { r: InboxResult; onReplace: (id: number, file: string) => void; onIgnore: () => void; onRecheck: () => void; onPasar: () => void }) {
  const m = r.match
  // doble clic en la fila: abre la comparación, como el botón (el autor, 04/12: "los doble clic no anda"); sin manito, que promete un clic (tropiezos del 17/12)
  const comparar = m && r.decision !== 'no-sirve' ? () => onReplace(m.fileId, r.path) : undefined
  return (
    <div className="bj-fila" role="row" {...alDobleClic(comparar)} title={comparar ? T.dobleClicTip : undefined}>
      <span className="bj-col" title={r.path}>
        <b className="ellipsis">{r.name}</b>
        <span className="ellipsis muted small">{fmt(r)} · {bytes(r.size)}{r.artist ? ` · ${r.artist}` : ''}{r.title ? ` — ${r.title}` : ''}</span>
      </span>
      <span className="bj-col">
        {m && (
          <span className="ellipsis small" title={m.rel}>
            <Pildora>{KIND_LABEL[m.kind]}</Pildora><span className="info" title={KIND_HELP[m.kind]}>ⓘ</span>{' '}
            «<TemaFicha id={m.fileId} title={m.rel}>{base(m.rel)}</TemaFicha>» <span className="muted">({fmt(m)})</span> <Grade g={m.grade} />
            {r.check && <> → <Grade g={r.check.newGrade} /> <span className="muted">({r.check.newLabel})</span></>}
            {r.check?.warnings.map((w, i) => <span key={w} className="pill pill-amber" title={w}>{r.check!.warningKinds?.[i] === 'duracion' ? T.duraPoco : T.otroMaster}</span>)}
          </span>
        )}
        {/* el motivo lleva al tema emparejado, como su nombre (el autor, 14/12: «Es el mismo audio que…» se tocaba y no pasaba nada) */}
        {m ? <TemaFicha id={m.fileId} className="muted small bj-porque" title={m.rel}>{r.why}</TemaFicha>
          : <span className="muted small bj-porque">{r.decision === 'sin-pareja' ? T.nuevoPorque : r.why}</span>}
      </span>
      <span className="bj-acciones">
        {m && r.decision !== 'no-sirve' && <Boton size="sm" onClick={() => onReplace(m.fileId, r.path)} title={T.compararTip}>{T.comparar}</Boton>}
        {r.decision === 'error' && <Boton variant="ghost" size="sm" onClick={onRecheck}>{T.probarDeNuevo}</Boton>}
        {/* lo que no es nuevo también se puede sumar a mano (el autor, 18/12: «los que son para mirar a mano o no sirven medio que no se pueden sumar») */}
        {!esNuevo(r) && <Boton variant="ghost" size="sm" onClick={onPasar} title={T.pasarUnoTip}>{T.pasarUno}</Boton>}
        <Boton variant="ghost" size="sm" onClick={() => window.paila.inboxReveal(r.path)} title={T.mostrarTip}>{T.mostrar}</Boton>
        {r.decision !== 'reemplazar' && <Boton variant="ghost" size="sm" onClick={onIgnore} title={T.ignorarTip}>{T.ignorar}</Boton>}
      </span>
    </div>
  )
}

/** Un disco nuevo (lo que llegó junto en una carpeta y no tenías): uno solo, con un botón para pasarlo entero. */
function DiscoFila({ d, onPasar, onReplace }: { d: DiscoNuevo; onPasar: () => void; onReplace: (id: number, file: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const otros = d.temas.filter((t) => !esNuevo(t)).length
  return (
    <div className="bj-tabla bj-disco">
      <div className="bj-fila" role="row">
        <span className="bj-col" title={d.carpeta}>
          <b className="ellipsis">{T.discoNuevo(d.nombre)}</b>
          <span className="muted small">{T.discoTemas(d.temas.length)}{d.porRevisar > 0 ? ` · ${T.discoComparando(d.porRevisar)}` : ''}</span>
        </span>
        <span className="bj-col small muted">{otros ? T.discoMezcla(otros) : T.discoPorque}</span>
        <span className="bj-acciones">
          <Boton size="sm" onClick={onPasar} title={T.pasarDiscoTip}>{T.pasarDisco}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => window.paila.inboxReveal(d.temas[0].path)} title={T.mostrarTip}>{T.mostrar}</Boton>
          <Boton variant="ghost" size="sm" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>{abierto ? T.ocultarTemas : T.verTemas}</Boton>
        </span>
      </div>
      {abierto && d.temas.map((t) => (
        <div key={t.path} className="bj-fila bj-disco-tema" role="row">
          <span className="bj-col" title={t.path}><span className="ellipsis small">{t.name}</span></span>
          <span className="bj-col muted small ellipsis" title={esNuevo(t) ? undefined : t.why}>{fmt(t)} · {bytes(t.size)}{t.decision === 'falta' ? ` · ${T.teFaltaba}` : esNuevo(t) ? '' : ` · ${t.why}`}</span>
          <span className="bj-acciones">{!esNuevo(t) && t.match && <Boton size="sm" variant="ghost" onClick={() => onReplace(t.match!.fileId, t.path)} title={T.compararTip}>{T.comparar}</Boton>}</span>
        </div>
      ))}
    </div>
  )
}

/** Lo arrastrado a la ventana: el vistazo rápido de siempre (sin verificar la calidad). */
function DroppedRow({ it, onReplace, onIgnore }: { it: InboxItem; onReplace: (id: number, file: string) => void; onIgnore: () => void }) {
  const comparar = it.match ? () => onReplace(it.match!.fileId, it.path) : undefined
  return (
    <div className="bj-fila" role="row" {...alDobleClic(comparar)} title={comparar ? T.dobleClicTip : undefined}>
      <span className="bj-col" title={it.path}>
        <b className="ellipsis">{it.name}</b>
        <span className="ellipsis muted small">{fmt(it)} · {bytes(it.size)}{it.artist ? ` · ${it.artist}` : ''}{it.title ? ` — ${it.title}` : ''}</span>
      </span>
      {it.match ? (
        <span className="bj-col">
          <span className="ellipsis small" title={it.match.rel}>
            {T.parece}«{base(it.match.rel)}» <span className="muted">({fmt(it.match)})</span> <Grade g={it.match.grade} />
            {it.looksBetter === true && <b className="pill pill-green">{T.parecerMejora}</b>}
            {it.looksBetter === false && <Pildora tone="atencion">{T.noMejor}</Pildora>}
          </span>
          <span className="ellipsis muted small">{T.emparejado}{it.match.by === 'tags' ? T.porTags : it.match.by === 'sonido' ? T.porSonido : T.porNombre}{it.match.by === 'sonido' && <Info tip={T.huella} />}</span>
        </span>
      ) : <span className="bj-col muted small">{it.note ?? T.sinParecido}</span>}
      <span className="bj-acciones">
        {it.match && <Boton size="sm" onClick={() => onReplace(it.match!.fileId, it.path)}>{T.compararReemplazar}</Boton>}
        <Boton variant="ghost" size="sm" onClick={onIgnore} title={T.ignorarTip}>{T.ignorar}</Boton>
      </span>
    </div>
  )
}
