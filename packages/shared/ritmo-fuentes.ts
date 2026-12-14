// De qué depende cuánto tarda una búsqueda en internet: el ritmo de cada servicio, en una frase corta. Lo usan la franja «Nombres
// oficiales» cuando el tiempo es largo (ui/src/OfficialNames.tsx: «unos 20 min: Discogs deja 60 por minuto») y el detalle del panel
// mientras busca (core/online/avance.ts). MusicBrainz y Discogs tienen una regla (un pedido por segundo, 60 por minuto); Deezer y
// AcoustID van al ritmo que PAILA les pide (los segundos por búsqueda medidos el 11/12, core/official-run.ts `SEG`).
import { textos } from './idioma'

const RITMO = textos({
  musicbrainz: { es: 'MusicBrainz deja un pedido por segundo', en: 'MusicBrainz allows one request per second' },
  deezer: { es: 'Deezer va a unos 75 por minuto', en: 'Deezer goes at about 75 per minute' },
  discogs: { es: 'Discogs deja 60 por minuto', en: 'Discogs allows 60 per minute' },
  acoustid: { es: 'AcoustID va a unos 130 por minuto', en: 'AcoustID goes at about 130 per minute' },
})

export type FuenteConRitmo = keyof typeof RITMO
/** La frase del ritmo de esa fuente («Discogs deja 60 por minuto»); null si no es una de las que tienen. */
export const ritmoDe = (fuente: string): string | null => (Object.hasOwn(RITMO, fuente) ? RITMO[fuente as FuenteConRitmo] : null)

/** Desde cuántos minutos se dice de qué depende el tiempo (con menos, no hace falta explicar). */
export const LARGO_MIN = 5
