// La tira de arriba, a la derecha: lo que PAILA está haciendo y tarda (escanear, analizar, buscar en internet, lo que baja NAPIA), en
// una sola pastilla con su avance. Tocarla abre el detalle, con Pausar, Seguir y Detener. Sin nada andando no se ve. También avisa ahí lo
// que quedó esperando: temas sin analizar y avisos del escaneo. Los cambios para aplicar van al lado, en la misma tira (TiraCambios.tsx).
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { JobState, ScanStatus } from '@paila/shared/types'
import { Barra, Boton, Info, type IconName } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { T as TA } from './App.textos'
import { avanceDe, porciento } from './avanceAnalisis'
import { faltaText, type Eta } from './eta'
import { n } from './format'
import { Icon } from './icons'
import { CancelarTrabajo, JobPanel, useTrabajos } from './jobs'
import { pasada, textoPausa } from './pausa'
import { useAnalisisSolo } from './analisisSolo'
import { avisarError } from './toast'

const T = textos({
  enQueAnda: { es: 'Qué está haciendo PAILA', en: 'What PAILA is doing' },
  escaneando: { es: 'Escaneando', en: 'Scanning' },
  analizando: { es: 'Analizando', en: 'Analyzing' },
  segundoPlano: { es: 'Analizando en segundo plano', en: 'Analyzing in the background' },
  segundoPlanoTip: {
    es: 'PAILA analiza sola los temas nuevos o sin analizar (calidad, BPM, tono…), de a poco y con prioridad baja para no trabar la compu; si la dejás quieta, va más rápido. A batería se pausa y sigue al enchufar. Solo lee tus archivos, no los cambia. Lo podés pausar acá o apagar en Configuración → Análisis y sonido.',
    en: 'PAILA analyzes new or not yet analyzed tracks by itself (quality, BPM, key…), little by little and at low priority so the computer doesn\'t freeze; if you leave it alone, it goes faster. On battery it pauses and continues when you plug in. It only reads your files, it doesn\'t change them. You can pause it here or turn it off in Settings → Analysis and sound.',
  },
  sinAnalizar: { es: (k: number) => `${cant(k, 'tema', 'temas')} sin analizar`, en: (k: number) => `${cant(k, 'track', 'tracks')} not analyzed` },
  // en la pastilla, corto: con la letra del modo cabina el entero salía con puntos
  sinAnalizarCorto: { es: (k: number) => `${n(k)} sin analizar`, en: (k: number) => `${n(k)} to analyze` },
  alEnchufar: { es: 'Se analizan al enchufar la notebook.', en: 'They get analyzed when you plug in the laptop.' },
  alTerminar: { es: 'Se analizan cuando PAILA termine lo que está haciendo.', en: 'They get analyzed when PAILA finishes what it is doing.' },
  analizar: { es: 'Analizar', en: 'Analyze' },
  analizarTip: {
    es: 'Analiza ahora lo que falta (calidad, BPM, tono…), al ritmo elegido en Configuración → Análisis y sonido. Solo lee tus archivos.',
    en: 'Analyzes what is missing now (quality, BPM, key…), at the pace chosen in Settings → Analysis and sound. It only reads your files.',
  },
  avisos: { es: (k: number) => cant(k, 'aviso', 'avisos'), en: (k: number) => cant(k, 'warning', 'warnings') },
  delEscaneo: { es: 'Del último escaneo', en: 'From the last scan' },
  noTermino: { es: 'El escaneo no terminó', en: "The scan didn't finish" },
  de: { es: (a: string, b: string) => `${a} de ${b}`, en: (a: string, b: string) => `${a} of ${b}` },
  enFila: { es: 'Espera su turno', en: 'Waiting its turn' },
  ver: { es: 'Ver', en: 'See' },
  abrirNapia: { es: 'Abrir NAPIA', en: 'Open NAPIA' },
})

