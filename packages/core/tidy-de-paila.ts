// "Arreglar nombres y tags": qué tags completó PAILA misma (y nadie cambió después), para volver a calcularlos con las reglas de
// hoy. Lo usa core/tidy.ts (`pailas`); salió de ahí para que entre en su tope de renglones. Solo lee el historial (`journal`).
import type { Db } from './db'
import { fecha } from '@paila/shared/idioma'

/**
 * Tags que completó PAILA en tandas grandes (20 cambios o más: el asistente, no una edición a mano) donde antes no había nada.
 * Clave "id|campo" → el último valor que escribió y la fecha. Si después alguien lo cambió, no vale (se compara con el actual).
 */
export function byPaila(db: Db): Map<string, { value: string; date: string }> {
  const out = new Map<string, { value: string; date: string }>()
  try {
    const rows = db.prepare(
      `SELECT file_id AS id, field, after, applied_at AS at FROM journal
       WHERE undone_at IS NULL AND field IN ('artist', 'title', 'track') AND (before IS NULL OR trim(before) = '') AND after IS NOT NULL
         AND batch_id IN (SELECT batch_id FROM journal GROUP BY batch_id HAVING COUNT(*) >= 20)
       ORDER BY id`,
    ).all() as { id: number; field: string; after: string; at: string }[]
    // la fecha en palabras, una vez por tanda: armarla en cada fila llevaba más de medio segundo con 5.000 temas (Ordenar, 13/11)
    const dias = new Map<string, string>()
    const dia = (at: string) => dias.get(at) ?? dias.set(at, fecha(at, { day: 'numeric', month: 'numeric' })).get(at)!
    for (const r of rows) out.set(`${r.id}|${r.field}`, { value: r.after, date: dia(r.at) })
  } catch { /* base sin diario */ }
  return out
}
