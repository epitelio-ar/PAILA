// Escucha A/B (o A/B/C…): varios archivos suenan sincronizados y con un botón cambiás cuál se oye, en el mismo segundo.
// La usan Reemplazar y Duplicados.
import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { pausarReproductor } from './pausarReproductor'
import { duration } from './format'

const T = textos({
  pausa: { es: 'Pausa', en: 'Pause' },
  escuchar: { es: 'Escuchar', en: 'Listen' },
  hint: { es: 'Cambiá entre A y B mientras suena para comparar en el mismo segundo.', en: 'Switch between A and B while it plays to compare at the very same second.' },
  volumen: { es: 'Escuchá con el mismo volumen: a veces uno suena más fuerte solo porque se grabó con más volumen.', en: 'Listen at the same volume: sometimes one sounds louder just because it was recorded louder.' },
})

export interface ABSource { label: string; url: string; title?: string }

const mmss = (s: number) => duration(s) || '0:00' // como en la tabla: la misma duración en las dos

/**
 * `elegido`: desde afuera (el "Escuchar" de una fila de Duplicados) se elige qué copia se oye y arranca.
 * La barra sigue a la que se oye, con su duración (el autor, 10/12: «no anda bien cuando hay temas de diferente duración»):
 * antes seguía siempre a la A, y con una A más corta no se llegaba al final de la B y todo se frenaba al terminar la A.
 */
export function ABPlayer({ sources, hint, elegido }: { sources: ABSource[]; hint?: string; elegido?: { lado: number; at: number } | null }) {
  const refs = useRef<(HTMLAudioElement | null)[]>([])
  const [side, setSide] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [t, setT] = useState(0)
  const [durs, setDurs] = useState<number[]>([])
  const all = () => refs.current.filter((x): x is HTMLAudioElement => !!x)
  const fin = (x: HTMLAudioElement) => (Number.isFinite(x.duration) ? x.duration : Infinity)
  useEffect(() => { refs.current.forEach((x, i) => { if (x) x.muted = i !== side }) }, [side, sources.length])
  const parar = () => { all().forEach((x) => x.pause()); setPlaying(false) }
  // todas al mismo segundo que la que se oye; la que ya terminó (más corta) queda callada en su final
  const sonar = (lado: number) => {
    const ref = refs.current[lado], xs = all()
    if (!ref) return
    if (ref.currentTime >= fin(ref) - 0.05) ref.currentTime = 0 // la que se oye ya había terminado: arranca de nuevo
    pausarReproductor()
    xs.forEach((x) => { if (x !== ref) x.currentTime = Math.min(ref.currentTime, fin(x)) })
    Promise.all(xs.filter((x) => x.currentTime < fin(x) - 0.05).map((x) => x.play())).then(() => setPlaying(true)).catch(() => setPlaying(false))
  }
  const toggle = () => { if (playing) parar(); else sonar(side) }
  const seek = (v: number) => {
    all().forEach((x) => { x.currentTime = Math.min(v, fin(x)) })
    setT(v)
    // volver atrás con la barra: la más corta, que había terminado, vuelve a sonar junto con las otras
    if (playing) all().forEach((x) => { if (x.paused && x.currentTime < fin(x) - 0.05) void x.play().catch(() => {}) })
  }
  // cambiar de copia: la barra pasa a su duración; si la nueva es más corta que donde iba, queda en su final y se frena
  const cambiar = (i: number) => {
    setSide(i)
    const x = refs.current[i]
    if (!x) return
    setT(x.currentTime)
    if (playing && x.currentTime >= fin(x) - 0.05) parar()
    else if (playing && x.paused) void x.play().catch(() => {})
  }
  useEffect(() => () => { all().forEach((x) => x.pause()) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!elegido) return; cambiar(elegido.lado); if (!playing) sonar(elegido.lado) }, [elegido]) // eslint-disable-line react-hooks/exhaustive-deps
  const dur = durs[side] || 0
  return (
    <div className="ab">
      {sources.map((s, i) => (
        <audio key={s.url} ref={(el) => { refs.current[i] = el }} src={s.url} muted={i !== side}
          onTimeUpdate={(e) => { if (i === side) setT(e.currentTarget.currentTime) }}
          onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDurs((ds) => { const t2 = [...ds]; t2[i] = d; return t2 }) }}
          onEnded={() => { if (i === side) parar() }} onError={() => { if (i === side) parar() }} />
      ))}
      <Boton size="sm" onClick={toggle}>{playing ? <><Icon name="pause" size={13} className="ic-inline" /> {T.pausa}</> : <><Icon name="play" size={13} className="ic-inline" /> {T.escuchar}</>}</Boton>
      <div className="ab-switch">
        {sources.map((s, i) => <button key={s.url} className={`btn small ${side === i ? '' : 'ghost'}`} title={s.title} onClick={() => cambiar(i)}>{s.label}</button>)}
      </div>
      <input type="range" min={0} max={dur || 1} step={0.1} value={Math.min(t, dur || 1)} onChange={(e) => seek(Number(e.target.value))} className="ab-seek" />
      <span className="muted small num">{mmss(Math.min(t, dur))} / {mmss(dur)}</span>
      <span className="muted small">{hint ?? T.hint} {T.volumen}</span>
    </div>
  )
}
