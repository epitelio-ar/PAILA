// El avance de una búsqueda en internet fuente por fuente, como lo muestra el panel (JobFuente, ui/src/jobs.tsx): cada
// servicio va a su ritmo, y el que tiene una regla que lo frena la explica. Lo usan "Buscar nombres oficiales"
// (electron/ipc/online.ts) y "Buscar géneros" (electron/ipc/genres.ts).
import type { JobFuente } from '@paila/shared/types'
import type { Carril } from './motor'
import { textos } from '@paila/shared/idioma'
import { ritmoDe } from '@paila/shared/ritmo-fuentes'

// por qué una fuente va más lento que las otras (se ve en su ⓘ, mientras busca)
const REGLA = textos({
  musicbrainz: {
    es: 'MusicBrainz es gratis y lo sostiene una fundación. Pide que cada programa le haga un solo pedido por segundo, y cuando le pregunta mucha gente a la vez contesta «esperá un segundo». PAILA le hace caso: por eso va más lento que las otras fuentes. Para que no se haga largo, le pregunta varios temas en cada pedido y nada de lo que las otras ya resolvieron.',
    en: 'MusicBrainz is free and run by a foundation. It asks every program to make a single request per second, and when many people ask at once it answers "wait a second". PAILA does as it asks: that is why it goes slower than the other sources. To keep the wait short, it asks about several tracks in each request and nothing the other sources already settled.',
  },
  discogs: {
    es: 'Discogs deja hacer 60 pedidos por minuto: va a un tema por segundo.',
    en: 'Discogs allows 60 requests per minute: it goes at one track per second.',
  },
})

const NOMBRE: Record<string, string> = { musicbrainz: 'MusicBrainz', deezer: 'Deezer', discogs: 'Discogs', acoustid: 'AcoustID', audd: 'AudD' }
const ORDEN = Object.keys(NOMBRE)

/** Lo que va de cada fuente (las que no tienen nada para preguntar no se muestran), siempre en el mismo orden. */
export function fuentesDe(porFuente: Partial<Record<string, { done: number; total: number; stopped?: string; sobran?: number } | undefined>>): JobFuente[] {
  const out: JobFuente[] = []
  for (const s of ORDEN) {
    const v = porFuente[s]
    if (!v || (!v.total && !v.stopped)) continue
    const regla = s === 'musicbrainz' ? REGLA.musicbrainz : s === 'discogs' ? REGLA.discogs : undefined
    const ritmo = s === 'musicbrainz' || s === 'discogs' ? ritmoDe(s) : null // las que tienen una regla; las demás, lo medido (ui/src/jobs.tsx)
    out.push({ nombre: NOMBRE[s], done: v.done, total: v.total, ...(regla ? { regla } : {}), ...(ritmo ? { ritmo } : {}), ...(v.stopped ? { cortada: v.stopped } : {}), ...(v.sobran ? { sobran: v.sobran } : {}) })
  }
  return out
}

/**
 * El avance de cualquier búsqueda en internet, como lo avisa mientras corre: una sola forma para todas (nombres, géneros,
 * Discos, tapas, Completar desde internet, los ISRC de una lista). `bySource`: las que preguntan a varias fuentes a la vez.
 */
export interface Avance {
  done: number; total: number; current: string
  /** Temas (o discos) con algo encontrado. */
  found: number
  errors?: number
  bySource?: Partial<Record<string, Carril>>
}
/** Lo que se le manda al panel del proceso (core/jobs.ts, `update`). */
export function aPanel(p: Avance): { done: number; total: number; current: string; found: number; errors?: number; fuentes?: JobFuente[] } {
  return { done: p.done, total: p.total, current: p.current, found: p.found, ...(p.errors != null ? { errors: p.errors } : {}), ...(p.bySource ? { fuentes: fuentesDe(p.bySource) } : {}) }
}
