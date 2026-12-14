// La grilla a la vista, con la «Vista de DJ» prendida (hoy «Herramientas para DJ»): las marcas de los compases y los cues sobre
// la onda del reproductor (GrillaMarcas), la onda de cerca con cada golpe como la de arriba de Rekordbox (GrillaZoom, en
// Escuchando), qué grilla tiene el tema (GrillaEstado) y el renglón de la ficha (FichaGrilla). La cuenta de dónde cae cada
// línea está en shared/grilla.ts; los datos, en core/grillaver.ts (los mismos que viajan al exportar).
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GridTarget, GrillaVista, Track } from '@paila/shared/types'
import type { SortKey } from '@paila/shared/trackinfo'
import { bpmEn, golpes, lineas, fuerzaMinima, type Golpe } from '@paila/shared/grilla'
import type { OndaFina } from '@paila/shared/onda-fina'
import { Boton, Info } from '@paila/diseno'
import { fecha, num } from '@paila/shared/idioma'
import { useJob } from './jobs'
import { useProfile } from './profile'
import { irACalcularGrilla } from './grillaPedida'
import { T } from './grilla.textos'
import { tempoGrilla } from './tempo'

/** La grilla y los cues de un tema (null mientras llega). Se vuelve a pedir al terminar una tanda de «Grilla y cues». */
export function useGrilla(id: number | null): GrillaVista | null {
  const { djTools } = useProfile()
  const corriendo = useJob('grid')?.running ?? false
  const [v, setV] = useState<{ id: number; v: GrillaVista } | null>(null)
  useEffect(() => {
    if (id == null || !djTools) return
    let vivo = true
    window.paila.grillaDe(id).then((x) => { if (vivo) setV({ id, v: x }) }, () => {})
    return () => { vivo = false }
  }, [id, djTools, corriendo])
  return djTools && v && v.id === id ? v.v : null
}

/** Cada golpe del tema (hasta el final, o un rato después del último tramo si todavía no se sabe cuánto dura). */
const useGolpes = (g: GrillaVista | null, total: number): Golpe[] => useMemo(() => {
  if (!g?.grilla) return []
  return golpes(g.grilla.tramos, total > 0 ? total : Math.max(...g.grilla.tramos.map((s) => s.start)) + 900)
}, [g, total])

/** El ancho de un elemento en píxeles (se actualiza si cambia el tamaño de la ventana). */
function useAncho<E extends HTMLElement>(): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el); setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

const CUE_ROJO = '#e8423a'

/** Sobre la onda del tema entero: una línea cada tanto (lo que entra: compases, cada 4 o cada 8) y los cues de colores. */
export function GrillaMarcas({ vista, total }: { vista: GrillaVista | null; total: number }) {
  const gs = useGolpes(vista, total)
  const [ref, ancho] = useAncho<HTMLDivElement>()
  const ls = useMemo(() => (total > 0 ? lineas(gs, 0, total, ancho, 5) : []), [gs, total, ancho])
  return (
    <div ref={ref} className="grilla-marcas" aria-hidden>
      {ls.map((l) => <i key={l.t} className={`gm-l gm-${l.fuerza}`} style={{ left: `${(l.t / total) * 100}%` }} />)}
      {total > 0 && vista?.cues.map((c, i) => <b key={i} className="gm-cue" title={c.nombre} style={{ left: `${(c.t / total) * 100}%`, borderTopColor: c.color ?? CUE_ROJO }} />)}
    </div>
  )
}

/** Qué grilla tiene el tema, en palabras: «Traída de Rekordbox el 24/10 (recta) · 128 BPM» o «Hecha por PAILA (variable) · 98–110 BPM». */
export function textoGrilla(g: NonNullable<GrillaVista['grilla']>): string {
  return `${T.de(g.metodo, !g.variable, g.hecha ? fecha(g.hecha) : null)} · ${tempoGrilla(g)}`
}

