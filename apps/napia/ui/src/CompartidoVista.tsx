// NAPIA, «Qué compartís y a quién» (nota del autor, 14/12/2026): solo lectura, con lo que sockseek informa (core/sockseek/
// compartido-vista.ts). Lo que sockseek no dice (quién se baja un tema y cuánto lleva) sale como «no disponible», sin inventar.
import { Boton, Info } from '@paila/diseno'
import type { VistaCompartido } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'

const T = textos({
  actualizar: { es: 'Actualizar', en: 'Refresh' },
  carpetas: { es: 'Carpetas que compartís', en: 'Folders you share' },
  ninguna: { es: 'Ninguna: no compartís nada.', en: 'None: you are not sharing anything.' },
  temas: { es: (x: number | null) => (x == null ? 'contando…' : cant(x, 'tema', 'temas')), en: (x: number | null) => (x == null ? 'counting…' : cant(x, 'track', 'tracks')) },
  ahora: { es: 'Se están bajando de vos ahora', en: 'Being downloaded from you now' },
  ahoraTip: {
    es: 'Son los temas en cola o subiendo, según el registro de sockseek. Él no dice quién se los baja ni cuánto lleva cada uno.',
    en: 'These are the tracks queued or uploading, according to sockseek’s log. It doesn’t say who is downloading them or how far along each one is.',
  },
  nadie: { es: 'Nadie, por ahora.', en: 'Nobody, for now.' },
  esperando: { es: (h: string) => `pedido a las ${h}, no empezó a subir`, en: (h: string) => `requested at ${h}, never started uploading` },
  esperandoTip: {
    es: 'Lo pidieron hace más de 20 minutos y no terminó: casi seguro no se mandó nada (quien lo pidió no se pudo conectar o se fue). Sockseek no avisa cuando un pedido se abandona.',
    en: 'It was requested more than 20 minutes ago and never finished: almost surely nothing was sent (whoever asked couldn’t connect or left). Sockseek doesn’t say when a request is abandoned.',
  },
  sinDato: { es: 'No disponible: la conexión no está prendida.', en: 'Not available: the connection is not on.' },
  hoy: { es: 'Lo que se llevaron hoy', en: 'What was taken today' },
  hoyTotal: { es: (n: number, mb: string) => `${cant(n, 'tema', 'temas')} (${mb} MB)`, en: (n: number, mb: string) => `${cant(n, 'track', 'tracks')} (${mb} MB)` },
  nada: { es: 'Todavía nada.', en: 'Nothing yet.' },
  hoyTip: { es: 'NAPIA anota solo la hora, el tema y el tamaño, nunca quién se lo bajó.', en: 'NAPIA only notes the time, the track and the size, never who downloaded it.' },
  noEsta: { es: '(la carpeta no está)', en: '(the folder is missing)' },
})

const hora = (f: number) => new Date(f).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const mb = (b: number) => (b / 1_048_576).toFixed(1)

/** `v`: lo que informa sockseek (lo carga la sección Compartir); se ve siempre, sin desplegar. */
export function CompartidoVista({ v, onActualizar }: { v: VistaCompartido | null; onActualizar: () => void }) {
  if (!v) return null
  return (
    <div className="compartido-vista small">
      {v.carpetas.length > 1 && <div>
        <b>{T.carpetas}</b>
        {v.carpetas.map((c) => <div key={c.ruta} className="ellipsis" title={c.ruta}>{c.ruta} · {T.temas(c.temas)} {!c.existe && <span className="muted">{T.noEsta}</span>}</div>)}
      </div>}
      <div>
        <b>{T.ahora}</b> <Info tip={T.ahoraTip} />
        {v.ahora == null ? <div className="muted">{T.sinDato}</div>
          : v.ahora.length ? v.ahora.map((a, i) => <div key={`${a.tema}${i}`} className="ellipsis">{a.tema}{a.esperando && a.desde != null && <span className="muted" title={T.esperandoTip}> · {T.esperando(hora(a.desde))}</span>}</div>)
            : <div className="muted">{T.nadie}</div>}
      </div>
      <div>
        <b>{T.hoy}</b> <Info tip={T.hoyTip} /> {v.hoyTotal.temas > 0 && <span className="muted">· {T.hoyTotal(v.hoyTotal.temas, mb(v.hoyTotal.bytes))}</span>}
        {v.hoy.length ? v.hoy.slice(0, 8).map((s, i) => <div key={`${s.fecha}${i}`} className="ellipsis"><span className="muted">{hora(s.fecha)}</span> {s.tema} <span className="muted">· {mb(s.bytes)} MB</span></div>) : <div className="muted">{T.nada}</div>}
      </div>
      <span><Boton size="sm" variant="ghost" onClick={onActualizar}>{T.actualizar}</Boton></span>
    </div>
  )
}
