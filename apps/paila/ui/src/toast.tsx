// Avisos breves que aparecen en pantalla (listo, información, error): `toast()` los crea y `ToastHost` los muestra.
import { Icon } from './icons'
import { useEffect, useState } from 'react'
import { abrirDeNuevo, esNoAbrio } from '@paila/shared/napia-no-abrio'

export type ToastKind = 'ok' | 'info' | 'error'
/** `boton`: lo que se puede hacer desde el mismo aviso. */
export interface BotonDeAviso { texto: string; hacer: () => void }
export interface Toast { id: number; text: string; kind: ToastKind; boton?: BotonDeAviso }

const listeners = new Set<(t: Toast) => void>()
/** Los que llegan antes de que se muestre la pantalla principal (por ejemplo al abrir) esperan acá. */
const queued: Toast[] = []
let seq = 0

// si NAPIA no se abrió, el aviso deja abrirla de nuevo con la misma lista, venga de la pantalla que venga: los temas ya quedaron «pedido»
const paraReintentar = (text: string, kind: ToastKind): BotonDeAviso | undefined =>
  kind === 'error' && esNoAbrio(text) ? { texto: abrirDeNuevo(), hacer: () => { window.paila.traerNapia().catch(avisarError) } } : undefined

/** Muestra un cartelito arriba a la derecha, desde cualquier parte de la interfaz. */
export function toast(text: string, kind: ToastKind = 'ok') {
  const t: Toast = { id: ++seq, text, kind, boton: paraReintentar(text, kind) }
  if (!listeners.size) queued.push(t)
  listeners.forEach((l) => l(t))
}

/** Para el `.catch` de una carga: dice el error (sin el prefijo técnico de Electron). Sin esto, una carga que fallaba dejaba la pantalla vacía y callada. */
export const avisarError = (e: unknown) => toast(String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), 'error')

export function ToastHost() {
  const [items, setItems] = useState<Toast[]>([])
  useEffect(() => {
    const on = (t: Toast) => {
      // el mismo aviso dos veces no se apila (captura del autor, 24/10: dos "el aparato no está conectado" tapando la
      // pantalla): se queda uno y vuelve a contar el tiempo; y como mucho tres a la vez
      setItems((x) => x.some((y) => y.text === t.text && y.kind === t.kind) ? x.map((y) => (y.text === t.text && y.kind === t.kind ? t : y)) : [...x.slice(-2), t])
      setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), t.kind === 'error' ? 9000 : 5500)
    }
    listeners.add(on)
    queued.splice(0).forEach(on)
    return () => { listeners.delete(on) }
  }, [])
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))}>
          <span className="toast-ico"><Icon name={t.kind === 'ok' ? 'check' : t.kind === 'error' ? 'alert' : 'info'} size={14} /></span>
          <span>{t.text}{t.boton && <> <button className="link small" onClick={t.boton.hacer}>{t.boton.texto}</button></>}</span>
        </div>
      ))}
    </div>
  )
}