const nombreDe = (m: string) => (m === 'rekordbox' ? 'Rekordbox' : m === 'serato' ? 'Serato' : 'PAILA') // idioma-ok (nombres de programas)

/**
 * Cuando el tema tiene dos grillas (la de PAILA y la de Rekordbox o Serato): «elegida en vez de la de Rekordbox» o «también hay
 * una de PAILA», con su ⓘ: por qué se ve esa, cuánto cae en el golpe cada una y que al exportar la de Rekordbox no se pisa.
 */
function Eleccion({ g }: { g: NonNullable<GrillaVista['grilla']> }) {
  const e = g.eleccion
  if (!e) return null
  const otra = nombreDe(e.otra)
  const pct = (x: number) => Math.round(x * 100)
  const tip = [T.porque(e.motivo, otra, e.corridaMs), e.usada != null && e.deLaOtra != null ? T.cifras(pct(e.usada), pct(e.deLaOtra), otra) : '', T.noSePisa].filter(Boolean).join(' ')
  return <span className="grilla-eleccion">{T.eleccion(otra, e.eligio)} <Info tip={tip} /></span>
}

/** La onda de cerca, como la de arriba de Rekordbox: los segundos alrededor de lo que suena, con cada golpe y los cues. */
export function GrillaZoom({ id, vista, ahora, time, total }: { id: number; vista: GrillaVista | null; ahora: () => number; time: number; total: number }) {
  const [onda, setOnda] = useState<OndaFina | null | 'cargando'>('cargando')
  useEffect(() => {
    let vivo = true
    setOnda('cargando')
    window.paila.ondaFina(id).then((x) => { if (vivo) setOnda(x) }, () => { if (vivo) setOnda(null) })
    return () => { vivo = false }
  }, [id])
  const gs = useGolpes(vista, total)
  const [caja, ancho] = useAncho<HTMLDivElement>()
  const lienzo = useRef<HTMLCanvasElement>(null)
  // se dibuja en cada cuadro mientras cambia el tiempo, y también con cada aviso del reproductor (con la ventana oculta no hay cuadros)
  const pinta = useRef<() => void>(() => {})
  useEffect(() => { pinta.current() }, [time])
  useEffect(() => {
    const cv = lienzo.current
    if (!cv || !ancho) return
    let ultimo = -1, pedido = 0
    const pintar = () => {
      const t = ahora()
      if (t !== ultimo) { ultimo = t; dibujar(cv, ancho, t, typeof onda === 'object' ? onda : null, gs, vista) }
      pedido = requestAnimationFrame(pintar)
    }
    pinta.current = () => dibujar(cv, ancho, ahora(), typeof onda === 'object' ? onda : null, gs, vista)
    pinta.current()
    pedido = requestAnimationFrame(pintar)
    return () => cancelAnimationFrame(pedido)
  }, [ancho, onda, gs, vista, ahora])
  return (
    <div ref={caja} className="grilla-zoom" title={T.cercaTip}>
      <canvas ref={lienzo} aria-label={T.cerca} />
      {onda === 'cargando' && <span className="gz-aviso muted small">{T.armando}</span>}
    </div>
  )
}

/** Cuántos segundos se ven en la onda de cerca (unos 4 compases a 128 BPM, parecido a Rekordbox de entrada). */
export const VENTANA_S = 7

