// Las copias mejores que llegaron, en la Bandeja y en Sonido: una sola lista (la de lo que vas a aplicar, tipo 'reemplazo') y una sola
// manera de cambiarlas. `useMejores` dice cuáles hay y cuáles están tildadas; `VentanaMejores` muestra qué se cambia y pide el sí. Aplica
// el Aplicar de siempre (core/sonido-reemplazos.ts): la tuya va a la papelera, queda en el Historial y se deshace.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApplyResult, MejoresLlegadas, PendingChange, Visto } from '@paila/shared/types'
import { Boton, Cargando, Rico, Ventana } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'
import { vistosDe } from './aplicarOpciones'
import { ConfirmarBoton, type ResultadoTanda } from './Confirmar'
import { TemaFicha } from './ficha'
import { useAlCambiarCambios } from './hooks/useChanges'
import { useTope } from './ListaLarga'
import { avisarError, toast } from './toast'

export const T = textos({
  boton: { es: (k: number) => (k === 0 ? 'Cambiarlas…' : k === 1 ? 'Cambiar la tuya…' : `Cambiar las ${num(k)}…`), en: (k: number) => (k === 0 ? 'Replace them…' : k === 1 ? 'Replace yours…' : `Replace all ${num(k)}…`) },
  botonTip: { es: 'Primero ves cuáles. Nada se cambia hasta que confirmes', en: 'First you see which ones. Nothing changes until you confirm' },
  titulo: { es: 'Cambiar por las que llegaron', en: 'Replace with the ones that arrived' },
  desc: {
    es: 'Todavía no se tocó nada. La tuya va a la **Papelera** y la nueva toma su lugar, con tus tags, tu tapa y tu nombre. Sigue en tus playlists.',
    en: 'Nothing has been touched yet. Yours goes to the **Trash** and the new one takes its place, with your tags, your cover and your name. It stays in your playlists.',
  },
  armando: { es: 'Mirando cuáles…', en: 'Checking which ones…' },
  nada: { es: 'No hay ninguna tildada para cambiar.', en: 'None is ticked to be replaced.' },
  cambiar: { es: (k: number) => `Cambiar ${cant(k, 'tema', 'temas')}`, en: (k: number) => `Replace ${cant(k, 'track', 'tracks')}` },
  preg: { es: (k: number) => `¿Cambiar ${cant(k, 'tema', 'temas')} por la copia que llegó?`, en: (k: number) => `Replace ${cant(k, 'track', 'tracks')} with the copy that arrived?` },
  cambiando: { es: 'Cambiando…', en: 'Replacing…' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  hecho: { es: (k: number) => (k === 1 ? '1 tema cambiado por la copia mejor.' : `${num(k)} temas cambiados por su copia mejor.`), en: (k: number) => `${cant(k, 'track', 'tracks')} replaced with the better copy.` },
})

/** Qué copias mejores hay y cuáles van. `clave`: cambia cuando cambia lo que llegó (vacía: no hay ninguna y no se pide nada). */
export function useMejores(clave: string, onStaged: () => void, alCambiar: () => void) {
  const [m, setM] = useState<MejoresLlegadas | null>(null)
  const avisa = useRef(onStaged); avisa.current = onStaged
  // pedirlas también las propone, y por eso se avisa a la barra de arriba; el aviso propio, de vuelta, no cuenta (si no, no pararía nunca)
  const mio = useRef(0)
  const poner = useCallback((x: MejoresLlegadas) => { setM(x); mio.current = Date.now(); avisa.current() }, [])
  // si se fue la última (se cambió, se ignoró), se pide una vez más: así también sale de lo que vas a aplicar
  const habia = useRef(false)
  useEffect(() => {
    let ok = true
    const pedir = !!clave || habia.current
    habia.current = !!clave
    if (pedir) window.paila.mejoresLlegadas().then((x) => { if (ok) poner(x) }, avisarError); else setM(null)
    return () => { ok = false }
  }, [clave, poner])
  useAlCambiarCambios(() => { if (Date.now() - mio.current < 3000) { mio.current = 0; return } if (clave) { window.paila.mejoresLlegadas().then(setM, () => {}); alCambiar() } })
  const tildar = (ids: number[], on: boolean) => void window.paila.tildarMejores(ids, on).then(poner, avisarError)
  return { mejores: m, tildar }
}

/** Lo que se va a cambiar, para confirmarlo. `solo`: solo esos temas tuyos (la Bandeja con la carpeta de una lista). */
export function VentanaMejores({ solo, onApply, onClose, onDone }: { solo?: number[]; onApply: (vistos: Visto[]) => Promise<ApplyResult | string>; onClose: () => void; onDone: (r: ResultadoTanda) => void }) {
  const [van, setVan] = useState<PendingChange[] | null>(null)
  const [busy, setBusy] = useState(false)
  const { tope, Mas } = useTope()
  const clave = solo?.join(), cerrar = useRef(onClose); cerrar.current = onClose
  const pedir = useCallback(async () => {
    const quiero = clave == null ? null : new Set(clave.split(',').map(Number))
    setVan((await window.paila.pendingChanges()).filter((c) => c.field === 'reemplazo' && !c.error && (!quiero || quiero.has(c.fileId))))
  }, [clave])
  useEffect(() => { pedir().catch((e) => { avisarError(e); cerrar.current() }) }, [pedir])
  const aplicar = async () => {
    if (!van || busy) return
    setBusy(true)
    // cada renglón va con la huella de lo que se ve acá: lo que cambió mientras tanto no se toca y se dice cuál (core/lista-vista.ts)
    const x = await onApply(vistosDe(van))
    if (typeof x !== 'string') { onDone({ hechos: T.hecho(x.applied), fallados: x.failed, ...(x.applied ? { deshacer: 'historial' } : {}) }); return }
    toast(x, 'error'); setBusy(false); void pedir().catch(avisarError)
  }
  return (
    <Ventana onClose={onClose} busy={busy} className="rep-modal">
      <h2>{T.titulo}</h2>
      <p className="muted small"><Rico texto={T.desc} /></p>
      {!van ? <Cargando>{T.armando}</Cargando> : (<>
        {!van.length && <p className="muted small">{T.nada}</p>}
        <div className="box-list">
          {van.slice(0, tope).map((c) => <div key={c.id} className="box-row small bj-cambio"><TemaFicha id={c.fileId} title={c.rel}><b>{c.rel.split('/').pop()}</b></TemaFicha><span className="muted">{c.after?.replace(/^[^:(]+: /, '')}</span></div>)}
        </div>
        <Mas total={van.length} />
        <div className="modal-pie">
          <ConfirmarBoton disabled={busy || !van.length} onSi={aplicar} deshacer="historial" pregunta={T.preg(van.length)}>{busy ? T.cambiando : T.cambiar(van.length)}</ConfirmarBoton>
          <Boton variant="ghost" disabled={busy} onClick={onClose}>{T.cerrar}</Boton>
        </div>
      </>)}
    </Ventana>
  )
}
