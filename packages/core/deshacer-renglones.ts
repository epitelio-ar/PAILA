// Los renglones de lo que PAILA hizo sobre archivos, todos con la misma forma, para deshacer por partes (core/deshacer-plan.ts): cada
// dato cambiado (journal), cada tema a la papelera (trash_log), cada movido (moves_log), cada copia mejor (replacements), cada
// comprimido y cada carpeta vacía. Solo lee. La `clave` identifica a cada uno: la letra del registro y su número («j:12»).
import path from 'node:path'
import { enPaila, type Db } from './db'
import { temasBorrados } from './borrados'
import type { ChangeField } from './changes'
import { tandasAplicar } from './history-cadena'
import { repGroups } from './history-replace'
import type { HistoryKind, HistoryRef, TipoDeCambio } from '@paila/shared/types'

export type Registro = 'j' | 't' | 'm' | 'r' | 'z' | 'd'
export interface Cosa {
  clave: string; reg: Registro; id: number
  /** El número de tanda en su registro (en las copias, el del primer reemplazo del grupo). */
  lote: number
  tipo: TipoDeCambio; at: string
  tema: number | null; raiz: number | null
  /** El dato que cambió (journal). */
  campo?: ChangeField; antes?: string | null; despues?: string | null
  /** De dónde salió y adónde fue (en lo de la papelera y en las copias, `de` es su lugar en tu Música). */
  de: string; a: string
  /** De un comprimido de varias partes: cuál. */
  zip?: number | null
  /** Se borró para siempre, o es de un tema que se borró: no vuelve (D229). */
  ido: boolean
}

const LIMPIEZA = /(?:^|\/)_PAILA\/papelera\//
const TIPO: Partial<Record<ChangeField, TipoDeCambio>> = { filename: 'nombres', extension: 'nombres', cover: 'tapas', folderCover: 'tapas' }
export const tipoDeCampo = (f: ChangeField): TipoDeCambio => TIPO[f] ?? 'datos'
export const dir = (rel: string) => { const d = path.posix.dirname(rel); return d === '.' ? '' : d }
export const nombre = (rel: string) => path.posix.basename(rel, path.posix.extname(rel))

/** Todo lo que sigue hecho, de lo más viejo a lo más nuevo. Lo de una carpeta que sacaste de PAILA no entra: queda como está. */
export function cosasHechas(db: Db): Cosa[] {
  const idos = temasBorrados(db), out: Cosa[] = []
  const de = <T>(sql: string) => db.prepare(sql).iterate() as Iterable<T>
  type J = { id: number; lote: number; tema: number; campo: ChangeField; antes: string | null; despues: string | null; rel: string; at: string; raiz: number | null }
  for (const r of de<J>(`SELECT j.id, j.batch_id AS lote, j.file_id AS tema, j.field AS campo, j.before AS antes, j.after AS despues, j.rel_path AS rel, j.applied_at AS at, f.root_id AS raiz
    FROM journal j LEFT JOIN files f ON f.id = j.file_id WHERE j.undone_at IS NULL AND (f.root_id IS NULL OR ${enPaila('f.root_id')})`))
    out.push({ clave: `j:${r.id}`, reg: 'j', id: r.id, lote: r.lote, tipo: tipoDeCampo(r.campo), at: r.at, tema: r.tema, raiz: r.raiz, campo: r.campo, antes: r.antes, despues: r.despues, de: r.rel, a: r.rel, ido: idos.has(r.tema) && r.campo !== 'folderCover' })
  type M = { id: number; lote: number; tema: number | null; de: string; a: string; at: string; raiz: number; ido: string | null }
  for (const r of de<M>(`SELECT t.id, t.batch_id AS lote, t.file_id AS tema, t.orig_rel AS de, t.trash_rel AS a, t.created_at AS at, f.root_id AS raiz, t.purged_at AS ido
    FROM trash_log t JOIN files f ON f.id = t.file_id WHERE t.restored_at IS NULL AND ${enPaila('f.root_id')}`))
    out.push({ ...r, clave: `t:${r.id}`, reg: 't', tipo: 'papelera', ido: !!r.ido })
  for (const r of de<M>(`SELECT id, batch_id AS lote, file_id AS tema, from_rel AS de, to_rel AS a, created_at AS at, root_id AS raiz, purged_at AS ido
    FROM moves_log WHERE undone_at IS NULL AND ${enPaila('root_id')}`))
    out.push({ ...r, clave: `m:${r.id}`, reg: 'm', tipo: r.tema == null && LIMPIEZA.test(r.a) ? 'papelera' : 'movido', ido: !!r.ido || (r.tema != null && idos.has(r.tema)) })
  const raizDe = db.prepare('SELECT root_id AS r FROM files WHERE id = ?')
  for (const g of repGroups(db)) for (const r of g) {
    if (r.undone) continue
    const raiz = (raizDe.get(r.fileId) as { r: number } | undefined)?.r ?? null
    out.push({ clave: `r:${r.id}`, reg: 'r', id: r.id, lote: g[0].id, tipo: 'copias', at: r.at, tema: r.fileId, raiz, de: r.oldRel, a: r.newRel, ido: !!r.purgedAt || idos.has(r.fileId) })
  }
  type Z = { id: number; lote: number; zip: number | null; raiz: number; de: string; a: string; at: string; ido: string | null }
  for (const r of de<Z>(`SELECT id, batch AS lote, archive_id AS zip, root_id AS raiz, rel AS de, trash_rel AS a, at, purged_at AS ido FROM archive_trashed WHERE restored_at IS NULL AND ${enPaila('root_id')}`))
    out.push({ ...r, clave: `z:${r.id}`, reg: 'z', tipo: 'papelera', tema: null, ido: !!r.ido })
  for (const r of de<{ id: number; lote: number; raiz: number; rel: string; at: string }>(`SELECT id, batch AS lote, root_id AS raiz, rel, at FROM empty_dirs_log WHERE restored_at IS NULL AND ${enPaila('root_id')}`))
    out.push({ clave: `d:${r.id}`, reg: 'd', id: r.id, lote: r.lote, tipo: 'carpetas', at: r.at, tema: null, raiz: r.raiz, de: r.rel, a: r.rel, ido: false })
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id))
}

const REG: Partial<Record<HistoryKind, Registro>> = { tags: 'j', papelera: 't', organizar: 'm', limpieza: 'm', reemplazo: 'r', conversion: 'r', recorte: 'r', 'comprimido-papelera': 'z', carpetas: 'd' }
/** Las tandas que se pueden deshacer por partes: las que tocan archivos y tienen renglones. */
export const porPartes = (kind: HistoryKind) => kind === 'aplicar' || !!REG[kind]
/** El registro y el número de tanda de cada parte de esa entrada del Historial. */
export function lotesDe(db: Db, ref: HistoryRef): { reg: Registro; lote: number }[] {
  const partes: HistoryRef[] = ref.kind === 'aplicar' ? tandasAplicar(db).find((t) => t.id === ref.id)?.partes ?? [] : [ref]
  return partes.filter((p) => REG[p.kind]).map((p) => ({ reg: REG[p.kind]!, lote: p.id }))
}