function dibujar(cv: HTMLCanvasElement, ancho: number, t: number, onda: OndaFina | null, gs: Golpe[], vista: GrillaVista | null) {
  const dpr = window.devicePixelRatio || 1, alto = cv.clientHeight || 96
  const W = Math.round(ancho * dpr), H = Math.round(alto * dpr)
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  const c = cv.getContext('2d')
  if (!c) return
  const css = getComputedStyle(cv)
  const acento = css.getPropertyValue('--acento').trim() || '#5aa9ff'
  const t0 = t - VENTANA_S / 2, xDe = (s: number) => ((s - t0) / VENTANA_S) * W, medio = H / 2
  c.clearRect(0, 0, W, H)
  if (onda) {
    // la onda: todo el sonido en gris y los graves (bombo y bajo) encima, en el color de PAILA, de la línea del medio para afuera
    for (const [datos, color] of [[onda.total, 'rgba(160,170,185,.45)'], [onda.graves, acento]] as const) {
      c.fillStyle = color
      for (let x = 0; x < W; x++) {
        const i = Math.floor((t0 + (x / W) * VENTANA_S) * onda.porSeg)
        if (i < 0 || i >= datos.length) continue
        const h = (datos[i] / 255) * (medio - 4)
        if (h >= 0.5) c.fillRect(x, medio - h, 1, h * 2)
      }
    }
  }
  // la grilla: una línea fina en cada golpe y una roja, más gruesa, en el 1 de cada compás (con el número cada 4 compases)
  c.font = `${10 * dpr}px system-ui, sans-serif` // idioma-ok (tipo de letra)
  for (const l of lineas(gs, t0, t0 + VENTANA_S, ancho, 4)) {
    const x = Math.round(xDe(l.t))
    if (l.fuerza === 0) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x, 0, Math.max(1, dpr), H) } else {
      c.fillStyle = CUE_ROJO; c.fillRect(x - dpr, 0, 2 * dpr, H)
      c.beginPath(); c.moveTo(x - 5 * dpr, 0); c.lineTo(x + 5 * dpr, 0); c.lineTo(x, 6 * dpr); c.fill()
      if (l.fuerza >= 2) { c.fillStyle = '#fff'; c.fillText(String(l.compas + 1), x + 4 * dpr, 16 * dpr) }
    }
  }
  // los cues: una línea de su color con un triángulo abajo y el nombre
  for (const q of vista?.cues ?? []) {
    if (q.t < t0 || q.t > t0 + VENTANA_S) continue
    const x = Math.round(xDe(q.t))
    c.fillStyle = q.color ?? CUE_ROJO
    c.fillRect(x, 0, Math.max(1, dpr), H)
    c.beginPath(); c.moveTo(x - 6 * dpr, H); c.lineTo(x + 6 * dpr, H); c.lineTo(x, H - 8 * dpr); c.fill()
    c.fillText(q.nombre, x + 8 * dpr, H - 4 * dpr)
  }
  // lo que está sonando: la línea del medio
  c.fillStyle = '#fff'; c.fillRect(Math.round(W / 2) - dpr, 0, 2 * dpr, H)
}

/** Debajo de la onda grande: qué grilla tiene (y que se guarda en PAILA y viaja al exportar), o que falta y dónde se calcula. */
export function GrillaEstado({ id, nombre, vista, total, ancho, time }: { id: number; nombre?: string; vista: GrillaVista | null; total: number; ancho: number; time?: number }) {
  const gs = useGolpes(vista, total)
  if (!vista) return null
  // con la grilla variable, el BPM del compás que está sonando (como el de arriba de la onda en Rekordbox)
  const ahora = vista.grilla?.variable && time != null && time > 0 ? bpmEn(vista.grilla.tramos, time) : null
  if (!vista.grilla) return (
    <div className="grilla-estado small muted">{T.sinGrillaTema} <CalcularEste id={id} nombre={nombre} /> <CalcularFaltan /></div>
  )
  const f = fuerzaMinima(gs, 0, total, ancho, 5)
  return (
    <div className="grilla-estado small muted">
      {/* en un solo span: el punto no queda solo al principio del renglón siguiente */}
      <span>{T.grilla}: {textoGrilla(vista.grilla)}{ahora != null && <> · <span title={T.ahoraTip}>{T.ahora(num(ahora, { maximumFractionDigits: 1 }))}</span></>}{vista.grilla.eleccion && <> · <Eleccion g={vista.grilla} /></>}.</span> {vista.grilla.eleccion ? '' : T.seGuarda}{f != null && f > 0 ? ` ${T.marcas(f)}` : ''} <Info tip={T.queEs} />
    </div>
  )
}

