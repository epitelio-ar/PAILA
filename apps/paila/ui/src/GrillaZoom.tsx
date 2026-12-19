// Las ondas de Escuchando, en canvas: la de cerca con la grilla (GrillaZoom: cursor fijo al medio, la onda corre, zoom con la
// rueda) y la de abajo, el tema entero y barra de avance (OndaBajo). Se pintan con requestAnimationFrame, sin re-render de
// React por cuadro. El dibujo: ondaCanvas.ts; las cuentas: shared/onda-dibujo.ts; la grilla y los datos: grilla.tsx.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GrillaVista } from '@paila/shared/types'
import type { OndaFina } from '@paila/shared/onda-fina'
import type { Golpe } from '@paila/shared/grilla'
import { VENTANA_INICIAL, VENTANA_MAX, VENTANA_MIN, zoomVentana } from '@paila/shared/onda-dibujo'
import { Info } from '@paila/diseno'
import { useGolpes } from './grilla'
import { T } from './grilla.textos'
import { dibujarBajo, dibujarZoom, paleta, type Cue, type PedidoBajo, type Tira } from './ondaCanvas'

/** La onda de cerca de un tema: un objeto cuando está, null si no se pudo armar, «cargando» mientras tanto. */
export function useOndaFina(id: number | null, activo: boolean): OndaFina | null | 'cargando' {
  const [onda, setOnda] = useState<{ id: number; o: OndaFina | null } | null>(null)
  useEffect(() => {
    if (id == null || !activo) return
    let vivo = true
    window.paila.ondaFina(id).then((x) => { if (vivo) setOnda({ id, o: x }) }, () => { if (vivo) setOnda({ id, o: null }) })
    return () => { vivo = false }
  }, [id, activo])
  return onda && onda.id === id ? onda.o : 'cargando'
}

/**
 * Pinta con un cuadro por pantalla mientras cambia lo que marca el reproductor (o se pide con `sucio`), y una vez con cada
 * aviso del reproductor (con la ventana oculta no hay cuadros). Devuelve el «pedí un cuadro» para cuando cambia otra cosa.
 * `datos` es lo que se dibuja (la onda, los golpes, los cues): si cambia, se pinta al toque aunque esté en pausa. Sin esto, la
 * onda de cerca que llegaba después del primer cuadro (un mix largo tarda unos segundos en armarse) quedaba vacía hasta darle play.
 */
function useCuadros(ahora: () => number, time: number, listo: boolean, pintar: (t: number) => void, el: React.RefObject<HTMLElement | null>, datos: readonly unknown[]) {
  const sucio = useRef(true), ult = useRef(-1), f = useRef(pintar)
  f.current = pintar
  useEffect(() => { // si cambia el tamaño, se vuelve a pintar aunque esté en pausa
    const e = el.current
    if (!e || !listo) return
    const ro = new ResizeObserver(() => { sucio.current = true; f.current(ahora()) })
    ro.observe(e)
    return () => ro.disconnect()
  }, [listo, ahora, el])
  useEffect(() => { if (listo) { sucio.current = false; ult.current = ahora(); f.current(ult.current) } }, [time, listo, ahora])
  const [d0, d1, d2] = datos
  useEffect(() => { if (listo) { sucio.current = false; f.current(ahora()) } }, [d0, d1, d2, listo, ahora])
  useEffect(() => {
    if (!listo) return
    let pedido = 0
    const cuadro = () => {
      const t = ahora()
      if (t !== ult.current || sucio.current) { ult.current = t; sucio.current = false; f.current(t) }
      pedido = requestAnimationFrame(cuadro)
    }
    sucio.current = true
    pedido = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(pedido)
  }, [listo, ahora])
  return () => { sucio.current = true }
}

/** Los colores del tema, leídos del lienzo cuando ya está en pantalla. */
function usePaleta(el: React.RefObject<HTMLElement | null>) {
  const [p, setP] = useState<ReturnType<typeof paleta> | null>(null)
  useEffect(() => { if (el.current) setP(paleta(el.current)) }, [el])
  return p
}

const cuesDe = (v: GrillaVista | null): Cue[] => v?.cues.map((c) => ({ t: c.t, nombre: c.nombre, color: c.color })) ?? []
const GUARDADO = 'paila.zoomGrilla'
const ventanaGuardada = () => { const n = Number(localStorage.getItem(GUARDADO)); return n >= VENTANA_MIN && n <= VENTANA_MAX ? n : VENTANA_INICIAL }

