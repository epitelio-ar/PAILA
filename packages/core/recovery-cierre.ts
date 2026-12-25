// Cerrar «para revisar» algo que quedó a medias y PAILA no va a poder terminar: porque la causa no se arregla sola (recovery.ts) o porque lo pide
// la persona, que siempre tiene esa salida (el botón «Dejar para revisar» del aviso de Inicio). Cerrar no toca ningún archivo: dice dónde quedó
// cada cosa, y la papelera no se lo lleva hasta que la persona toca «Entendido» (journal.ts, sinRevisar). Tests: tests/recovery-cierre.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { OpJournal, type JournalEntry } from './journal'
import { fallasDe } from './sin-terminar'
import { T } from './recovery.textos'

/** El nombre del archivo de una ruta relativa ("/") o completa de Windows ("\\"). */
export const fileName = (p: string | null) => (p ?? '').split(/[\\/]/).pop() ?? ''

/** Dónde está hoy cada cosa de la anotación, en palabras (empieza con un espacio), o '' si no hay nada que decir. */
export function dondeQuedo(e: JournalEntry, rootPath: (rootId: number) => string | null): string {
  const root = e.rootId != null ? rootPath(e.rootId) : ''
  const d = (e.data ?? {}) as { oldTrashRel?: string; newTrashRel?: string }
  const son = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))]
  const apartado = son([d.oldTrashRel, d.newTrashRel]), otros = son([e.src, e.dst])
  if (root == null) return T.enElDisco((apartado.length ? apartado : otros).join(' · '))
  const esta = (rel: string) => fs.existsSync(e.rootId != null ? path.join(root, ...rel.split('/')) : rel)
  const guardado = apartado.filter(esta), quedo = guardado.length ? [] : otros.filter(esta)
  return (guardado.length ? (e.op === 'reemplazo' ? T.originalEn : T.apartadoEn)(guardado.join(' · ')) : quedo.length ? T.quedoEn(quedo.join(' · ')) : '')
    + (e.backup && fs.existsSync(e.backup) ? T.hayCopia(e.backup) : '')
}

/** «Dejar para revisar»: cierra esas anotaciones sin tocar ningún archivo. Con el candado tomado, así ninguna está en marcha. */
export function dejarParaRevisar(db: Db, ids: number[], rootPath: (rootId: number) => string | null) {
  const journal = new OpJournal(db), pedidas = new Set(ids)
  for (const e of journal.open()) {
    if (!pedidas.has(e.id)) continue
    journal.resolve(e.id, 'revisar', T.aMano(fileName(e.dst ?? e.src)) + dondeQuedo(e, rootPath))
    fallasDe(db).delete(e.id)
  }
}
