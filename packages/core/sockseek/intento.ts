// NAPIA: cada intento de bajar un tema, como lo cuenta sockseek 3.1.0-napia.5 (13/12; elegir.patch): download_start trae los
// primeros 20 resultados que tenía el tema para elegir (`candidates`, con lo que anuncia cada uno) y cada intento que falla
// llega como download_failed (de quién y por qué: no se pudo conectar, lo rechazó, se cortó). Progress (progress.ts) los pasa a
// quien escuche (`alEvento`): la memoria de servicio (fama.ts) y las notas de cada elección (apuntes.ts). Puro.
import type { Anuncio, TrackProgress } from '@paila/shared/napia'
import { anuncioDe } from './anuncio'

/** Un resultado de la búsqueda de un tema: de quién, cómo se llama allá y lo que anuncia (download_start, `candidates`). */
export interface Candidato { usuario: string; archivo: string; anuncio: Anuncio }

/** Lo que pasa con cada intento de bajar un tema, para quien escuche (Progress.alEvento). */
export type EventoIntento =
  /** Empieza a bajar de un usuario; `candidatos`: los primeros resultados que tenía para elegir (null: un sockseek más viejo). */
  | { tipo: 'inicio'; tema: TrackProgress; usuario: string; archivo: string; anuncio: Anuncio; candidatos: Candidato[] | null }
  /**
   * Un intento que falló. `error`: el tipo de error de Soulseek.NET; `intento` y `maxIntentos`: si son más de 1, sockseek reintentó
   * porque se había cortado la conexión con el servidor (eso no es culpa del otro usuario).
   */
  | { tipo: 'fallo'; tema: TrackProgress; usuario: string; archivo: string; error: string; mensaje: string; intento: number; maxIntentos: number }
  /** El tema terminó (bajado, no se pudo, cancelado…). */
  | { tipo: 'fin'; tema: TrackProgress }

/** Qué fue un intento fallido: no se pudo conectar, el otro lo rechazó (cola llena, no compartido, bloqueado) u otra cosa. */
export type FalloIntento = 'sinConexion' | 'rechazo' | 'otro'
export function falloDe(error: string, mensaje: string): FalloIntento {
  const t = `${error} ${mensaje}`
  if (/rejected|reject|queue.*full|too many|not shared|file not shared|banned|denied|not allowed/i.test(t)) return 'rechazo'
  if (/ConnectionException|failed to establish|timed? ?out|connection (refused|reset|failed)|unable to connect|unreachable|offline/i.test(t)) return 'sinConexion'
  return 'otro'
}

/** Los resultados de download_start (null: un sockseek más viejo, que no los manda). */
export function candidatosDe(d: Record<string, unknown>): Candidato[] | null {
  if (!Array.isArray(d.candidates)) return null
  return (d.candidates as Record<string, unknown>[]).filter((c) => c && typeof c.username === 'string' && typeof c.filename === 'string')
    .map((c) => ({ usuario: c.username as string, archivo: c.filename as string, anuncio: anuncioDe(c) }))
}

/** El evento de un download_failed (null si no dice de quién). */
export function falloDeDatos(tema: TrackProgress, d: Record<string, unknown>): EventoIntento | null {
  if (typeof d.username !== 'string') return null
  const n = (v: unknown, x: number) => (typeof v === 'number' && Number.isFinite(v) ? v : x)
  return { tipo: 'fallo', tema, usuario: d.username, archivo: typeof d.filename === 'string' ? d.filename : '', error: String(d.error ?? ''), mensaje: String(d.message ?? ''), intento: n(d.attempt, 1), maxIntentos: n(d.maxAttempts, 1) }
}
