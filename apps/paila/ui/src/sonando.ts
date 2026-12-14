// Lo que suena en el reproductor de abajo, a la vista de las otras pantallas (la línea que avanza sobre el espectrograma de la ficha)
// y el pedido de saltar a un segundo. El reproductor publica; quien necesita lo lee con `useSonando` / `useSuena`.
import { useEffect, useSyncExternalStore } from 'react'

export interface Sonando { id: number | null; segundo: number; total: number }
let est: Sonando = { id: null, segundo: 0, total: 0 }
let saltador: ((segundo: number) => void) | null = null
const oyentes = new Set<() => void>()
const suscribir = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }

/** El reproductor avisa qué tema suena, en qué segundo y cuánto dura; `saltar` mueve el audio a un segundo. */
export function publicarSonando(id: number | null, segundo: number, total: number, saltar: (segundo: number) => void) {
  saltador = saltar
  if (est.id === id && est.segundo === segundo && est.total === total) return
  est = { id, segundo, total }
  for (const f of [...oyentes]) f()
}

/** Lo que suena ahora (cambia unas veces por segundo: usarlo solo en un componente chico). */
export const useSonando = (): Sonando => useSyncExternalStore(suscribir, () => est)
/** ¿Suena justo este tema? (solo cambia al empezar o dejar de sonar). */
export const useSuena = (id: number): boolean => useSyncExternalStore(suscribir, () => est.id === id)
/** Salta al segundo pedido si el tema que suena es `id`; devuelve si lo hizo. */
export function saltarSi(id: number, segundo: number): boolean { if (est.id !== id || !saltador) return false; saltador(segundo); return true }

/** Lo usa el reproductor: publica lo que suena cada vez que cambia. `motor` da el elemento de audio (o mpv) para poder saltar. */
export function usePublicarSonando(id: number | null, segundo: number, total: number, motor: () => { currentTime: number } | null) {
  useEffect(() => { publicarSonando(id, segundo, total, (s) => { const a = motor(); if (a) a.currentTime = s }) }, [id, segundo, total]) // eslint-disable-line react-hooks/exhaustive-deps
}
