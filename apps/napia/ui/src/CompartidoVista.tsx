// NAPIA, «Qué compartís y a quién» (nota del autor, 14/12/2026): solo lectura, con lo que sockseek informa (core/sockseek/
// compartido-vista.ts). Lo que sockseek no dice (quién se baja un tema y cuánto lleva) sale como «no disponible», sin inventar.
import { useState } from 'react'
import { Boton, Info } from '@paila/diseno'
import type { VistaCompartido } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'

const T = textos({
  ver: { es: 'Ver qué compartís y a quién', en: 'See what you share and with whom' },
  actualizar: { es: 'Actualizar', en: 'Refresh' },
  carpetas: { es: 'Carpetas que compartís', en: 'Folders you share' },
  ninguna: { es: 'Ninguna: no compartís nada.', en: 'None: you are not sharing anything.' },
  temas: { es: (x: number | null) => (x == null ? 'contando…' : cant(x, 'tema', 'temas')), en: (x: number | null) => (x == null ? 'counting…' : cant(x, 'track', 'tracks')) },
  ahora: { es: 'Se están bajando de vos ahora', en: 'Being downloaded from you now' },
  ahoraTip: {
    es: 'Son los temas en cola o subiendo, según el registro de sockseek. Él no dice quién se los baja ni cuánto lleva cada uno: por eso figura «no disponible».',
    en: 'These are the tracks queued or uploading, according to sockseek’s log. It doesn’t say who is downloading them or how far along each one is: that’s why it says “not available”.',
  },
  nadie: { es: 'Nadie, por ahora.', en: 'Nobody, for now.' },
  noDisp: { es: 'no disponible', en: 'not available' },
  usuario: { es: 'usuario', en: 'user' },
  avance: { es: 'avance', en: 'progress' },
  sinDato: { es: 'No disponible: la conexión no está prendida.', en: 'Not available: the connection is not on.' },
  hoy: { es: 'Lo que se llevaron hoy', en: 'What was taken today' },
  hoyTotal: { es: (n: number, mb: string) => `${cant(n, 'tema', 'temas')} (${mb} MB)`, en: (n: number, mb: string) => `${cant(n, 'track', 'tracks')} (${mb} MB)` },
  nada: { es: 'Todavía nada.', en: 'Nothing yet.' },
  hoyTip: { es: 'NAPIA anota solo la hora, el tema y el tamaño, nunca quién se lo bajó.', en: 'NAPIA only notes the time, the track and the size, never who downloaded it.' },
  noEsta: { es: '(la carpeta no está)', en: '(the folder is missing)' },
})

const hora = (f: number) => new Date(f).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const mb = (b: number) => (b / 1_048_576).toFixed(1)

export function CompartidoVista() {
  const [v, setV] = useState<VistaCompartido | null>(null)
  const cargar = () => void window.napia.vistaCompartido().then(setV).catch(() => {})
  return (
    <details style={{ marginTop: 'var(--sp-2)' }} onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) cargar() }}>
      <summary className="small" style={{ cursor: 'pointer' }}>{T.ver}</summary>
      {v && <div className="small" style={{ marginTop: 'var(--sp-2)', display: 'grid', gap: 'var(--sp-2)' }}>
        <div>
          <b>{T.carpetas}</b>
          {v.carpetas.length ? v.carpetas.map((c) => <div key={c.ruta} title={c.ruta}>{c.ruta} · {T.temas(c.temas)} {!c.existe && <span className="muted">{T.noEsta}</span>}</div>) : <div className="muted">{T.ninguna}</div>}
        </div>
        <div>
          <b>{T.ahora}</b> <Info tip={T.ahoraTip} />
          {v.ahora == null ? <div className="muted">{T.sinDato}</div>
            : v.ahora.length ? v.ahora.map((a, i) => <div key={`${a.tema}${i}`}>{a.tema} <span className="muted">· {T.usuario}: {T.noDisp} · {T.avance}: {T.noDisp}</span></div>)
              : <div className="muted">{T.nadie}</div>}
        </div>
        <div>
          <b>{T.hoy}</b> <Info tip={T.hoyTip} /> {v.hoyTotal.temas > 0 && <span className="muted">· {T.hoyTotal(v.hoyTotal.temas, mb(v.hoyTotal.bytes))}</span>}
          {v.hoy.length ? v.hoy.map((s, i) => <div key={`${s.fecha}${i}`}><span className="muted">{hora(s.fecha)}</span> {s.tema} <span className="muted">· {mb(s.bytes)} MB</span></div>) : <div className="muted">{T.nada}</div>}
        </div>
        <span><Boton size="sm" variant="ghost" onClick={cargar}>{T.actualizar}</Boton></span>
      </div>}
    </details>
  )
}
