// Procesos largos en la interfaz: lista al día de lo que está corriendo, panel de avance y el indicador de la barra.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { JobFuente, JobState } from '@paila/shared/types'
import { EtaFuentes, EtaMeter } from '@paila/shared/eta'
import { LARGO_MIN } from '@paila/shared/ritmo-fuentes'
import { Barra, Boton, Info, Pildora, Rico } from '@paila/diseno'
import { n } from './format'
import { avisarError } from './toast'
import { fechaHora, textos, tr } from '@paila/shared/idioma'

const T = textos({
  menosDe1: { es: 'menos de 1 min', en: 'less than 1 min' },
  unos: { es: (m: number) => (m <= 1 ? 'cerca de 1 min' : `unos ${m} min`), en: (m: number) => (m <= 1 ? 'about 1 min' : `about ${m} min`) },
  cancelando: { es: 'Cancelando…', en: 'Canceling…' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  enMarcha: { es: 'En marcha', en: 'Running' },
  enFila: { es: 'En fila', en: 'Queued' },
  esperando: {
    es: (job: string, service: string) => `Empieza solo cuando termine «${job}»: las dos usan ${service}, que pide ir despacio. Podés cambiar de pantalla.`,
    en: (job: string, service: string) => `It starts on its own when «${job}» finishes: both use ${service}, which asks to go slowly. You can switch screens.`,
  },
  fallo: { es: 'Falló', en: 'Failed' },
  termino: { es: 'Terminó', en: 'Finished' },
  avance: { es: (a: string, b: string, pct: number, unit: string) => `**${a}** de ${b} ${unit} (${pct}%)`, en: (a: string, b: string, pct: number, unit: string) => `**${a}** of ${b} ${unit} (${pct}%)` },
  trabajando: { es: 'Trabajando…', en: 'Working…' },
  porMin: { es: (r: string, unit: string) => `${r} ${unit}/min`, en: (r: string, unit: string) => `${r} ${unit}/min` },
  falta: { es: (t: string) => `falta ${t}`, en: (t: string) => `${t} left` },
  encontrados: { es: (a: string) => `${a} ${a === '1' ? 'encontrado' : 'encontrados'}`, en: (a: string) => `${a} found` },
  conProblemas: { es: (a: string) => `${a} con problemas`, en: (a: string) => `${a} with problems` },
  ahora: { es: 'Ahora: ', en: 'Now: ' },
  verProblemas: { es: (a: string) => (a === '1' ? 'Ver el que tuvo problemas y por qué' : `Ver los ${a} con problemas y por qué`), en: (a: string) => (a === '1' ? 'See the one with problems and why' : `See the ${a} with problems and why`) },
  ymas: { es: (a: string) => `… y ${a} más.`, en: (a: string) => `… and ${a} more.` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  verResultado: { es: 'Tocá para ir a lo que encontró', en: 'Click to go to what it found' },
  fuenteLista: { es: 'listo', en: 'done' },
  fuenteCortada: { es: 'se cortó', en: 'stopped' },
  fuenteFaltan: { es: (a: string) => `faltan ${a}`, en: (a: string) => `${a} left` },
  vaA: { es: (nombre: string, r: string) => `${nombre} va a unos ${r} por minuto`, en: (nombre: string, r: string) => `${nombre} goes at about ${r} per minute` },
  depende: { es: (t: string, ritmo: string) => `falta ${t}: ${ritmo}`, en: (t: string, ritmo: string) => `${t} left: ${ritmo}` },
  verDetalle: { es: 'Ver qué está haciendo', en: 'See what it is doing' },
  ocultarDetalle: { es: 'Ocultar el detalle', en: 'Hide the details' },
  detalleTip: { es: 'Tocá el panel para ver o esconder qué está haciendo y cuánto falta.', en: 'Click the panel to show or hide what it is doing and how much is left.' },
  faltanDe: { es: (a: string, b: string, unit: string) => `faltan **${a}** de ${b} ${unit}`, en: (a: string, b: string, unit: string) => `**${a}** of ${b} ${unit} left` },
  empezo: { es: (h: string) => `Empezó a las ${h}`, en: (h: string) => `Started at ${h}` },
  terminaCerca: { es: (h: string) => `termina cerca de las ${h}`, en: (h: string) => `should finish around ${h}` },
  quedaUna: {
    es: (nombre: string) => `Las demás fuentes ya terminaron: queda ${nombre}, que va a su ritmo.`,
    en: (nombre: string) => `The other sources are done: ${nombre} is still going, at its own pace.`,
  },
})

const JobsCtx = createContext<JobState[]>([])

/** Mantiene al día la lista de procesos largos (viven en el proceso principal: sobreviven a cambiar de pantalla). */
export function JobsProvider({ children }: { children: React.ReactNode }) {
  const [jobs, setJobs] = useState<JobState[]>([])
  useEffect(() => {
    window.paila.jobs().then(setJobs)
    return window.paila.onJobs(setJobs)
  }, [])
  return <JobsCtx.Provider value={jobs}>{children}</JobsCtx.Provider>
}

const useJobs = () => useContext(JobsCtx)
export const useJob = (kind: string): JobState | null => useContext(JobsCtx).find((j) => j.kind === kind) ?? null

const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Tiempo restante legible a partir del ritmo: "unos 3 min", "1 h 20 min". */
const cuanto = (min: number) => (min < 1 ? T.menosDe1 : min < 60 ? T.unos(Math.round(min)) : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`)

/**
 * Panel de un proceso en curso: barra, cuántos van, ritmo, tiempo restante, qué está haciendo ahora y cómo terminó.
 * Sirve para todos los procesos largos: se ve igual en cualquier pantalla.
 */
/**
 * El «Cancelar» de un trabajo en curso; va adentro de su JobPanel. Leer los ZIP, sacar de un ZIP, escuchar un set, revisar la
 * música para el servidor y bajar el modelo de separar mostraban el avance sin forma de cortarlo (auditoría del 09/12).
 */
export function CancelarTrabajo({ job, tipo }: { job: JobState; tipo: string }) {
  if (!job.running) return null
  return <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => void window.paila.cancelJob(tipo)}>{job.cancelling ? T.cancelando : T.cancelar}</Boton>
}

/**
 * `onResumen`: lo que pasa al tocar el resumen de un trabajo que terminó bien («Tapas nuevas para 21 discos (de 246)»): ir a lo que
 * encontró. Sin él, el resumen es solo un texto (el autor lo tocaba y no pasaba nada: tropiezo del 14/12).
 */
export function JobPanel({ job, unit = tr({ es: 'archivos', en: 'files' }), onDismiss, onResumen, abierto = false, children }: { job: JobState; unit?: string; onDismiss?: () => void; onResumen?: () => void; /** el detalle abierto de entrada (tests) */ abierto?: boolean; children?: React.ReactNode }) {
  const [now, setNow] = useState(Date.now())
  // los problemas se abren solos si son pocos; tocar el «N con problemas» los abre o los cierra
  const [verProb, setVerProb] = useState<boolean | null>(null)
  // tocar el panel mientras corre abre el detalle (cada fuente, cuánto le falta y a qué ritmo, a qué hora termina); el autor tocaba
  // la franja de los nombres oficiales y no pasaba nada (tropiezos del 14/12)
  const [detalle, setDetalle] = useState(abierto)
  useEffect(() => { if (!job.running) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [job.running])
  const end = job.finishedAt ?? now
  const elapsed = end - job.startedAt
  const known = job.total > 0
  const pct = known ? Math.min(100, Math.round(((job.done + (job.parcial ?? 0)) * 100) / job.total)) : 0
  // ritmo de lo último (promedio que se corre, @paila/shared/eta), no el promedio desde el arranque: en Completar desde
  // internet lo ya buscado sale volando y lo nuevo va a un pedido por segundo, y el promedio prometía 10 min de algo que
  // tardó 37 (prueba del autor del 28/10)
  // en fila no se mide, y al salir de la fila se mide de cero (la espera no es ritmo)
  // con varias fuentes a la vez (job.fuentes), cada una se mide aparte y lo que falta es lo que le falta a la más lenta:
  // sumadas, el ritmo pasaba de 280 a 8 por minuto cuando terminaban las rápidas y parecía que se había trabado (el autor, 11/12)
  const meter = useRef(new EtaMeter()), porFuente = useRef(new EtaFuentes()), desde = useRef(job.startedAt), enFila = useRef(!!job.waiting)
  useEffect(() => {
    if (desde.current !== job.startedAt) { desde.current = job.startedAt; meter.current.reset(); porFuente.current.reset() }
    if (enFila.current && !job.waiting) { meter.current.reset(); porFuente.current.reset() }
    enFila.current = !!job.waiting
    if (job.running && !job.waiting) { meter.current.add(now, job.done, job.errors); porFuente.current.add(now, job.fuentes ?? []) }
  }, [now, job.startedAt, job.running, job.waiting, job.done, job.errors, job.fuentes])
  const est = known && job.running && !job.waiting ? meter.current.estimate(job.total - job.done) : null
  const fuentes = job.running && !job.waiting && (job.fuentes?.length ?? 0) > 1 ? job.fuentes! : null
  const perMin = fuentes ? null : est?.perMinute ?? null
  const left = fuentes ? porFuente.current.falta(fuentes) : est?.minutes ?? null
  // cuando falta mucho, de qué depende: la fuente más lenta y su ritmo (la regla del servicio o lo medido)
  const lenta = fuentes && left != null && left >= LARGO_MIN ? porFuente.current.lenta(fuentes) : null
  const ritmoDe = (f: JobFuente) => { const r = porFuente.current.de(f)?.perMinute; return f.ritmo ?? (r ? T.vaA(f.nombre, n(Math.round(r))) : null) }
  const depende = lenta ? ritmoDe(lenta) : null
  const hora = (t: number) => fechaHora(t, { hour: '2-digit', minute: '2-digit' })
  const tocar = (e: React.MouseEvent) => { if (job.running && !(e.target as HTMLElement).closest('button, a, summary, details, input')) setDetalle((d) => !d) }

  // terminado bien y sin problemas: una sola línea con lo que pasó (nota del autor, 24/10: "muy lleno de botones e
  // info"); la barra llena, los números y el ritmo ya no dicen nada nuevo y la pantalla de abajo muestra el resultado
  if (!job.running && !job.failed && !job.problems.length) return (
    <div className="job finished compacto">
      <Pildora tone="ok">{T.termino}</Pildora>
      {onResumen && job.summary
        ? <button className="link resumen-tocable" title={T.verResultado} onClick={onResumen}>{job.summary}</button>
        : <span className="ellipsis">{job.summary ?? (known ? T.avance(n(job.done), n(job.total), pct, unit).replace(/\*\*/g, '') : '')}</span>}
      <span className="muted small push-right">{mmss(elapsed)}</span>
      {children}
      {onDismiss && <button className="link" onClick={onDismiss}>{T.cerrar}</button>}
    </div>
  )

  return (
    // en marcha, tocar la tarjeta abre el detalle (atajo con el mouse; con teclado, «Ver qué está haciendo»): data-tocable le dice al
    // registro de uso que sí hace algo (los tropiezos del 17/12 contaban sus textos como «parece cliqueable y no hace nada»)
    <div className={`job ${job.running ? 'running' : job.failed ? 'failed' : 'finished'}${job.running ? ' abre-detalle' : ''}`} onClick={tocar} title={job.running ? T.detalleTip : undefined} data-tocable={job.running ? '' : undefined}>
      <div className="job-head">
        <b>{job.label}</b>
        <Pildora tone={job.running ? (job.cancelling ? 'atencion' : 'info') : job.failed ? 'atencion' : 'ok'}>
          {job.running ? (job.cancelling ? T.cancelando : job.waiting ? T.enFila : T.enMarcha) : job.failed ? T.fallo : T.termino}
        </Pildora>
        <span className="push-right muted small">{mmss(elapsed)}</span>
      </div>
      {/* sin total conocido: animación mientras corre; en fila: vacía y quieta; terminado: barra llena (sin animación) */}
      <Barra big value={job.waiting ? 0 : known || !job.running ? (known && job.running ? pct : 100) : null} />
      <div className="job-stats">
        {known ? <span><Rico texto={T.avance(n(job.done), n(job.total), pct, unit)} /></span> : <span>{job.running && !job.waiting ? T.trabajando : ''}{job.done ? ` ${n(job.done)} ${unit}` : ''}</span>}
        {job.running && perMin != null && <span className="muted">{T.porMin(perMin >= 10 ? n(Math.round(perMin)) : n(Math.round(perMin * 10) / 10), unit)}</span>}
        {job.running && left != null && <span className="muted">{depende ? T.depende(cuanto(left), depende) : T.falta(cuanto(left))}</span>}
        {job.found > 0 && <span className="job-ok">{T.encontrados(n(job.found))}</span>}
        {job.errors > 0 && <button className="link job-bad" onClick={() => setVerProb(!(verProb ?? (!job.running && job.problems.length <= 3)))}>{T.conProblemas(n(job.errors))}</button>}
        {job.running && <button className="link push-right" aria-expanded={detalle} onClick={() => setDetalle(!detalle)}>{detalle ? T.ocultarDetalle : T.verDetalle}</button>}
      </div>
      {job.running && detalle && (
        <div className="job-detalle">
          {fuentes && <Fuentes fuentes={fuentes} eta={porFuente.current} ritmoDe={ritmoDe} />}
          {(job.paso || (known && !fuentes && !job.waiting)) && <div className="small"><Rico texto={[job.paso, known ? T.faltanDe(n(Math.max(0, job.total - job.done)), n(job.total), unit) : ''].filter(Boolean).join(' · ')} /></div>}
          <div className="muted small">{T.empezo(hora(job.startedAt))}{left != null && !job.waiting ? ` · ${T.terminaCerca(hora(now + left * 60_000))}` : ''}</div>
        </div>
      )}
      {job.running && job.waiting && <div className="job-now muted">{T.esperando(job.waiting.job, job.waiting.service)}</div>}
      {/* el tema de ahora, con su propia clave: si tarda más que el resto, después de un segundo empieza a brillar suave y
          vuelve (el autor, 05/12); si pasa enseguida, ni se ve (styles/base.css, .job-tema) */}
      {job.running && job.current && <div className="job-now ellipsis" title={job.current}><span className="muted">{T.ahora}</span><span key={job.current} className="job-tema">{job.current}</span></div>}
      {job.summary && <div className="job-summary">{job.summary}</div>}
      {job.problems.length > 0 && (
        <details className="job-problems" open={verProb ?? (!job.running && job.problems.length <= 3)} onToggle={(e) => setVerProb(e.currentTarget.open)}>
          <summary>{T.verProblemas(n(job.problems.length))}</summary>
          <ul>{job.problems.slice(0, 100).map((p, i) => <li key={i}><b title={p.name}>{p.name.split(/[\/]/).pop()}</b><span>{p.error}</span></li>)}</ul>
          {job.problems.length > 100 && <div className="muted small">{T.ymas(n(job.problems.length - 100))}</div>}
        </details>
      )}
      {children}
      {!job.running && onDismiss && <button className="link" onClick={onDismiss}>{T.cerrar}</button>}
    </div>
  )
}

/** Un renglón por fuente: su barra, cuánto lleva y cuánto le falta; la que tiene una regla que la frena la explica en su ⓘ. */
function Fuentes({ fuentes, eta, ritmoDe }: { fuentes: JobFuente[]; eta: EtaFuentes; ritmoDe: (f: JobFuente) => string | null }) {
  const vivas = fuentes.filter(EtaFuentes.viva)
  return (
    <div className="job-fuentes">
      {fuentes.map((f) => {
        const lista = f.done >= f.total, m = eta.de(f)?.minutes ?? null
        return (
          <div key={f.nombre} className={`job-fuente${lista ? ' lista' : ''}`} title={f.cortada}>
            <span className="jf-nombre">{f.nombre}{f.regla && <> <Info tip={f.regla} /></>}</span>
            <Barra value={f.total ? (f.done * 100) / f.total : 100} tone={f.cortada ? 'error' : lista ? 'ok' : 'acento'} />
            <span className="jf-va">{f.cortada ? T.fuenteCortada : lista ? T.fuenteLista : T.fuenteFaltan(n(f.total - f.done))}</span>
            <span className="jf-falta muted">{!lista && !f.cortada ? [m != null ? T.falta(cuanto(m)) : null, ritmoDe(f)].filter(Boolean).join(' · ') : ''}</span>
          </div>
        )
      })}
      {vivas.length === 1 && fuentes.length > 1 && <div className="muted small">{T.quedaUna(vivas[0].nombre)}</div>}
    </div>
  )
}

/** Cartelito fijo en la barra de arriba con el proceso largo que esté corriendo (el análisis tiene su propia barra). */
export function JobsChip({ onGo }: { onGo?: (kind: string) => void }) {
  const running = useJobs().filter((j) => j.running)
  if (!running.length) return null
  const j = running.find((x) => !x.waiting) ?? running[0] // primero el que trabaja, no el que espera en fila
  const pct = j.total > 0 ? Math.min(100, Math.round(((j.done + (j.parcial ?? 0)) * 100) / j.total)) : null
  return (
    <button className="jobs-chip" onClick={() => j.kind === 'napia' ? void window.paila.traerNapia().catch(avisarError) : onGo?.(j.kind)} title={`${j.label}${j.current ? ` · ${j.current}` : ''}`}>
      <span className="spinner mini" />
      <span className="ellipsis">{j.label}{running.length > 1 ? ` (+${running.length - 1})` : ''}</span>
      {pct != null && <b>{pct}%</b>}
    </button>
  )
}
