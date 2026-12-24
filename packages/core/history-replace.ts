// Las tandas de reemplazos y conversiones del Historial (core/history.ts), de la tabla replacements: cada reemplazo a
// mano es una tanda; las conversiones seguidas de una misma corrida y el "Reemplazar todos" de la Bandeja, una sola.
import path from 'node:path'
import type { Db } from './db'
import { temasBorrados } from './borrados'
import { purgedMsg } from './purge'
import { H, avisoDeParte, base, joinY, nombres, quitadas, type Connected } from './history-text'
import { AUTO_BATCH } from './inboxflow'
import { TRIM_BATCH } from './trim'
import type { HistoryEntry, HistoryKind } from '@paila/shared/types'

/** Las conversiones de una misma corrida se juntan en una tanda si entre una y otra pasaron menos de esto. */
const RUN_GAP_MS = 15 * 60 * 1000

type ConvClass = 'flac' | 'rekordbox' | 'reemplazo' | 'recorte'
export interface Rep { id: number; fileId: number; oldRel: string; newRel: string; at: string; undone: boolean; purgedAt: string | null; cls: ConvClass; batch: string | null }

/** Una conversión hecha por PAILA mantiene el nombre y cambia solo el formato (el reemplazo a mano no tiene esa forma fija). */
export function classify(oldRel: string, newRel: string): ConvClass {
  const oe = path.posix.extname(oldRel).slice(1).toLowerCase(), ne = path.posix.extname(newRel).slice(1).toLowerCase()
  const sameName = oldRel.slice(0, oldRel.length - path.posix.extname(oldRel).length) === newRel.slice(0, newRel.length - path.posix.extname(newRel).length)
  if (!sameName) return 'reemplazo'
  if (['wav', 'aif', 'aiff'].includes(oe) && ne === 'flac') return 'flac'
  if (['wma', 'asf', 'ogg', 'oga', 'opus', 'webm'].includes(oe) && ['mp3', 'flac'].includes(ne)) return 'rekordbox'
  return 'reemplazo'
}

/** Reemplazos agrupados: cada reemplazo a mano es una tanda; las conversiones seguidas de la misma corrida, una sola. */
export function repGroups(db: Db): Rep[][] {
  const rows = db.prepare('SELECT id, file_id AS fileId, old_row AS oldRow, new_rel AS newRel, created_at AS at, undone_at IS NOT NULL AS undone, purged_at AS purgedAt, batch FROM replacements ORDER BY id')
    .all() as { id: number; fileId: number; oldRow: string; newRel: string; at: string; undone: number; purgedAt: string | null; batch: string | null }[]
  const groups: Rep[][] = []
  for (const r of rows) {
    const oldRel = (JSON.parse(r.oldRow) as { rel_path: string }).rel_path
    const cls: ConvClass = r.batch?.startsWith(TRIM_BATCH) ? 'recorte' : r.batch ? 'reemplazo' : classify(oldRel, r.newRel)
    const rep: Rep = { id: r.id, fileId: r.fileId, oldRel, newRel: r.newRel, at: r.at, undone: !!r.undone, purgedAt: r.purgedAt, cls, batch: r.batch }
    const last = groups[groups.length - 1]?.at(-1)
    // "Reemplazar todos" de la Bandeja: una sola tanda
    if (last && rep.batch && last.batch === rep.batch) groups[groups.length - 1].push(rep)
    else if (last && rep.cls !== 'reemplazo' && last.cls === rep.cls && Date.parse(rep.at) - Date.parse(last.at) <= RUN_GAP_MS) groups[groups.length - 1].push(rep)
    else groups.push([rep])
  }
  return groups
}

/** Por qué no se puede deshacer un reemplazo (null si se puede). */
export function repBlock(db: Db, r: Rep, connected: Connected): string | null {
  if (r.undone) return H.yaDeshizo
  if (r.purgedAt) return purgedMsg(r.purgedAt)
  const f = db.prepare('SELECT root_id AS rootId, rel_path AS rel, trashed_at AS trashed, missing_at AS missing FROM files WHERE id = ?').get(r.fileId) as { rootId: number; rel: string; trashed: string | null; missing: string | null } | undefined
  if (!f) return H.temaNoEstaBib
  if (db.prepare('SELECT 1 FROM replacements WHERE file_id = ? AND id > ? AND undone_at IS NULL').get(r.fileId, r.id)) return H.reemplazadoDespues
  if (f.trashed) return H.enPapelera
  // si cambió de lugar o de nombre después, Replacer.undo devuelve el original a ese lugar nuevo (A8)
  if (f.missing) return H.desaparecido
  if (!connected(f.rootId)) return H.discoTema
  return null
}