/** Un recuadro que cuelga de la tira: se cierra al tocar afuera o con Esc. */
export function useColgado(): { abierto: boolean; setAbierto: (si: boolean) => void; caja: RefObject<HTMLDivElement | null> } {
  const [abierto, setAbierto] = useState(false), caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const afuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); caja.current?.querySelector<HTMLElement>('.tira-boton')?.focus() } }
    window.addEventListener('mousedown', afuera); window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('mousedown', afuera); window.removeEventListener('keydown', esc, true) }
  }, [abierto])
  return { abierto, setAbierto, caja }
}

/** El avance chico de la tira: sin número conocido, se mueve; lleno a medida que avanza. */
export const Avance = ({ pct }: { pct: number | null }) => <span className={`tira-avance${pct == null ? ' sin-numero' : ''}`} aria-hidden><i style={pct == null ? undefined : { width: `${pct}%` }} /></span>

interface Cosa { id: string; icon: IconName; label: string; numero?: string; pct?: number | null; aviso?: boolean; detalle: ReactNode }

/** Lo del escaneo o el análisis en curso, con sus botones. */
function delEscaneo(s: ScanStatus, eta: Eta): Cosa {
  const solo = s.job === 'analysis' && !!s.solo && !s.paused, { van, de, pct } = avanceDe(s)
  const titulo = s.paused ? textoPausa(s) : solo ? T.segundoPlano : s.job === 'scan' ? T.escaneando : T.analizando
  return {
    id: 'escaneo', icon: s.job === 'scan' ? 'search' : 'activity', label: s.paused ? textoPausa(s) : s.job === 'scan' ? T.escaneando : T.analizando,
    numero: pct != null ? `${pct}%` : s.found ? n(s.found) : undefined, pct: s.paused && pct == null ? 0 : pct,
    detalle: (
      <>
        <div className="tira-fila"><b>{titulo}</b>{s.solo && <Info tip={T.segundoPlanoTip} />}</div>
        <p className="muted small">{pasada(s)}{s.heldBy ? `. ${TA.pausaSigue}` : ''}</p>
        <Barra value={pct} />
        <p className="muted small num">{de ? `${TA.avance(n(van), n(de), pct ?? 0)}${s.paused ? '' : ` · ${faltaText(eta.minutes, eta.doubtful)}`}` : `${TA.encontrados(s.found)}${s.current ? TA.mirando(s.current.split(/[\\/]/).slice(-2).join('/')) : ''}`}</p>
        <div className="tira-fila">
          {s.paused ? <Boton size="sm" onClick={() => window.paila.scanResume()}>{TA.seguir}</Boton> : <Boton size="sm" variant="ghost" onClick={() => window.paila.scanPause()}>{TA.pausar}</Boton>}
          <Boton size="sm" variant="ghost" disabled={s.stopping} onClick={() => window.paila.scanCancel()}>{s.stopping ? TA.deteniendo : TA.detener}</Boton>
        </div>
      </>
    ),
  }
}

/**
 * Un trabajo largo (tapas, nombres, NAPIA…). Andando, el mismo panel que en su pantalla: tocarlo dice qué falta y cuánto tarda, y se puede
 * cancelar ahí. Antes había una copia recortada que no contestaba (el autor la tocó nueve veces, 27/12).
 */
function delTrabajo(j: JobState, ir?: () => void): Cosa {
  const pct = porciento(j.done + (j.parcial ?? 0), j.total), napia = j.kind === 'napia'
  const ver = napia ? () => void window.paila.traerNapia().catch(avisarError) : ir
  const boton = ver && <Boton size="sm" variant="ghost" onClick={ver}>{napia ? T.abrirNapia : T.ver}</Boton>
  return {
    id: j.kind, icon: napia ? 'import' : 'sparkle', label: j.label, numero: pct != null ? `${pct}%` : undefined, pct: j.waiting ? 0 : pct,
    detalle: !napia && !j.waiting ? <JobPanel job={j} unit=""><div className="tira-fila">{boton}<CancelarTrabajo job={j} tipo={j.kind} /></div></JobPanel> : (
      <>
        <div className="tira-fila"><b>{j.label}</b>{boton}</div>
        <Barra value={j.waiting ? 0 : pct} />
        <p className="muted small num ellipsis" title={j.current || undefined}>{j.waiting ? T.enFila : [j.total > 0 ? T.de(n(j.done), n(j.total)) : '', j.current].filter(Boolean).join(' · ')}</p>
      </>
    ),
  }
}

