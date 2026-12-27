// ¿La grabación que contestó internet es la de este tema? El único filtro de título, artista y duración de «Disco, año y pista»:
// lo usan el camino por el sonido (sonido-mb.ts, las grabaciones de la huella) y el camino por el código de grabación (mb-codigo.ts,
// lo que MusicBrainz y Deezer dicen de un ISRC). Un código puede estar mal puesto o repetido, y una huella puede juntar canciones
// distintas: sin pasar por acá, nada de eso se usa. Puro.
import { comoSeLlama } from './mb-pista'
import { mismoArtista } from './mismo-artista'

/** Cuántos segundos puede durar distinto una grabación y seguir siendo la del archivo: la vara de los otros lectores (official.ts, trackid-nombres.ts). */
export const DURA_PARECIDO_S = 7

export interface TemaAComparar { title: string | null; artist: string | null; duration: number | null }
/** `artist`: el crédito con sus separadores («A feat. B») o pegado; `length`: segundos, null si no se sabe. */
export interface GrabacionAComparar { title: string | null | undefined; artist: string | null | undefined; length: number | null | undefined }

/** Cuánto dura distinto que el archivo. De la que no se sabe cuánto dura no se puede decir nada: Infinity (pasa, y va al final). */
export const lejos = (g: Pick<GrabacionAComparar, 'length'>, tema?: Pick<TemaAComparar, 'duration'>) => (g.length && tema?.duration ? Math.abs(g.length - tema.duration) : Infinity)

/** Es de su artista (mismo-artista.ts; sin artista en el tema, no) y dura parecido (±7 s; si no se sabe cuánto dura, pasa). */
export const artistaYDuracion = (tema: TemaAComparar | undefined, g: GrabacionAComparar) =>
  mismoArtista(tema?.artist, g.artist) && (lejos(g, tema) === Infinity || lejos(g, tema) <= DURA_PARECIDO_S)

/**
 * 'otro': no es este tema (otro nombre, otro artista u otra duración). 'parecido': puede ser otra versión («Tema» / «Tema (Remix)»):
 * lo que salga de ella va sin tildar. 'igual': se llama igual, es de su artista y dura lo mismo.
 */
export function mismaGrabacion(tema: TemaAComparar, g: GrabacionAComparar): 'igual' | 'parecido' | 'otro' {
  const nombre = comoSeLlama(tema.title, g.title)
  return nombre === 'otro' || !artistaYDuracion(tema, g) ? 'otro' : nombre
}
