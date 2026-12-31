// «Elegir cuál» (NAPIA, E185): abajo de un tema que alguien tiene, pero no como se pidió, las versiones que hay —formato, duración y en qué
// se diferencia de lo pedido— con «Bajar esta». Al abrirse pregunta en la red, por la misma fila y con el mismo ritmo que «Ver qué hay en la
// red» (core/sockseek/enlared.ts): mientras espera, lo dice. Lo usan Bajada.tsx (mientras baja la lista) y Termino.tsx (cuando terminó).
import { useEffect, useRef, useState } from 'react'
import { Boton } from '@paila/diseno'
import type { FaseRed } from '@paila/shared/buscar'
import type { TandaEstado } from '@paila/shared/napia'
import { duracionDe, enQueDifiere, formatoDe, type RespuestaVersiones, type Version } from '@paila/shared/napia-versiones'
import { textos } from '@paila/shared/idioma'

const T = textos({
  mirando: { es: 'Mirando qué versiones hay…', en: 'Looking at which versions there are…' },
  enUnMomento: { es: 'Miro en un momento: Soulseek deja hacer pocas búsquedas seguidas…', en: "I'll look in a moment: Soulseek allows few searches in a row…" },
  bajarEsta: { es: 'Bajar esta', en: 'Download this one' },
  turno: { es: 'hay gente esperando antes', en: 'others are waiting first' },
  ninguna: { es: 'Ahora no aparece ninguna. Cambia según quién esté conectado.', en: "None shows up right now. It changes with who's online." },
  deNuevo: { es: 'Mirar de nuevo', en: 'Look again' },
  ocupado: { es: 'Se puede mirar cuando termine de bajar la lista.', en: 'You can look when the list finishes downloading.' },
  sinRespuesta: { es: 'Soulseek no contestó.', en: "Soulseek didn't answer." },
  sinCuenta: { es: 'Falta la cuenta de Soulseek.', en: 'The Soulseek account is missing.' },
  noSePudo: { es: 'No se pudo elegir. Probá de nuevo.', en: "Couldn't pick it. Try again." },
})

interface Props {
  lista: string
  tema: { artist: string; title: string; duration: number | null; renglones?: number[] }
  /** Ya está en la tanda, primera en la fila. */
  onElegida: (t: TandaEstado) => void
  /** No se puede mirar ahora y nadie lo pidió (se abrió sola): se vuelve a cerrar. */
  alNoPoder?: () => void
}

export default function ElegirCual({ lista, tema, onElegida, alNoPoder }: Props) {
  const [r, setR] = useState<RespuestaVersiones | null>(null)
  const [fase, setFase] = useState<FaseRed | null>(null)
  const [error, setError] = useState(false)
  const texto = (tema.artist ? `${tema.artist} - ${tema.title}` : tema.title).trim().toLowerCase()
  const vivo = useRef(true)
  const mirar = (deNuevo = false) => {
    setR(null); setFase(null)
    void window.napia.versiones(tema, deNuevo).then((x) => { if (!vivo.current) return; if ('error' in x && x.error === 'ocupado' && alNoPoder) alNoPoder(); else setR(x) }, () => { if (vivo.current) setR({ error: 'sinRespuesta' }) })
  }
  useEffect(() => {
    vivo.current = true
    const soltar = window.napia.onRed((t, f) => { if (t.trim().toLowerCase() === texto) setFase(f) })
    mirar()
    return () => { vivo.current = false; soltar() }
  }, [texto]) // eslint-disable-line react-hooks/exhaustive-deps
  const elegir = (v: Version) => { setError(false); window.napia.elegirVersion(lista, { artist: tema.artist, title: tema.title, renglones: tema.renglones }, v.id).then(onElegida, () => setError(true)) }
  const otraVez = <button type="button" className="link" onClick={() => mirar(true)}>{T.deNuevo}</button>
  return (
    <div className="versiones" aria-live="polite">
      {!r && <p className="muted"><span className="spinner mini" aria-hidden /> {fase && fase.fase !== 'buscando' ? T.enUnMomento : T.mirando}</p>}
      {r && 'error' in r && <p className="muted">{r.error === 'ocupado' ? T.ocupado : r.error === 'sinCuenta' ? T.sinCuenta : T.sinRespuesta} {otraVez}</p>}
      {r && 'versiones' in r && !r.versiones.length && <p className="muted">{T.ninguna} {otraVez}</p>}
      {r && 'versiones' in r && r.versiones.map((v) => (
        <div key={v.id} className="version">
          <span><b>{formatoDe(v)}</b>{[duracionDe(v), enQueDifiere(v), v.conLugar ? null : T.turno].filter(Boolean).map((x) => ` · ${x}`)}</span>
          <Boton variant="ghost" size="sm" onClick={() => elegir(v)}>{T.bajarEsta}</Boton>
        </div>
      ))}
      {error && <p role="alert">{T.noSePudo}</p>}
    </div>
  )
}
