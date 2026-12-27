// Cuántos CAMBIOS deshizo un «Deshacer», en lo mismo que cuenta Aplicar (shared/aplicar-cuenta.ts: un tema con dos datos nuevos y un
// lugar nuevo son tres). Se cuentan los renglones que esas tandas tienen anotados y sin deshacer, antes y después: la diferencia es lo
// que de verdad volvió. Antes el cartel sumaba lo que devolvía cada parte (temas en los tags; temas, tapas sueltas y carpetas al mover)
// y lo llamaba «temas»: «Deshacer los 154» contestaba «se deshizo (103 temas)» (E208, ronda 2). La tapa que viaja con el disco y las
// carpetas vacías no son cambios: tampoco las cuenta Aplicar. Test: tests/aplicar-anotado.test.ts.
import type { Db } from './db'
import type { HistoryRef } from '@paila/shared/types'
import { clave, tandasAplicar } from './history-cadena'
import { repGroups } from './history-replace'
import { temasBorrados } from './borrados'

const VIVOS: Partial<Record<HistoryRef['kind'], string>> = {
  tags: 'SELECT COUNT(*) AS n FROM journal WHERE batch_id = ? AND undone_at IS NULL',
  papelera: 'SELECT COUNT(*) AS n FROM trash_log WHERE batch_id = ? AND restored_at IS NULL',
  organizar: 'SELECT COUNT(*) AS n FROM moves_log WHERE batch_id = ? AND file_id IS NOT NULL AND undone_at IS NULL',
  limpieza: 'SELECT COUNT(*) AS n FROM moves_log WHERE batch_id = ? AND undone_at IS NULL',
  'comprimido-papelera': 'SELECT COUNT(DISTINCT archive_id) AS n FROM archive_trashed WHERE batch = ? AND restored_at IS NULL',
}

/**
 * De cada tanda que toca archivos, cuántos cambios siguen hechos y cuántos ya se deshicieron (por `clave`; los que se borraron para
 * siempre no están en ninguno de los dos). Para que el Historial lo diga cuando se deshace por partes (D242).
 */
export function cuentas(db: Db): Map<string, { hechos: number; deshechos: number }> {
  const out = new Map<string, { hechos: number; deshechos: number }>()
  const vive = 'file_id NOT IN (SELECT file_id FROM trash_log WHERE purged_at IS NOT NULL AND restored_at IS NULL)'
  const sumar = (kinds: HistoryRef['kind'][], sql: string) => {
    for (const r of db.prepare(sql).all() as { id: number; h: number; d: number }[]) for (const k of kinds) out.set(clave({ kind: k, id: r.id }), { hechos: r.h, deshechos: r.d })
  }
  sumar(['tags'], `SELECT batch_id AS id, SUM(undone_at IS NULL AND (field = 'folderCover' OR ${vive})) AS h, SUM(undone_at IS NOT NULL) AS d FROM journal GROUP BY batch_id`)
  sumar(['papelera'], 'SELECT batch_id AS id, SUM(restored_at IS NULL AND purged_at IS NULL) AS h, SUM(restored_at IS NOT NULL) AS d FROM trash_log GROUP BY batch_id')
  sumar(['organizar'], `SELECT batch_id AS id, SUM(undone_at IS NULL AND ${vive}) AS h, SUM(undone_at IS NOT NULL) AS d FROM moves_log WHERE file_id IS NOT NULL GROUP BY batch_id`)
  sumar(['limpieza'], 'SELECT batch_id AS id, SUM(undone_at IS NULL AND purged_at IS NULL) AS h, SUM(undone_at IS NOT NULL) AS d FROM moves_log WHERE file_id IS NULL GROUP BY batch_id')
  sumar(['comprimido-papelera'], `SELECT batch AS id, COUNT(DISTINCT CASE WHEN restored_at IS NULL AND purged_at IS NULL THEN archive_id END) AS h,
    COUNT(DISTINCT CASE WHEN restored_at IS NOT NULL THEN archive_id END) AS d FROM archive_trashed GROUP BY batch`)
  const idos = temasBorrados(db)
  for (const g of repGroups(db)) {
    const c = { hechos: g.filter((r) => !r.undone && !r.purgedAt && !idos.has(r.fileId)).length, deshechos: g.filter((r) => r.undone).length }
    for (const kind of ['reemplazo', 'conversion', 'recorte'] as const) out.set(clave({ kind, id: g[0].id }), c)
  }
  for (const t of tandasAplicar(db)) {
    const c = { hechos: 0, deshechos: 0 }
    for (const p of new Map(t.partes.map((x) => [clave(x), x])).values()) { const x = out.get(clave(p)); if (x) { c.hechos += x.hechos; c.deshechos += x.deshechos } }
    out.set(clave({ kind: 'aplicar', id: t.id }), c)
  }
  return out
}

/** Los cambios de esas tandas que siguen hechos. Un Aplicar cuenta por sus partes. */
export function cambiosHechos(db: Db, refs: HistoryRef[]): number {
  const tandas = refs.some((r) => r.kind === 'aplicar') ? tandasAplicar(db) : []
  const partes = refs.flatMap((r): HistoryRef[] => (r.kind === 'aplicar' ? tandas.find((t) => t.id === r.id)?.partes ?? [] : [r]))
  let n = 0
  for (const r of new Map(partes.map((p) => [clave(p), p])).values()) {
    const sql = VIVOS[r.kind]
    if (sql) n += (db.prepare(sql).get(r.id) as { n: number }).n
    else if (r.kind === 'reemplazo' || r.kind === 'recorte' || r.kind === 'conversion') n += (repGroups(db).find((g) => g[0].id === r.id) ?? []).filter((x) => !x.undone).length
  }
  return n
}
