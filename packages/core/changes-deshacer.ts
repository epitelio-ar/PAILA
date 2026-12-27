// Deshacer una tanda de tags, nombres, extensiones y tapas, entera o solo algunos renglones (salió de core/changes.ts). Si el archivo
// sigue como lo dejó PAILA, vuelve byte a byte desde sus respaldos livianos (core/respaldos-camino.ts); si no, se vuelven a escribir los valores de antes. Lo que la
// persona cambió después no se pisa: ese dato queda como está, se dice, y lo demás vuelve (core/changes-suyo.ts).
import fs from 'node:fs'
import path from 'node:path'
import { temaEnPaila, type Db } from './db'
import { temasBorrados } from './borrados'
import { startBackup } from './changes-backup'
import { changeFile, type FileCtx } from './changes-file'
import { S, comoEsta, soloVuelve, type Renglon } from './changes-suyo'
import { deshacerTapa } from './changes-tapa'
import { exactRestore } from './changes-undo'
import type { FileField, WritePlan } from './changes-write'
import { motivo } from './changes.textos'
import type { CoverStore } from './coverstore'
import { FIELD, joinY } from './history-text'
import { BackupFull } from './ops/backup'
import { lugaresDeTanda } from './lugares'
import { metas, rearmar, respaldosDe, soloPaila } from './respaldos-camino'
import { tapaAPapelera } from './restos'
import type { ApplyResult } from '@paila/shared/types'

/**
 * `sinCarpeta`: tapas de carpeta que no había dónde reponer. `parecidos`: temas a los que les volvieron los datos y el sonido, pero no
 * quedaron byte a byte como antes (la persona los cambió después, o sus respaldos ya no están).
 */
export type DeshechoTags = ApplyResult & { sinCarpeta?: number; parecidos?: number }
interface Fila extends Renglon { fileId: number; rel: string }
const deNombre = (r: Renglon) => r.field === 'filename' || r.field === 'extension'

/**
 * El nombre vuelve y el tema sigue en la carpeta a la que se lo movió después: lo anotado de ese movido pasa a decir el nombre de hoy,
 * así más tarde se puede deshacer (vuelve a su carpeta con este nombre). Solo lo movido que no le cambió el nombre: lo otro se deshace
 * antes (core/deshacer-plan.ts).
 */
function seguirNombre(db: Db, fileId: number, n: Renglon) {
  const con = (rel: string) => (path.posix.basename(rel, path.posix.extname(rel)) === n.after ? `${rel.slice(0, rel.length - path.posix.basename(rel).length)}${n.before}${path.posix.extname(rel)}` : null)
  for (const m of db.prepare(`SELECT id, from_rel AS de, to_rel AS a FROM moves_log WHERE file_id = ? AND undone_at IS NULL AND purged_at IS NULL AND created_at >= (SELECT applied_at FROM journal WHERE id = ?)`).all(fileId, n.id) as { id: number; de: string; a: string }[]) {
    const de = con(m.de), a = con(m.a)
    if (de && a) db.prepare('UPDATE moves_log SET from_rel = ?, to_rel = ? WHERE id = ?').run(de, a, m.id)
  }
}

