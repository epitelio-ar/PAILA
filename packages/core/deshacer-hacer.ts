// Hace lo que calculó core/deshacer-plan.ts: de lo más nuevo a lo más viejo, con el deshacer de cada módulo, que recibe solo sus
// renglones (Changes, Organizer, Trash, Replacer…). Cada archivo va anotado antes de tocarse y con su respaldo, igual que siempre: un
// corte a mitad se recupera al abrir (core/recovery.ts), y lo que no llegó a volver sigue hecho en el Historial, para deshacerlo después.
// Si algo falla, lo que dependía de eso no se toca y se dice; lo demás sigue.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { dir, type Cosa, type Registro } from './deshacer-renglones'
import { X } from './deshacer.textos'
import type { HistoryDeps } from './history'
import { base } from './history-text'
import { sacarCreadas } from './restos'
import type { HistoryUndoResult } from '@paila/shared/types'

const VIVA: Record<Registro, string> = {
  j: 'journal WHERE id = ? AND undone_at IS NULL', t: 'trash_log WHERE id = ? AND restored_at IS NULL', m: 'moves_log WHERE id = ? AND undone_at IS NULL',
  r: 'replacements WHERE id = ? AND undone_at IS NULL', z: 'archive_trashed WHERE id = ? AND restored_at IS NULL', d: 'empty_dirs_log WHERE id = ? AND restored_at IS NULL',
}
/** ¿Sigue hecha? (lo que se acaba de deshacer, no). */
export function sigue(db: Db, c: Cosa): boolean { return !!db.prepare(`SELECT 1 FROM ${VIVA[c.reg]}`).get(c.id) }

/** Cuántos cambios son, en lo mismo que cuenta Aplicar: lo que acompaña a un disco y las carpetas vacías no cuentan; un comprimido en partes es uno. */
export function cuantos(cosas: readonly Cosa[]): number {
  const zips = new Set<string>()
  let n = 0
  for (const c of cosas) if (c.reg === 'z') zips.add(`${c.lote}|${c.zip}`); else if (c.reg !== 'd' && !(c.reg === 'm' && c.tema == null && c.tipo === 'movido')) n++
  return n + zips.size
}
/** Cuántos temas o archivos. */
export const archivosDe = (cosas: readonly Cosa[]) => new Set(cosas.filter((c) => c.reg !== 'd').map((c) => c.tema ?? `${c.reg}${c.zip ?? c.id}`)).size

/** `suma`: lo hecho de cada parte, sumado (un tema con datos y lugar cuenta dos veces), como lo dice el deshacer entero. */
export interface Hecho extends HistoryUndoResult { parecidos?: number; suma: number }

/** `deAUno`: las que la persona eligió por su renglón (no una tanda ni un tipo entero): de la papelera, son «este lo quiero» (core/identidad/base.ts). */
export async function hacer(db: Db, deps: HistoryDeps, cosas: readonly Cosa[], necesita: ReadonlyMap<string, readonly string[]>, deAUno?: ReadonlySet<string>): Promise<Hecho> {
  const out: Hecho = { done: 0, failed: [], suma: 0 }, volvieron: Cosa[] = [], falto = new Map<string, Cosa>()
  // de a tandas, de la más nueva a la más vieja (`cosas` ya viene así); las copias, de a una: su tanda puede tener otras cosas en el medio
  const lotes = new Map<string, Cosa[]>()
  for (const c of cosas) { const k = `${c.reg}:${c.reg === 'r' ? c.id : c.lote}`, l = lotes.get(k); if (l) l.push(c); else lotes.set(k, [c]) }
  try {
    for (const l of lotes.values()) {
      const van: Cosa[] = []
      for (const c of l) {
        const traba = necesita.get(c.clave)?.map((k) => falto.get(k)).find(Boolean)
        if (!traba) { van.push(c); continue }
        falto.set(c.clave, c)
        out.failed.push({ rel: c.de, error: X.espera(base(traba.de)) })
      }
      if (!van.length) continue
      const r = await deshacerLote(db, deps, van, deAUno)
      out.failed.push(...r.failed)
      if (r.tapasSinCarpeta) out.tapasSinCarpeta = (out.tapasSinCarpeta ?? 0) + r.tapasSinCarpeta
      if (r.parecidos) out.parecidos = (out.parecidos ?? 0) + r.parecidos
      const antes = volvieron.length
      for (const c of van) if (sigue(db, c)) falto.set(c.clave, c); else volvieron.push(c)
      const hechas = volvieron.slice(antes), quedan = new Set(van.filter((c) => falto.has(c.clave)).map((c) => c.tema))
      out.suma += l[0].reg === 'j' ? new Set(hechas.filter((c) => !quedan.has(c.tema)).map((c) => c.tema)).size - (r.tapasSinCarpeta ?? 0) : hechas.length
    }
  } finally {
    volvioLaCarpeta(db, deps, volvieron)
    const n = sacarCreadas(db, deps.rootPath)
    if (n) out.carpetas = n
  }
  out.done = archivosDe(volvieron)
  out.cambios = cuantos(volvieron)
  return out
}

