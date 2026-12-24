// Las grabaciones de MusicBrainz que AcoustID reconoce por la huella acústica de un tema, para que Completar desde internet saque
// el disco y el año del sonido y no del nombre (el autor, 05/12). Usa lo que ya respondió AcoustID (caché `acoustid`, la misma de
// Buscar nombres oficiales); si no está, o es de antes de que se guardara el número de cada grabación, le pregunta otra vez.
import type { Db } from './db'
import type { OnlineCache } from './online/http'
import type { AcoustHit, AcoustId } from './online/sources'
import { printKey } from './official-findings'
import { comoSeLlama } from './mb-pista'
import { mismoArtista } from './mismo-artista'
import { creditText } from './online/hits'

/** Desde qué parecido de la huella (0 a 1) se cree que es esa grabación. */
export const PARECIDO_SONIDO = 0.85
/** Cuántos segundos puede durar distinto una grabación y seguir siendo la del archivo: la vara de los otros lectores de AcoustID (official.ts, trackid-nombres.ts). */
export const DURA_PARECIDO_S = 7

/** Lo que hace falta saber del tema para elegir entre las grabaciones de su huella. El artista va siempre: sin él (null) no se usa ninguna. */
export interface TemaDeSonido { title: string | null; duration: number | null; artist: string | null }
type Grabacion = AcoustHit['recordings'][number]

/** Las grabaciones con huella parecida de verdad y con su número de MusicBrainz. */
const conNumero = (hits: AcoustHit[]) => hits.filter((h) => h.score >= PARECIDO_SONIDO).flatMap((h) => h.recordings).filter((r) => !!r.id)
/** Cuánto dura distinto que el archivo. De la que no se sabe cuánto dura no se puede decir nada: va al final. */
const lejos = (r: Grabacion, tema?: TemaDeSonido) => (r.length && tema?.duration ? Math.abs(r.length - tema.duration) : Infinity)
const delArtista = (r: Grabacion, tema?: TemaDeSonido) => mismoArtista(tema?.artist, creditText(r.credit))

/**
 * Los números de grabación (MBID) que AcoustID da para esas respuestas, con huella parecida de verdad. Con `tema`, solo las que
 * son este tema: se llaman como él, son de su artista (mismo-artista.ts) y duran parecido (±7 s; la que no dice cuánto dura
 * pasa, al final). Primero las que duran como el archivo. Una huella junta grabaciones que suenan igual, y a veces alguien le
 * asoció otra canción ("Billie Jean" → "Vietnam" de Jimmy Cliff: corrección del 13/12, docs/pruebas/2026-12-13-correccion-30.md)
 * o una de otro artista que se llama igual ("So Good" de Anfisa Letyago → la de Fade, de 1995; "Aventurera" de Trulalá → la de Los
 * Tres Reyes: medición del 21/12, 37 respuestas): el disco, el año y el número salían de ella. Cuando ninguna sirve hay dos salidas:
 * - ninguna se llama como el tema: van todas. La grabación es otra canción y Completar desde internet no propone nada de ella
 *   (esEsteTema en musicbrainz.ts), tampoco por el nombre.
 * - se llaman como el tema pero son de otro artista o duran otra cosa (otra versión), o el tema no tiene artista: ninguna. El
 *   sonido no dice nada de este tema y se busca por el nombre, que pide el mismo artista y ±6 s (musicbrainz.ts, buscar).
 */
export function idsDeSonido(hits: AcoustHit[], tema?: TemaDeSonido): string[] {
  const recs = conNumero(hits)
  const deEste = tema?.title ? recs.filter((r) => comoSeLlama(tema.title, r.title) !== 'otro') : []
  const esEste = (r: Grabacion) => delArtista(r, tema) && (lejos(r, tema) === Infinity || lejos(r, tema) <= DURA_PARECIDO_S)
  const usar = deEste.length ? deEste.filter(esEste).sort((a, b) => lejos(a, tema) - lejos(b, tema)) : recs
  return [...new Set(usar.map((r) => r.id!))]
}

/**
 * Para las respuestas por el sonido guardadas antes del 22/12: ¿entre las grabaciones que se usaban entonces (las 3 que se llaman
 * como el tema y duran más parecido, de quien fueran) había alguna de otro artista? El año original salía de la más vieja de las
 * 3: "Cheap Thrills" de Sia (2016) quedó con 2008, de la de Hervé. Sin la huella guardada no se puede saber: sí.
 */
export function usabaOtroArtista(hits: AcoustHit[] | null, tema: TemaDeSonido): boolean {
  const deEste = hits ? conNumero(hits).filter((r) => comoSeLlama(tema.title, r.title) !== 'otro').sort((a, b) => lejos(a, tema) - lejos(b, tema)) : []
  const usadas = [...new Set(deEste.map((r) => r.id!))].slice(0, 3)
  return !deEste.length || deEste.some((r) => usadas.includes(r.id!) && !delArtista(r, tema))
}

/** Lo que AcoustID ya contestó por la huella de un tema, sin preguntarle nada. null si no está guardado. */
export function huellaGuardada(db: Db, cache: OnlineCache): (fileId: number) => AcoustHit[] | null {
  const huella = db.prepare('SELECT chromaprint AS cp FROM analysis WHERE file_id = ?')
  return (fileId) => {
    const cp = (huella.get(fileId) as { cp: string | null } | undefined)?.cp
    const c = cp ? cache.get<AcoustHit[]>('acoustid', printKey(cp)) : null
    return c?.status === 'ok' ? c.data ?? [] : null
  }
}

export function sonidoDe(db: Db, cache: OnlineCache, acoustid: () => AcoustId | null): (fileId: number) => Promise<string[]> {
  return async (fileId) => {
    const row = db.prepare('SELECT a.chromaprint AS cp, f.duration AS dur, f.title, f.artist FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(fileId) as { cp: string | null; dur: number | null; title: string | null; artist: string | null } | undefined
    if (!row?.cp || !row.dur) return []
    const key = printKey(row.cp)
    const c = cache.get<AcoustHit[]>('acoustid', key)
    let hits = c?.status === 'ok' ? c.data ?? [] : null
    const sinNumeros = !!hits && hits.some((h) => h.recordings.length) && !hits.some((h) => h.recordings.some((r) => r.id))
    const ac = (!hits || sinNumeros) ? acoustid() : null
    if (ac) { hits = await ac.lookup(row.cp, row.dur); cache.put('acoustid', key, 'ok', hits) }
    return hits ? idsDeSonido(hits, { title: row.title, duration: row.dur, artist: row.artist }) : []
  }
}
