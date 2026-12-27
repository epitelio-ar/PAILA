// Los temas que mira «Buscar nombres oficiales» (core/official-run.ts), con el artista y el título como quedan después de
// «Arreglar nombres y tags». Vivía en official-run.ts, que lo sigue ofreciendo.
import type { Db } from './db'
import { visible } from './db'
import { setReason } from '@paila/shared/sets'
import { rulesOf, type TidyRule } from '@paila/shared/tidy-profiles'
import { tidy } from './tidy'
import type { NameRow } from './official-findings'

/** Los temas de la Música con artista y título como los deja el asistente con estas reglas (sin "oficial", que es lo que se busca). */
export function cleanedRows(db: Db, rules: Iterable<TidyRule> = rulesOf('oficial')): NameRow[] {
  const base = [...rules].filter((r) => r !== 'oficial')
  const rows = db.prepare(
    // la huella acústica (2–3 KB) solo de los temas sin artista o sin título: son los únicos que se reconocen por el sonido
    `SELECT f.id, f.rel_path AS rel, f.duration, f.artist, f.title,
       CASE WHEN coalesce(trim(f.artist), '') = '' OR coalesce(trim(f.title), '') = '' THEN a.chromaprint END AS chromaprint, a.chromaprint IS NOT NULL AS hasPrint
     FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica' ORDER BY f.rel_path`,
  ).all() as unknown as (NameRow & { rel: string })[]
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const c of tidy(db, ['mojibake', 'filename', 'junk', 'style'], undefined, base).changes) {
    const r = byId.get(c.id)
    if (r && (c.field === 'artist' || c.field === 'title')) r[c.field] = c.to
  }
  return rows.filter((r) => !setReason(r.rel, r.duration, r)).map(({ id, rel, artist, title, duration, chromaprint, hasPrint }) => ({ id, artist, title, duration, chromaprint, hasPrint: !!hasPrint, file: rel.split('/').pop() }))
}
