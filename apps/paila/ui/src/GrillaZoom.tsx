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
import { useArrastre, type Freno } from './freno'
import { usePlato } from './platoSonido'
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

/**
 * La ⓘ de la onda de cerca. Apretarla no empieza el arrastre: la caja se quedaba con el mouse (setPointerCapture), el clic no llegaba a
 * la ⓘ y su ayuda se cerraba justo al tocarla (13 clics del autor, 22/12).
 */
export function AyudaZoom() {
  return <span className="gz-info" onPointerDown={(e) => e.stopPropagation()}><Info tip={T.cercaTip} /></span>
}

/** La onda de cerca, como la de arriba de Rekordbox: los segundos alrededor de lo que suena, con cada golpe y los cues. */
export function GrillaZoom({ vista, onda, ahora, time, total, freno }: { vista: GrillaVista | null; onda: OndaFina | null | 'cargando'; ahora: () => number; time: number; total: number; freno: Freno }) {
  const gs: Golpe[] = useGolpes(vista, total)
  const caja = useRef<HTMLDivElement>(null), lienzo = useRef<HTMLCanvasElement>(null)
  const ventana = useRef(ventanaGuardada())
  const cues = useMemo(() => cuesDe(vista), [vista])
  const p = usePaleta(lienzo)
  const tira = useRef<Tira | null>(null) // la onda ya pintada: cada cuadro solo la corre (ondaCanvas.ts)
  const pedir = useCuadros(ahora, time, !!p, (t) => {
    if (lienzo.current && p) tira.current = dibujarZoom(lienzo.current, { t, ventana: ventana.current, onda: typeof onda === 'object' ? onda : null, gs, cues, p, tira: tira.current })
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
  // apretada, el tema frena, la onda sigue la mano (`ahora()` da ese lugar) y suena como un disco (platoSonido.ts); al soltar sigue desde ahí (freno.ts)
  usePlato(freno) // antes que el arrastre: si la onda se arma con el mouse ya encima, el freno ya tiene a quién pedirle el sonido
  const arrastre = useArrastre(freno, total, () => ventana.current / (caja.current?.clientWidth || Infinity), caja)
  return (
    <div ref={caja} className="grilla-zoom" {...arrastre}>
      <canvas ref={lienzo} aria-label={T.cerca} />
      {onda === 'cargando' && <span className="gz-aviso muted small">{T.armando}</span>}
      {onda === null && <span className="gz-aviso muted small">{T.sinOndaCerca}</span>}
      <AyudaZoom />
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