/**
 * El renglón de la ficha: «Grilla: Hecha por PAILA el 12/12 (variable)» o «Falta», con «Calcular la de este tema» (la calcula ahí
 * mismo) y «Calcular las que faltan…» (abre Programas de DJ con todas las que faltan).
 */
export function FichaGrilla({ id, nombre }: { id: number; nombre?: string }) {
  const v = useGrilla(id)
  if (!v) return null
  return (
    <div><dt><span title={T.queEs}>{T.grilla} <span className="info">ⓘ</span></span></dt>
      <dd>{v.grilla ? <>{textoGrilla(v.grilla)}{v.grilla.eleccion ? <div className="small"><Eleccion g={v.grilla} /></div> : <div className="muted small">{T.seGuarda}</div>}</>
        : <>{T.faltaFicha}<div className="grilla-calcular"><CalcularEste id={id} nombre={nombre} /> <CalcularFaltan /></div></>}</dd>
    </div>
  )
}

/**
 * «Calcular la de este tema»: la grilla de un tema solo, ahí mismo y sin armar playlist (es la misma tanda «Grilla y cues» de
 * siempre, con un tema). Con otra tanda en marcha queda apagado y dice por qué. Cuando termina, la ficha muestra la grilla
 * (useGrilla vuelve a pedirla); si no salió, lo dice el resumen de la tanda.
 */
export function CalcularEste({ id, nombre }: { id: number; nombre?: string }) {
  const job = useJob('grid')
  const corriendo = job?.running ?? false
  const [pedido, setPedido] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (!corriendo) setPedido(false) }, [corriendo])
  const calcular = async () => {
    setError(null); setPedido(true)
    try { await window.paila.gridRun(grillaDeUnTema(id, nombre), false, false) } catch (e) { setError((e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')); setPedido(false) }
  }
  return (<>
    <Boton variant="ghost" size="sm" disabled={corriendo} onClick={calcular} title={corriendo && !pedido ? T.otraTanda : T.calcularEsteTip}>{pedido ? T.calculandoEste : T.calcularEste}</Boton>
    {error && <span className="error small"> {error}</span>}
  </>)
}

/** El pedido de la grilla de un tema solo (con su nombre para el título de la tanda). */
export const grillaDeUnTema = (id: number, nombre?: string): GridTarget => ({ ids: [id], nombre: nombre?.trim() || T.esteTema })

/** La celda de la columna «Grilla» de Tu música: recta, variable o «Falta» (en los que «Grilla y cues» puede calcular). */
export const celdaGrilla = (t: Track) => t.grid ? <span title={t.grid === 'v' ? T.variableTip : T.rectaTip}>{t.grid === 'v' ? T.variable : T.recta}</span>
  : t.kind === 'musica' && !t.error && !t.missing && (t.duration ?? 0) >= 20 ? <span className="muted" title={T.faltaTip}>{T.falta}</span> : null

/** «Grilla» (13/12) se suma una sola vez, al lado del BPM, también a las columnas elegidas a mano (y queda guardada). */
export function conGrilla(v: SortKey[]): SortKey[] {
  if (!v.includes('bpm') || v.includes('grid') || localStorage.getItem('paila.cols.grilla')) return v
  localStorage.setItem('paila.cols.grilla', '1'); localStorage.setItem('paila.cols', JSON.stringify([...v, 'grid']))
  return [...v, 'grid']
}

/** «Calcular las que faltan…»: va a Programas de DJ → Grilla y cues con los de tu Música sin grilla (ahí dice cuánto tarda y se arranca). */
export const CalcularFaltan = () => <Boton variant="ghost" size="sm" onClick={irACalcularGrilla} title={T.calcularFaltanTip}>{T.calcularFaltan}</Boton>