/** `solo`: los renglones del diario que se deshacen (los demás siguen hechos); sin eso, toda la tanda. */
export async function deshacerTags(c: FileCtx & { covers: CoverStore; ffmpeg: string }, batchId: number, solo?: ReadonlySet<number>): Promise<DeshechoTags> {
  // lo de un tema que después se borró para siempre no se deshace, y no es una falla (D229). Menos el cover.jpg de su carpeta: es de
  // la carpeta, no del tema, y se repone igual mientras la carpeta siga (core/changes-tapa.ts)
  const { db, pathOf, covers } = c, idos = temasBorrados(db)
  const rows = (db.prepare(`SELECT id, file_id AS fileId, rel_path AS rel, field, before, after FROM journal WHERE batch_id = ? AND undone_at IS NULL AND ${temaEnPaila('file_id')} ORDER BY id DESC`)
    .all(batchId) as unknown as Fila[]).filter((r) => (!solo || solo.has(r.id)) && (!idos.has(r.fileId) || r.field === 'folderCover'))
  const res: DeshechoTags = { batchId, applied: 0, failed: [] }
  const byFile = new Map<number, Fila[]>()
  for (const r of rows) byFile.set(r.fileId, [...(byFile.get(r.fileId) ?? []), r])
  // deshacer también vuelve a escribir los archivos: su respaldo liviano, igual que al aplicar
  const bk = startBackup(db, pathOf, 'deshacer-tags', [...byFile].map(([fileId, rs]) => ({ fileId, fields: rs.map((r) => r.field) })), batchId, 1), quitar = tapaAPapelera(db)
  const guardado = respaldosDe(db, new Set(byFile.keys()))
  // Primero los cover.jpg de carpeta, estrictamente del último al primero: en una carpeta con varios discos, varios temas de la
  // tanda cambian el mismo cover.jpg, y en otro orden volvía el de otro disco (corrida del respaldo liviano, 24/10). Van aparte
  // porque las filas de tags de cada tema se anotan después, cuando termina de escribirse el archivo.
  try {
    for (const r of rows.filter((x) => x.field === 'folderCover')) {
      try {
        if (await deshacerTapa({ db, pathOf, covers, bk, quitar, idos }, r)) res.applied++
        else res.sinCarpeta = (res.sinCarpeta ?? 0) + 1 // la carpeta de un tema borrado ya no está: no había dónde reponerla
      } catch (e) {
        res.failed.push({ fileId: r.fileId, rel: r.rel, error: motivo(e) })
        if (e instanceof BackupFull) return res
      }
    }
    for (const [fileId, all] of byFile) {
      const todos = all.filter((r) => r.field !== 'folderCover')
      if (!todos.length) continue
      try {
        // cómo está hoy cada dato: lo que cambió la persona no se pisa, y lo que ya está como antes solo se anota. (La extensión tiene
        // su propia regla, más abajo.) Sin el archivo no se sabe: falla al cambiarlo, con su motivo, como siempre
        const file = pathOf(fileId), lugares = lugaresDeTanda(guardado.get(fileId), batchId), hoy = file && fs.existsSync(file) ? comoEsta(file, todos, covers, lugares) : null
        const suyos = todos.filter((r) => r.field !== 'extension' && hoy?.get(r.id) === 'suyo'), rs = todos.filter((r) => !suyos.includes(r))
        if (suyos.length) res.failed.push({ fileId, rel: all[0].rel, error: S.suyo(joinY(suyos.map((r) => FIELD[r.field]))), tuyo: true })
        if (!rs.length) continue
        const tagRs = rs.filter((r) => !deNombre(r) && hoy?.get(r.id) !== 'antes')
        const tags = Object.fromEntries(tagRs.map((r) => [r.field, r.before])) as Partial<Record<FileField, string | null>>
        // la extensión vuelve solo si es la que dejó esta tanda: si el tema cambió de formato después (un reemplazo, una conversión),
        // la de hoy es la del archivo de hoy y se queda (un FLAC no vuelve a llamarse .wav)
        const ext = path.extname(file ?? '').slice(1).toLowerCase()
        const nameBack = rs.find((r) => r.field === 'filename'), extBack = rs.find((r) => r.field === 'extension' && (r.after ?? '').toLowerCase() === ext)
        // byte a byte, si con esto ya no queda hecho nada de lo que se escribió en él desde alguna tanda en adelante
        const ahora = new Set(rs.map((r) => r.id)), g = guardado.get(fileId)!, a = metas(g, ahora)
        const entera = tagRs.length > 0 && tagRs.length === todos.filter((r) => !deNombre(r)).length, copia = entera ? exactRestore(db, c.w.ffmpeg, covers, batchId, fileId, tagRs) : undefined
        let exacto = false
        const restore: WritePlan['restore'] = tagRs.length ? async (tmp, f) => {
          const como = await rearmar(g, a, f, tmp)
          // si alguien más lo tocó, se compara con el de hoy dato por dato (son doce lecturas: en Windows, casi el doble de tiempo por tema)
          exacto = como === 'derecho' || (!!como && (soloVuelve(tmp, f, tagRs, covers) ?? soloPaila(g))) || !!(await copia?.(tmp, f))
          return exacto
        } : undefined
        await changeFile(c, 'deshacer-tags', fileId, nameBack || extBack ? { base: nameBack?.before ?? null, ext: extBack?.before ?? null } : null, tags, () => {
          const t = new Date().toISOString()
          for (const r of rs) db.prepare('UPDATE journal SET undone_at = ? WHERE id = ?').run(t, r.id)
          const n = rs.find((r) => r.field === 'filename')
          if (n) seguirNombre(db, fileId, n)
        }, bk, restore, lugares)
        if (tagRs.length && !exacto && g.escritos.every((e) => e.deshecho || ahora.has(e.id))) res.parecidos = (res.parecidos ?? 0) + 1
        res.applied += rs.length
      } catch (e) {
        res.failed.push({ fileId, rel: all[0].rel, error: motivo(e) })
        if (e instanceof BackupFull) break // el respaldo pasó lo previsto: lo demás queda para deshacer después
      }
    }
  } finally { bk.finish() }
  return res
}
