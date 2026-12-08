// Las grabaciones de MusicBrainz que AcoustID reconoce por la huella acústica de un tema, para que Completar desde internet saque
// el disco y el año del sonido y no del nombre (el autor, 05/12). Usa lo que ya respondió AcoustID (caché `acoustid`, la misma de
// Buscar nombres oficiales); si no está, o es de antes de que se guardara el número de cada grabación, le pregunta otra vez.
import type { Db } from './db'
import type { OnlineCache } from './online/http'
import type { AcoustHit, AcoustId } from './online/sources'
import { printKey } from './official-findings'

/** Desde qué parecido de la huella (0 a 1) se cree que es esa grabación. */
export const PARECIDO_SONIDO = 0.85

/** Los números de grabación (MBID) que AcoustID da para esas respuestas, con huella parecida de verdad. */
export function idsDeSonido(hits: AcoustHit[]): string[] {
  return [...new Set(hits.filter((h) => h.score >= PARECIDO_SONIDO).flatMap((h) => h.recordings.map((r) => r.id).filter((x): x is string => !!x)))]
}

export function sonidoDe(db: Db, cache: OnlineCache, acoustid: () => AcoustId | null): (fileId: number) => Promise<string[]> {
  return async (fileId) => {
    const row = db.prepare('SELECT a.chromaprint AS cp, f.duration AS dur FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(fileId) as { cp: string | null; dur: number | null } | undefined
    if (!row?.cp || !row.dur) return []
    const key = printKey(row.cp)
    const c = cache.get<AcoustHit[]>('acoustid', key)
    let hits = c?.status === 'ok' ? c.data ?? [] : null
    const sinNumeros = !!hits && hits.some((h) => h.recordings.length) && !hits.some((h) => h.recordings.some((r) => r.id))
    const ac = (!hits || sinNumeros) ? acoustid() : null
    if (ac) { hits = await ac.lookup(row.cp, row.dur); cache.put('acoustid', key, 'ok', hits) }
    return hits ? idsDeSonido(hits) : []
  }
}