/** La onda de cerca, como la de arriba de Rekordbox: los segundos alrededor de lo que suena, con cada golpe y los cues. */
export function GrillaZoom({ vista, onda, ahora, time, total, onSeek }: { vista: GrillaVista | null; onda: OndaFina | null | 'cargando'; ahora: () => number; time: number; total: number; onSeek: (s: number) => void }) {
  const gs: Golpe[] = useGolpes(vista, total)
  const caja = useRef<HTMLDivElement>(null), lienzo = useRef<HTMLCanvasElement>(null)
  const ventana = useRef(ventanaGuardada())
  const arrastre = useRef<{ x0: number; t0: number; t: number; enviado: number } | null>(null) // mientras se arrastra: de dónde salió y dónde va
  const cues = useMemo(() => cuesDe(vista), [vista])
  const p = usePaleta(lienzo)
  const tira = useRef<Tira | null>(null) // la onda ya pintada: cada cuadro solo la corre (ondaCanvas.ts)
  const pedir = useCuadros(ahora, time, !!p, (t) => {
    if (lienzo.current && p) tira.current = dibujarZoom(lienzo.current, { t: arrastre.current?.t ?? t, ventana: ventana.current, onda: typeof onda === 'object' ? onda : null, gs, cues, p, tira: tira.current })
  }, lienzo, [onda, gs, cues])
  // la rueda acerca y aleja solo con el mouse encima; sin esto la página se movería a la vez (por eso preventDefault, y no pasivo)
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const rueda = (e: WheelEvent) => {
      e.preventDefault()
      ventana.current = zoomVentana(ventana.current, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY)
      localStorage.setItem(GUARDADO, String(ventana.current)); pedir()
    }
    el.addEventListener('wheel', rueda, { passive: false })
    return () => el.removeEventListener('wheel', rueda)
  })
  // arrastrar la onda con el mouse mueve el tema (a la izquierda adelanta, como en Rekordbox); al soltar sigue sonando desde ahí
  const abajo = (e: React.PointerEvent) => {
    if (e.button !== 0 || !(total > 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const t = ahora(); arrastre.current = { x0: e.clientX, t0: t, t, enviado: 0 }; pedir()
  }
  const mueve = (e: React.PointerEvent) => {
    const a = arrastre.current, w = caja.current?.clientWidth
    if (!a || !w) return
    a.t = Math.min(total, Math.max(0, a.t0 - ((e.clientX - a.x0) / w) * ventana.current)); pedir()
    if (Date.now() - a.enviado > 80) { a.enviado = Date.now(); onSeek(a.t) }
  }
  const suelta = () => { const a = arrastre.current; arrastre.current = null; if (a) onSeek(a.t); pedir() }
  return (
    <div ref={caja} className="grilla-zoom" onPointerDown={abajo} onPointerMove={mueve} onPointerUp={suelta} onPointerCancel={suelta}>
      <canvas ref={lienzo} aria-label={T.cerca} />
      {onda === 'cargando' && <span className="gz-aviso muted small">{T.armando}</span>}
      {onda === null && <span className="gz-aviso muted small">{T.sinOndaCerca}</span>}
      <span className="gz-info"><Info tip={T.cercaTip} /></span>
    </div>
  )
}

/** La onda de abajo en canvas (el tema entero; lo escuchado en color). Va dentro de la barra, debajo del control de avance invisible. */
export function OndaBajo({ vista, onda, ahora, time, total }: { vista: GrillaVista | null; onda: OndaFina; ahora: () => number; time: number; total: number }) {
  const gs = useGolpes(vista, total)
  const lienzo = useRef<HTMLCanvasElement>(null), cols = useRef<PedidoBajo['cols']>(undefined)
  const cues = useMemo(() => cuesDe(vista), [vista])
  const p = usePaleta(lienzo)
  useEffect(() => { cols.current = undefined }, [onda, total])
  useCuadros(ahora, time, !!p, (t) => {
    if (lienzo.current && p) cols.current = dibujarBajo(lienzo.current, { t, total, onda, gs, cues, p, cols: cols.current })
  }, lienzo, [onda, gs, cues])
  return <canvas ref={lienzo} className="onda-canvas" title={T.bajoTip} aria-hidden />
}
