// Qué servicios de internet usa cada búsqueda, según las claves que hay y si Deezer está prendido. Sale de acá lo que
// `Jobs` necesita para la fila (`uses`): antes cada pantalla lo escribía a mano, y estaba incompleto o de más (las tapas decían
// usar Discogs y esperaban a una búsqueda de géneros sin necesidad). tests/motor-servicios.test.ts corre cada búsqueda con
// internet simulado y controla que esta lista sea lo que de verdad se pide.
import type { Servicio } from './ritmo'

/** Las búsquedas largas en internet, con el nombre de su proceso (core/jobs.ts). */
export type Busqueda = 'names' | 'genres' | 'albums' | 'covers' | 'mb' | 'isrc-deezer'
/** Qué claves hay y si Deezer está prendido (prendido de fábrica). */
export interface Claves { discogs?: boolean; acoustid?: boolean; audd?: boolean; deezer?: boolean }

export function serviciosDe(b: Busqueda, k: Claves = {}): Servicio[] {
  const deezer = k.deezer !== false
  const si = (cond: boolean | undefined, s: Servicio): Servicio[] => (cond ? [s] : [])
  switch (b) {
    case 'names': return ['MusicBrainz', ...si(deezer, 'Deezer'), ...si(k.discogs, 'Discogs'), ...si(k.acoustid, 'AcoustID'), ...si(k.audd, 'AudD')]
    case 'genres': return si(k.discogs, 'Discogs')
    case 'albums': return ['MusicBrainz', ...si(deezer, 'Deezer'), ...si(k.discogs, 'Discogs')]
    // MusicBrainz: la edición de un disco que Discos todavía no buscó
    // Deezer e iTunes ya no: sus condiciones no dejan poner sus tapas en tus temas (13/12/2026, core/covers.ts)
    case 'covers': return ['MusicBrainz', 'Cover Art Archive']
    // Deezer: confirma el código de grabación que MusicBrainz no conoce (mb-codigo.ts). AcoustID: el disco y el año, por el sonido
    case 'mb': return ['MusicBrainz', ...si(deezer, 'Deezer'), ...si(k.acoustid, 'AcoustID')]
    case 'isrc-deezer': return ['Deezer']
  }
}

/**
 * Los servicios con un tope estricto para todo el programa (MusicBrainz, un pedido por segundo; Discogs, 60 por minuto). El
 * ritmo ya lo cuida la fila de cada servicio (online/ritmo.ts): dos búsquedas a la vez no se pasan. Pero irían las dos a mitad
 * de velocidad, así que la que llega segunda espera en fila a la vista (core/jobs.ts) y arranca cuando termina la primera.
 */
export const CON_TOPE: Servicio[] = ['MusicBrainz', 'Discogs']
/** Lo que se le pasa a `Jobs.run` para esa búsqueda. */
export const enFila = (b: Busqueda, k: Claves = {}): { uses: string[] } => ({ uses: serviciosDe(b, k).filter((s) => CON_TOPE.includes(s)) })
