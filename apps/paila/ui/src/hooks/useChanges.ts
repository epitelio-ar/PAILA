// Cambios pendientes en la interfaz: lo que está por escribirse, lo último que hizo PAILA (para deshacerlo) y armar cambios nuevos.
// La lista se relee sola cada vez que Ordenar termina de rearmarse de fondo ('ordenar:listo'), en cualquier pantalla: así la barra
// de arriba no queda mostrando una lista vieja (revisión de la junta, N1).
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApplyResult, EditableField, HistoryEntry, PendingChange, Visto } from '@paila/shared/types'
import { toast } from '../toast'
import { bytes } from '../format'
import { loUltimoDe } from '../loUltimo'
import { cant, textos } from '@paila/shared/idioma'

const T = textos({
  restos: {
    es: (a: number, c: number, b: string) => `En ${cant(c, 'carpeta vieja', 'carpetas viejas')} ${a === 1 ? 'quedó 1 archivo que arma Windows solo' : `quedaron ${cant(a, 'archivo', 'archivos')} que arma Windows solo`} (${b}): ${a === 1 ? 'se sumó' : 'se sumaron'} a lo que vas a aplicar, para la papelera. Si ${a === 1 ? 'lo querés conservar, sacalo' : 'los querés conservar, sacalos'} de la lista.`,
    en: (a: number, c: number, b: string) => `${a === 1 ? '1 file Windows makes on its own was' : `${cant(a, 'file', 'files')} Windows makes on its own were`} left in ${cant(c, 'old folder', 'old folders')} (${b}): ${a === 1 ? "it's" : "they're"} now in what you're going to apply, for the trash. To keep ${a === 1 ? 'it, take it' : 'them, take them'} off the list.`,
  },
  // se apretó Descartar sobre una lista que ya había cambiado por atrás: lo que cambió no se descarta (core/lista-vista.ts)
  cambiaron: {
    es: (k: number) => `${cant(k, 'cambio no se descartó', 'cambios no se descartaron')} porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.`,
    en: (k: number) => `${cant(k, "change wasn't discarded", "changes weren't discarded")} because the list changed since you saw it. It's up to date now: look at it again.`,
  },
  restosSinTildar: {
    es: (k: number) => `${k === 1 ? 'Quedó otro archivo' : `Quedaron otros ${k} archivos`} en las carpetas viejas (videos, PDF, listas…): ${k === 1 ? 'está' : 'están'} en la lista sin tildar, para que ${k === 1 ? 'lo mires' : 'los mires'} antes.`,
    en: (k: number) => `${k === 1 ? 'Another file was' : `Another ${k} files were`} left in the old folders (videos, PDFs, lists…): ${k === 1 ? "it's" : "they're"} on the list, not ticked, so you can look first.`,
  },
})

const CAMBIOS = 'paila:cambios'
/**
 * Cuando cambian los Cambios pendientes (se propuso, se aplicó, se descartó o se deshizo algo): para que una pantalla que propone
 * vuelva a pedir su lista. Antes, después de aplicar seguía ofreciendo "Proponer 2 cambios" con lo ya aplicado (el autor, 01/11).
 * `alPasar`: el aviso es porque cambiaste de pantalla, no porque haya cambiado algo.
 */
export function useAlCambiarCambios(f: (alPasar: boolean) => void) {
  const ref = useRef(f); ref.current = f
  useEffect(() => { const h = (e: Event) => ref.current((e as CustomEvent).detail === 'pasar'); window.addEventListener(CAMBIOS, h); return () => window.removeEventListener(CAMBIOS, h) }, [])
}

