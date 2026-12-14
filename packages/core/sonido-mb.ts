// Las grabaciones de MusicBrainz que AcoustID reconoce por la huella acústica de un tema, para que Completar desde internet saque
// el disco y el año del sonido y no del nombre (el autor, 05/12). Usa lo que ya respondió AcoustID (caché `acoustid`, la misma de
// Buscar nombres oficiales); si no está, o es de antes de que se guardara el número de cada grabación, le pregunta otra vez.
import type { Db } from './db'
import type { OnlineCache } from './online/http'
import type { AcoustHit, AcoustId } from './online/sources'
import { printKey } from './official-findings'
import { comoSeLlama } from './mb-pista'

/** Desde qué parecido de la huella (0 a 1) se cree que es esa grabación. */
export const PARECIDO_SONIDO = 0.85

/**
 * Los números de grabación (MBID) que AcoustID da para esas respuestas, con huella parecida de verdad. Con `tema`: si entre ellas
 * hay grabaciones que se llaman como el tema, solo esas, primero las que duran como el archivo. Una huella junta grabaciones que
 * suenan igual, y a veces alguien le asoció otra canción ("Billie Jean" → "Vietnam" de Jimmy Cliff, "Never Gonna Give You Up" →
 * "Tell It to My Heart"): si esa iba primera, el disco y el año salían de ella (29 temas hasta el 11/12; corrección del 13/12,
 * docs/pruebas/2026-12-13-correccion-30.md). Si ninguna se llama como el tema, van todas: la grabación es otra canción y
 * Completar desde internet no propone nada de ella (comoSeLlama en musicbrainz.ts).
 */
export function idsDeSonido(hits: AcoustHit[], tema?: { title: string | null; duration: number | null }): string[] {
  const recs = hits.filter((h) => h.score >= PARECIDO_SONIDO).flatMap((h) => h.recordings).filter((r) => !!r.id)
  const deEste = tema?.title ? recs.filter((r) => comoSeLlama(tema.title, r.title) !== 'otro') : []
  const lejos = (r: (typeof recs)[number]) => (r.length && tema?.duration ? Math.abs(r.length - tema.duration) : Infinity)
  const usar = deEste.length ? [...deEste].sort((a, b) => lejos(a) - lejos(b)) : recs
  return [...new Set(usar.map((r) => r.id!))]
}

export function sonidoDe(db: Db, cache: OnlineCache, acoustid: () => AcoustId | null): (fileId: number) => Promise<string[]> {
  return async (fileId) => {
    const row = db.prepare('SELECT a.chromaprint AS cp, f.duration AS dur, f.title FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(fileId) as { cp: string | null; dur: number | null; title: string | null } | undefined
    if (!row?.cp || !row.dur) return []
    const key = printKey(row.cp)
    const c = cache.get<AcoustHit[]>('acoustid', key)
    let hits = c?.status === 'ok' ? c.data ?? [] : null
    const sinNumeros = !!hits && hits.some((h) => h.recordings.length) && !hits.some((h) => h.recordings.some((r) => r.id))
    const ac = (!hits || sinNumeros) ? acoustid() : null
    if (ac) { hits = await ac.lookup(row.cp, row.dur); cache.put('acoustid', key, 'ok', hits) }
    return hits ? idsDeSonido(hits, { title: row.title, duration: row.dur }) : []
  }
}
