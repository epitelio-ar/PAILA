// La forma de onda del reproductor, que es su barra de avance: lo que ya sonó en color, el resto gris; se toca o se arrastra
// para moverse. Con la vista de DJ prendida lleva encima la grilla y los cues (grilla.tsx), y en grande (Escuchando) suma
// arriba qué grilla tiene el tema y la onda de cerca con cada golpe, como Rekordbox. La arma Player.tsx.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { GrillaEstado, GrillaMarcas, useGrilla } from './grilla'
import { GrillaZoom, OndaBajo, useOndaFina } from './GrillaZoom'
import type { Freno } from './freno'
import { useProfile } from './profile'

interface Props {
  grande: boolean
  /** El tema que suena (null = nada). */
  id: number | null
  /** La imagen de la onda (null mientras se arma). */
  onda: string | null
  time: number
  total: number
  label: string
  /** El nombre del tema (para el título de la tanda si se calcula su grilla desde acá). */
  nombre?: string
  /** Lo que marca el reproductor ahora, leído en cada cuadro (para que la onda de cerca corra suave). */
  ahora: () => number
  onSeek: (s: number) => void
  /** Frena el tema mientras se arrastra la onda de cerca. */
  freno: Freno
}

export default function Onda({ grande, id, onda, time, total, label, nombre, ahora, onSeek, freno }: Props) {
  const { djTools } = useProfile()
  const vista = useGrilla(id)
  const caja = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(0)
  useEffect(() => { const el = caja.current; if (!el) return; const ro = new ResizeObserver(() => setAncho(el.clientWidth)); ro.observe(el); return () => ro.disconnect() }, [])
  // en Escuchando con la grilla: la onda de cerca y la de abajo se dibujan en canvas con la misma onda fina (si no llega, la imagen de siempre)
  const fina = useOndaFina(id, grande && djTools && !!vista?.grilla), canvas = typeof fina === 'object' && fina !== null && !!vista?.grilla
  const idle = id == null, frac = total ? Math.min(1, time / total) : 0
  const barra = (
    <div ref={caja} className={`onda${grande ? ' onda-grande' : ''}${onda ? '' : ' sin-onda'}${canvas ? ' onda-con-canvas' : ''}`} style={{ '--avance': `${frac * 100}%`, ...(onda ? { '--onda': `url(${onda})` } : {}) } as CSSProperties}>
      {canvas ? <OndaBajo vista={vista} onda={fina} ahora={ahora} time={time} total={total} /> : <>
        <div className="onda-fondo" /><div className="onda-hecho" />
        {djTools && vista && <GrillaMarcas vista={vista} total={total} />}
        {!idle && <div className="onda-cabezal" />}
      </>}
      <input className="onda-input" type="range" min={0} max={total || 0} step={0.1} value={Math.min(time, total || 0)} disabled={idle} aria-label={label}
        onChange={(e) => onSeek(Number(e.target.value))} />
    </div>
  )
  if (!grande || !djTools || id == null) return barra
  return (
    <>
      <GrillaEstado id={id} nombre={nombre} vista={vista} total={total} ancho={ancho} time={time} bajoCanvas={canvas} />
      {vista?.grilla && <GrillaZoom vista={vista} onda={fina} ahora={ahora} time={time} total={total} freno={freno} />}
      {barra}
    </>
  )
}