/** Una carpeta vacía que se había sacado y volvió a existir porque volvió un tema: ya no figura como sacada. */
function volvioLaCarpeta(db: Db, deps: HistoryDeps, volvieron: readonly Cosa[]) {
  const dirs = new Map<string, [number, string]>()
  for (const c of volvieron) if (c.reg === 'm' && c.raiz != null) for (let d = dir(c.de); d; d = dir(d)) dirs.set(`${c.raiz}|${d}`, [c.raiz, d])
  const marca = db.prepare('UPDATE empty_dirs_log SET restored_at = ? WHERE root_id = ? AND rel = ? AND restored_at IS NULL')
  for (const [raiz, rel] of dirs.values()) {
    const root = deps.rootPath(raiz)
    if (root && fs.existsSync(path.join(root, ...rel.split('/')))) marca.run(new Date().toISOString(), raiz, rel)
  }
}

async function deshacerLote(db: Db, deps: HistoryDeps, l: Cosa[], deAUno?: ReadonlySet<string>): Promise<Omit<Hecho, 'suma'>> {
  const lote = l[0].lote, ids = new Set(l.map((c) => c.id))
  switch (l[0].reg) {
    case 'j': {
      const r = await deps.changes.undo(lote, ids)
      return { done: 0, failed: r.failed.map((f) => ({ rel: f.rel, error: f.error, ...(f.tuyo ? { tuyo: true } : {}) })), ...(r.sinCarpeta ? { tapasSinCarpeta: r.sinCarpeta } : {}), ...(r.parecidos ? { parecidos: r.parecidos } : {}) }
    }
    case 'm': {
      const r = await deps.organizer.undo(lote, ids)
      return { done: 0, failed: r.failed.map((f) => (r.tuyos?.includes(f.rel) ? { ...f, tuyo: true } : f)) }
    }
    case 't': {
      // elegir todos los renglones de la tanda es deshacerla entera
      const { n } = db.prepare('SELECT COUNT(*) AS n FROM trash_log WHERE batch_id = ?').get(lote) as { n: number }, failed: Hecho['failed'] = []
      const quiere = l.filter((c) => deAUno?.has(c.clave)), aMano = quiere.length < n ? quiere : []
      for (const [cs, mano] of [[aMano, true], [l.filter((c) => !aMano.includes(c)), false]] as const) {
        if (cs.length) failed.push(...(await deps.trash.restore(lote, cs.map((c) => c.tema!), mano)).failed.map((f) => ({ rel: f.rel, error: f.error })))
      }
      return { done: 0, failed }
    }
    case 'r':
      try { deps.replacer.undo(l[0].id); return { done: 1, failed: [] } } catch (e) { return { done: 0, failed: [{ rel: l[0].de, error: (e as Error).message }] } }
    case 'z': return deps.archiveTrash!.undo(lote, [...new Set(l.map((c) => c.zip!))])
    case 'd': return deps.carpetas!.undo(lote, ids)
  }
}