export default function Tira({ s, eta, avisos, onTrabajo }: { s: ScanStatus; eta: Eta; /** los avisos del escaneo, ya cortados */ avisos: string[]; /** ir a la pantalla de ese trabajo (sin ella, no se ofrece) */ onTrabajo: (kind: string) => (() => void) | undefined }) {
  const [solo] = useAnalisisSolo()
  const { abierto, setAbierto, caja } = useColgado()
  const andando = useTrabajos().filter((j) => j.running && j.kind !== 'apply') // lo que se aplica lo cuenta TiraCambios
  const cerrarE = (f?: () => void) => f && (() => { setAbierto(false); f() })
  const cosas: Cosa[] = [
    // primero lo que pidió la persona y trabaja; después el análisis, y al final lo de NAPIA y lo que espera en fila
    ...andando.filter((j) => j.kind !== 'napia' && !j.waiting).map((j) => delTrabajo(j, cerrarE(onTrabajo(j.kind)))),
    ...(s.running ? [delEscaneo(s, eta)] : []),
    ...andando.filter((j) => j.kind === 'napia' || j.waiting).map((j) => delTrabajo(j, cerrarE(onTrabajo(j.kind)))),
  ]
  const espera = !s.running && solo && solo.pendientes > 0 ? solo.espera : null
  if (espera) cosas.push({ id: 'espera', icon: 'activity', label: T.sinAnalizarCorto(solo!.pendientes), detalle: (
    <div className="tira-fila"><span><b>{T.sinAnalizar(solo!.pendientes)}</b>{espera === 'bateria' ? <><br /><span className="muted small">{T.alEnchufar}</span></> : espera === 'ocupada' ? <><br /><span className="muted small">{T.alTerminar}</span></> : null}</span>
      {(espera === 'apagado' || espera === 'detenido') && <Boton size="sm" onClick={() => { void window.paila.analisisSoloAhora().catch(avisarError) }} title={T.analizarTip}>{T.analizar}</Boton>}</div>
  ) })
  const fallo = !s.running && s.outcome === 'error' ? [s.phase] : [], dichos = [...fallo, ...avisos]
  if (dichos.length) cosas.push({ id: 'avisos', icon: 'alert', aviso: true, label: fallo.length ? T.noTermino : T.avisos(avisos.length), detalle: <><b>{fallo.length ? T.noTermino : T.delEscaneo}</b>{dichos.map((w, i) => <p key={i} className="small tira-aviso">{w}</p>)}</> })
  if (!cosas.length) return null
  const [c, ...mas] = cosas
  return (
    <div className="tira-parte" ref={caja}>
      <button type="button" className={`tira-boton${c.aviso ? ' aviso' : ''}`} aria-expanded={abierto} aria-haspopup="dialog" title={T.enQueAnda} onClick={() => setAbierto(!abierto)}>
        <Icon name={c.icon} size={16} /><span className="tira-que">{c.label}</span>{c.numero && <span className="tira-num num">{c.numero}</span>}{c.pct !== undefined && <Avance pct={c.pct} />}
        {mas.length > 0 && <span className="tira-mas num">+{mas.length}</span>}
      </button>
      {abierto && <div className="tira-detalle" role="dialog" aria-label={T.enQueAnda}>{cosas.map((x) => <section key={x.id}>{x.detalle}</section>)}</div>}
    </div>
  )
}
