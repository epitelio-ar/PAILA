// Escuchar lo que llegó a la Bandeja sin sumarlo a tu música: un solo reproductor para toda la pantalla. Con el mismo tema, pasar de la
// tuya a la nueva sigue en el mismo segundo. Mientras suena, el reproductor de abajo queda en pausa, y al revés. Test: tests/bandeja-pantalla.test.tsx.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cargarAudio } from './audioCambio'
import { alPedirPausa, pausarReproductor } from './pausarReproductor'
import { avisarError, toast } from './toast'
import { T } from './Inbox.textos'

export type Lado = 'tuya' | 'nueva'
/** Lo que se escucha: el archivo que llegó y, si se parece a uno tuyo, su número. */
export interface ParaOir { path: string; tuyo?: number | null; /** Varias copias del mismo tema (Arreglar, repetidos): pasar de una a otra sigue en el mismo segundo. */ grupo?: string }
export interface Escucha {
  /** Qué suena ahora. */
  suena: { path: string; lado: Lado } | null
  /** El botón ▶ de una fila: suena, o pausa si ya sonaba. */
  tocar: (x: ParaOir, lado?: Lado) => void
  /** Se eligió el otro lado: si esa fila estaba sonando, sigue con el otro archivo en el mismo segundo. */
  alCambiarLado: (x: ParaOir, lado: Lado) => void
  /** Varios seguidos (un disco), y pausa si sonaba alguno de esos. */
  tocarSeguido: (paths: string[]) => void
  audio: ReactNode
}

export function useEscucha(): Escucha {
  const ref = useRef<HTMLAudioElement>(null)
  const [suena, setSuena] = useState<Escucha['suena']>(null)
  const ahora = useRef(suena); ahora.current = suena
  const puesto = useRef<(ParaOir & { lado: Lado }) | null>(null), cola = useRef<string[]>([]), pedido = useRef(0), mio = useRef(false)
  const parar = useCallback(() => { pedido.current++; ref.current?.pause(); setSuena(null) }, [])

  const poner = useCallback(async (x: ParaOir, lado: Lado, desde: number) => {
    const yo = ++pedido.current
    setSuena({ path: x.path, lado })
    try {
      const url = lado === 'tuya' && x.tuyo != null ? await window.paila.audioUrl(x.tuyo) : await window.paila.escucharLlegada(x.path)
      const a = ref.current
      if (!a || yo !== pedido.current) return // mientras tanto se tocó otro
      puesto.current = { ...x, lado }
      cargarAudio(a, url, desde)
      void a.play().catch(() => { /* lo dice onError, o se cambió antes de empezar */ })
    } catch (e) { if (yo === pedido.current) { setSuena(null); avisarError(e) } }
  }, [])
  const seguir = useCallback(() => { const p = cola.current.shift(); if (p) void poner({ path: p }, 'nueva', 0); else setSuena(null) }, [poner])

  const tocar = useCallback((x: ParaOir, lado: Lado = 'nueva') => {
    const a = ref.current, p = puesto.current, s = ahora.current
    cola.current = []
    if (s?.path === x.path && s.lado === lado) { parar(); return }
    if (a && p?.path === x.path && p.lado === lado && !a.ended && !a.error) { pedido.current++; setSuena({ path: x.path, lado }); void a.play().catch(() => {}); return }
    void poner(x, lado, p && (p.path === x.path || (x.grupo && p.grupo === x.grupo)) && a && !a.ended ? a.currentTime : 0)
  }, [parar, poner])
  const alCambiarLado = useCallback((x: ParaOir, lado: Lado) => { const s = ahora.current; if (s?.path === x.path && s.lado !== lado) tocar(x, lado) }, [tocar])
  const tocarSeguido = useCallback((paths: string[]) => {
    const s = ahora.current
    if (s && paths.includes(s.path)) { cola.current = []; parar(); return }
    cola.current = [...paths]; seguir()
  }, [parar, seguir])

  // empezó a sonar otra cosa (el reproductor de abajo, la comparación de las dos copias): esto se calla
  useEffect(() => {
    const otro = (e: Event) => { if (e.target !== ref.current) parar() }
    document.addEventListener('play', otro, true)
    const sin = alPedirPausa(() => { if (!mio.current) parar() })
    return () => { document.removeEventListener('play', otro, true); sin() }
  }, [parar])

  const audio = (
    <audio ref={ref} onEnded={seguir}
      onPlay={() => { mio.current = true; pausarReproductor(); mio.current = false }}
      onPause={() => { if (!ref.current?.ended) setSuena(null) }}
      onError={() => { if (ahora.current) { toast(T.noSeEscucha, 'error'); seguir() } }} />
  )
  return { suena, tocar, alCambiarLado, tocarSeguido, audio }
}