export function replacementEntries(db: Db, connected: Connected, idos = temasBorrados(db)): HistoryEntry[] {
  // los temas reemplazados que son de una carpeta que sacaste de PAILA: esos quedan como están y no frenan lo demás
  const q = quitadas(db)
  const deQuitada = new Map((q.size ? db.prepare('SELECT f.id, f.root_id AS r FROM files f JOIN roots q ON q.id = f.root_id WHERE q.removed_at IS NOT NULL AND f.id IN (SELECT file_id FROM replacements)').all() as { id: number; r: number }[] : []).map((x) => [x.id, x.r]))
  return repGroups(db).map((g) => {
    const first = g[0]
    const vivas = g.filter((r) => !r.undone), fuera = vivas.filter((r) => deQuitada.has(r.fileId)), live = vivas.filter((r) => !deQuitada.has(r.fileId))
    // lo que se borró para siempre no vuelve ni frena lo demás (D229): el original que se vació de la papelera (`purgados`, lo borrado de
    // esta tanda) y el tema entero, si se borró después
    const purgados = live.filter((r) => r.purgedAt), ido = (r: Rep) => !!r.purgedAt || idos.has(r.fileId)
    const quedan = live.filter((r) => !ido(r)), hecho = vivas.length < g.length
    const agotada = vivas.length > 0 && !quedan.length && !hecho // nunca se deshizo nada y lo que queda se borró para siempre o es de la carpeta quitada
    const lasQuitadas = nombres(q, fuera.map((r) => deQuitada.get(r.fileId)!))
    const blocks = quedan.map((r) => repBlock(db, r, connected)).filter((x): x is string => !!x)
    const undone = !quedan.length && !agotada
    const kind: HistoryKind = first.cls === 'reemplazo' ? 'reemplazo' : first.cls === 'recorte' ? 'recorte' : 'conversion'
    let summary: string
    if (first.cls === 'recorte') summary = g.length > 1 ? H.recortes(g.length) : H.recorte(base(first.oldRel))
    else if (first.batch?.startsWith(AUTO_BATCH)) summary = g.length > 1 ? H.autoVarios(g.length) : H.autoUno(base(first.oldRel))
    else if (first.batch && g.length > 1) summary = H.todos(g.length)
    else if (first.cls === 'reemplazo') summary = H.reemplazo(base(first.oldRel), base(first.newRel) === base(first.oldRel) ? null : base(first.newRel))
    else {
      const to = joinY([...new Set(g.map((r) => path.posix.extname(r.newRel).slice(1).toUpperCase()))])
      const from = joinY([...new Set(g.map((r) => { const e = path.posix.extname(r.oldRel).slice(1).toUpperCase(); return e === 'AIF' ? 'AIFF' : e }))])
      summary = g.length === 1 ? H.paso(base(first.oldRel), from, to) : H.pasaron(g.length, from, to)
      if (first.cls === 'rekordbox') summary += H.paraRekordbox
    }
    let whyNot: string | null = null, note: string | null = null
    if (undone) whyNot = H.yaDeshizo
    else if (agotada) whyNot = purgados.length ? purgedMsg(purgados[0].purgedAt!) : live.length ? H.temasBorrados(live.length) : H.carpetaQuitada(lasQuitadas)
    else if (blocks.length === quedan.length) whyNot = blocks[0]
    else if (blocks.length) note = H.noDeshacibles(blocks.length, blocks[0].toLowerCase())
    else if (hecho) note = H.parteDeshecha
    const temasIdos = live.length - quedan.length - purgados.length
    if (temasIdos && !agotada) note = [note, H.algunosBorrados(temasIdos)].filter(Boolean).join(' · ')
    if (fuera.length && !agotada) note = [note, H.quedanFuera(fuera.length, lasQuitadas)].filter(Boolean).join(' · ')
    const e: HistoryEntry = { kind, id: first.id, at: first.at, files: g.length, summary, undone, canUndo: !whyNot, whyNot, note, ...(purgados.length ? { borrados: purgados.length } : {}), ...(agotada ? { agotada } : {}) }
    if (fuera.length && agotada) avisoDeParte.set(e, H.quedanFuera(fuera.length, lasQuitadas))
    return e
  })
}
