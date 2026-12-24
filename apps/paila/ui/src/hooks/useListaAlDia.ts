// Una lista que sale de la base se vuelve a pedir sola cuando algo la cambió por atrás: se aplicó, se descartó o se deshizo algo, o la
// Bandeja terminó de revisar un archivo. «Mejorar calidad» no lo hacía y quedaba como estaba al entrar (E206). Varios avisos juntos
// (la Bandeja manda uno por archivo) son un solo pedido.
import { useCallback, useEffect, useRef } from 'react'
import type { InboxWatchState } from '@paila/shared/types'
import { useAlCambiarCambios } from './useChanges'

export const ESPERA_MS = 1000

/** Junta los avisos: corre `f` una vez, `ms` después del último, pero sin hacer esperar más de 5 veces eso si no paran de llegar. */
export function juntar(f: () => void, ms = ESPERA_MS): { avisar: () => void; parar: () => void } {
  let t: ReturnType<typeof setTimeout> | null = null, primero = 0
  const correr = () => { t = null; f() }
  return {
    avisar() {
      const ahora = Date.now()
      if (t) clearTimeout(t); else primero = ahora
      t = setTimeout(correr, Math.max(0, Math.min(ms, primero + ms * 5 - ahora)))
    },
    parar() { if (t) clearTimeout(t); t = null },
  }
}

/** ¿Lo que cuenta la Bandeja cambia la lista? Solo si terminó de revisar uno más o reemplazó sola: avisa también a cada paso. */
export const cambioLaBandeja = (antes: InboxWatchState | null, s: InboxWatchState): boolean => !antes || antes.processed !== s.processed || antes.autoHechos !== s.autoHechos

/**
 * Los pedidos de una lista, en orden. De varios vale solo el último: si el primero contesta después, su respuesta vieja pisaba a la nueva.
 * Y mientras se guarda un cambio tuyo (`cambiar`), que ya se ve en pantalla, no se pide: vendría sin él. Se pide después, si hizo falta.
 */
export function pedidosEnOrden() {
  let n = 0, enCamino = 0, cambiando = 0, repetir = false
  return {
    /** Null si esa respuesta ya no vale. */
    async pedir<T>(f: () => Promise<T>): Promise<{ lista: T } | null> {
      if (cambiando) { repetir = true; return null }
      const k = ++n
      enCamino++
      try { const lista = await f(); return k === n ? { lista } : null } catch (e) { if (k === n) throw e; return null } finally { enCamino-- }
    },
    /** Guarda el cambio. True si después hay que pedir la lista: la estaban pidiendo, o no se pudo guardar. */
    async cambiar(guardar: () => Promise<unknown>, fallo: (e: unknown) => void): Promise<boolean> {
      if (enCamino) { n++; repetir = true }
      cambiando++
      try { await guardar() } catch (e) { repetir = true; fallo(e) } finally { cambiando-- }
      const r = repetir && !cambiando
      if (r) repetir = false
      return r
    },
  }
}

export function useListaAlDia(pedir: () => void) {
  const ref = useRef(pedir); ref.current = pedir
  const j = useRef<ReturnType<typeof juntar> | null>(null)
  j.current ??= juntar(() => ref.current())
  const avisar = useCallback(() => j.current!.avisar(), [])
  const antes = useRef<InboxWatchState | null>(null)
  // al entrar a una pantalla la barra de arriba avisa siempre, y la lista se está pidiendo en ese momento: ese aviso no la pide otra vez
  useAlCambiarCambios((alPasar) => { if (!alPasar) avisar() })
  useEffect(() => window.paila.onInboxUpdate((s) => { if (cambioLaBandeja(antes.current, s)) avisar(); antes.current = s }), [avisar])
  useEffect(() => () => j.current?.parar(), [])
}