/** `afterApply`: lo que hay que recargar después de aplicar o deshacer (la tabla). */
export function useChanges(afterApply: () => Promise<void>) {
  const [pending, setPending] = useState<PendingChange[]>([])
  // lo último del Historial, de cualquier tipo (tags, papelera, carpetas, reemplazos…): el "Deshacer lo último" de arriba.
  // Antes era solo la última tanda de tags, y después de mandar mil duplicados a la papelera seguía ofreciendo deshacer una tapa de ayer.
  const [ultimo, setUltimo] = useState<HistoryEntry | null>(null)

  // el último Aplicar que borró algo para siempre: su «Vaciar papelera» no tapa el Deshacer de lo demás (loUltimo.ts)
  const borro = useRef<number | null>(null)
  const visto = useRef({ at: 0, n: -1 })
  /**
   * `de`: al cambiar de pantalla o al proponer algo. Armar el Historial entero para saber lo último tarda 0,1–0,5 s en el proceso
   * principal (medido el 08/12, con el análisis escribiendo en la base), y proponer no suma nada al Historial (cada tilde de Ordenar
   * lo rearmaba): ahí se pide solo si bajó lo pendiente (se aplicó algo) o pasó medio minuto. Aplicar, deshacer y la papelera, siempre.
   */
  const loadChanges = useCallback(async (de?: 'pasar' | 'proponer') => {
    const p = await window.paila.pendingChanges()
    setPending(p)
    const v = visto.current
    visto.current = { ...v, n: p.length }
    if (de == null || p.length < v.n || Date.now() - v.at > 30_000) {
      visto.current = { at: Date.now(), n: p.length }
      setUltimo(loUltimoDe(await window.paila.history(), borro.current))
    }
    // las pantallas que proponen se enteran (alCambiarCambios): lo propuesto, aplicado o descartado sale de su lista solo
    window.dispatchEvent(new CustomEvent(CAMBIOS, { detail: de }))
  }, [])
  const stage = useCallback(async (ids: number[], field: EditableField, value: string | null) => {
    // si no se pudo armar (un archivo al que no se le escriben tags), se avisa: antes el campo volvía a lo de antes sin decir nada
    try { setPending(await window.paila.stageChange(ids, field, value)) } catch (e) { toast((e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), 'error') }
  }, [])
  /**
   * «Descartar todo» y «Sacarlos» de la lista de arriba. Avisa a las pantallas: sin el aviso, Arreglar nombres quedaba en «0 cambios»
   * y Ordenar con la lista vieja hasta salir y volver a entrar (auditoría del 09/12).
   */
  const descartar = useCallback(async (vistos: Visto[]) => {
    const r = await window.paila.discardChanges(vistos)
    setPending(r.pendientes); window.dispatchEvent(new Event(CAMBIOS))
    if (r.cambiaron) toast(T.cambiaron(r.cambiaron), 'info')
  }, [])
  /** Corre aplicar o deshacer y devuelve el resultado, o el mensaje de error en castellano. */
  const asResult = async <R,>(fn: () => Promise<R>): Promise<R | string> => {
    try {
      const r = await fn()
      const a = r as ApplyResult | null
      if (a?.borrado?.deleted) borro.current = a.batchId
      await Promise.all([loadChanges(), afterApply()])
      // al mover, lo que no es música y quedó en las carpetas viejas se sumó a la lista (V55): se avisa
      const restos = a?.restos
      if (restos?.archivos) toast(T.restos(restos.archivos, restos.carpetas, bytes(restos.bytes)))
      if (restos?.sinTildar) toast(T.restosSinTildar(restos.sinTildar))
      return r
    } catch (e) {
      await loadChanges().catch(() => {}) // si se cortó a mitad, lo que alcanzó a hacerse ya no está en la lista
      return (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
    }
  }

  useEffect(() => { loadChanges() }, [loadChanges])
  // lo que va a la papelera o vuelve de ella también es una tanda nueva del Historial (papelera.ts avisa con este evento)
  useEffect(() => { const f = () => { void loadChanges() }; window.addEventListener('paila:papelera', f); return () => window.removeEventListener('paila:papelera', f) }, [loadChanges])

  // Ordenar terminó de rearmar su lista de fondo (sus carpetas, la vuelta de internet): la lista se relee esté en la pantalla que esté.
  // Antes solo lo escuchaba la pantalla Ordenar, y en las demás la barra seguía con la lista vieja: sus números podían ser ya de otra cosa
  useEffect(() => window.paila.onRevisionLista(() => { void loadChanges('proponer') }), [loadChanges])

  /** Para `onStaged` de las pantallas que proponen. */
  const alProponer = useCallback(() => loadChanges('proponer'), [loadChanges])
  return { pending, setPending, ultimo, loadChanges, alProponer, stage, descartar, asResult }
}
