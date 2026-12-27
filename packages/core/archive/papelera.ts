// "Mandar el comprimido a la papelera" (decisión del 23/10): cuando TODO lo que tiene adentro un ZIP o RAR ya está afuera, en tu
// Música (es lo que la pantalla marca "Ya está afuera"), PAILA ofrece mandarlo a la papelera propia (_PAILA/papelera), con vista
// previa, Historial y restaurar. Nada se borra de verdad. Un rar partido va entero (todas sus partes). Nunca un sample pack.
import fs from 'node:fs'
import path from 'node:path'
import { enPaila, type Db } from '../db'
import { runMovesAsync, type RunOpts } from '../ops/run'
import type { Step } from '../ops/types'
import { trashBatch } from '../safefs'
import { soloLectura, T as J } from '../journal'
import { purgedMsg } from '../purge'
import { H, avisoDeParte, nombres, quitadas } from '../history-text'
import { pruneEmpty } from './extract'
import type { Archives } from '../archives'
import { propuestasRuta } from '../propuestas-rutas'
import { T as R } from '../recovery.textos'
import { num, textos } from '@paila/shared/idioma'
import type { ArchiveTrashPlan, ArchiveTrashResult, CarpetaPapelera, HistoryDetailRow, HistoryEntry, HistoryUndoResult } from '@paila/shared/types'
import { fechaDeStat } from '../fecha-archivo'

/** Lo que guarda el diario de cada paso (si se corta, la recuperación anota igual el Historial). */
export interface TrashedData { batch: number; archiveId: number; rootId: number; rel: string; trashRel: string; size: number; mtime: number }
export interface RestoredData { id: number; archiveId: number | null }

const MB = (n: number) => `${num(Math.round(n / 1e5) / 10)} MB`
// Lo que se muestra (vista previa, Historial). La carpeta de la tanda en la papelera ("…_zip-…") no se traduce.
const P = textos({
  noEsta: { es: 'Ese comprimido ya no está en la biblioteca', en: 'That archive is no longer in the library' },
  samplePack: { es: 'Es un sample pack: PAILA no lo manda a la papelera ni lo toca', en: "It's a sample pack: PAILA doesn't send it to the trash or touch it" },
  noLeido: { es: 'Solo se manda a la papelera un comprimido que PAILA pudo leer entero', en: 'Only an archive PAILA could read all the way through goes to the trash' },
  faltanAfuera: { es: 'Todavía hay temas que no están afuera: el comprimido hace falta', en: "There are still tracks that aren't outside: the archive is still needed" },
  fueraMusica: { es: 'Una parte del comprimido está fuera de tu Música: no se toca', en: "Part of the archive is outside your Music: it isn't touched" },
  falta: { es: (n: string) => `Falta «${n}»: volvé a escanear`, en: (n: string) => `«${n}» is missing: scan again` },
  cambio: { es: 'El comprimido cambió desde la vista previa: no se tocó nada. Volvé a armarla.', en: 'The archive changed since the preview: nothing was touched. Make the preview again.' },
  sinDisco: { es: 'El disco no está conectado: no se tocó nada', en: "The disk isn't connected: nothing was touched" },
  yaNoEsta: { es: 'El comprimido ya no está donde estaba', en: "The archive isn't where it was anymore" },
  enPapelera: { es: 'Ya hay algo en la papelera con ese nombre', en: 'There is already something in the trash with that name' },
  yaRestauro: { es: 'Ya se restauró', en: 'Already restored' },
  discoNo: { es: 'El disco no está conectado', en: "The disk isn't connected" },
  // una carpeta que sacaste de PAILA: lo de ahí ya no se toca, y no frena lo demás
  carpetaQuitada: { es: (nombres: string) => `Está en una carpeta que sacaste de PAILA (${nombres}): ya no se toca`, en: (nombres: string) => `It's in a folder you removed from PAILA (${nombres}): it isn't touched anymore` },
  quedanFuera: {
    es: (k: number, nombres: string) => k === 1 ? `Un comprimido está en una carpeta que sacaste de PAILA (${nombres}): ese queda como está` : `${num(k)} comprimidos están en una carpeta que sacaste de PAILA (${nombres}): esos quedan como están`,
    en: (k: number, nombres: string) => k === 1 ? `One archive is in a folder you removed from PAILA (${nombres}): it stays as it is` : `${num(k)} archives are in a folder you removed from PAILA (${nombres}): those stay as they are`,
  },
  resumen: {
    es: (name: string, others: number, mb: string) => `«${name}»${others > 0 ? ` (y sus otras ${others} partes)` : ''} ya estaba abierto afuera: se mandó a la papelera de PAILA (${mb})`,
    en: (name: string, others: number, mb: string) => `«${name}»${others > 0 ? ` (and its other ${others} ${others === 1 ? 'part' : 'parts'})` : ''} was already opened outside: it was sent to PAILA's trash (${mb})`,
  },
  resumenVarios: {
    es: (k: number, mb: string) => `${num(k)} comprimidos que ya estaban abiertos afuera se mandaron a la papelera de PAILA (${mb})`,
    en: (k: number, mb: string) => `${num(k)} archives that were already opened outside were sent to PAILA's trash (${mb})`,
  },
  aLaPapelera: { es: 'A la papelera', en: 'To the trash' },
  noEstaPapelera: { es: 'Ya no está en la papelera de PAILA', en: "It isn't in PAILA's trash anymore" },
  ocupado: { es: 'Ya hay otro archivo en el lugar original', en: 'There is already another file in the original place' },
})

/** Anota que un comprimido ya está en la papelera de PAILA (también lo usa la recuperación tras un corte). */
export function logArchiveTrashed(db: Db, d: TrashedData) {
  const now = new Date().toISOString()
  db.prepare('INSERT INTO archive_trashed (batch, archive_id, root_id, rel, size, mtime, trash_rel, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(d.batch, d.archiveId, d.rootId, d.rel, d.size, d.mtime, d.trashRel, now)
  // ya no está donde estaba: sale de la lista (si vuelve, el escaneo lo vuelve a anotar)
  db.prepare('UPDATE archives SET missing_at = COALESCE(missing_at, ?) WHERE id = ?').run(now, d.archiveId)
  // con todas sus partes en la papelera, sale de lo que está para aplicar en el mismo momento en que se anota (como un tema: trash.ts)
  const fueron = (db.prepare('SELECT COUNT(*) AS n FROM archive_trashed WHERE batch = ? AND archive_id = ? AND restored_at IS NULL').get(d.batch, d.archiveId) as { n: number }).n
  for (const p of propuestasRuta(db, 'comprimido')) if (p.dato.plan?.archiveId === d.archiveId && p.dato.plan.files.length <= fueron) db.prepare('DELETE FROM propuestas_rutas WHERE id = ?').run(p.id)
}

/** Anota que un comprimido volvió de la papelera a su lugar. */
export function logArchiveRestored(db: Db, d: RestoredData) {
  db.prepare('UPDATE archive_trashed SET restored_at = ? WHERE id = ?').run(new Date().toISOString(), d.id)
  if (d.archiveId != null) db.prepare('UPDATE archives SET missing_at = NULL WHERE id = ?').run(d.archiveId)
}

/** Al abrir tras un corte en medio de mandarlo a la papelera (o de restaurarlo): termina de anotar o deja todo como estaba. */
export function recoverArchiveTrash(db: Db, e: { op: string; src: string; dst: string; data: unknown }, exists: (p: string) => boolean):
  { result: 'completado' | 'no-hecho' | 'revisar'; message: string; annotate?: () => void } {
  const name = path.basename(e.dst)
  if (e.op === 'zip-papelera') {
    if (exists(e.dst)) return { result: 'completado', message: R.yaEnPapeleraAnotado(name), annotate: () => logArchiveTrashed(db, e.data as TrashedData) }
    if (exists(e.src)) return { result: 'no-hecho', message: R.noMandado(name) }
    return { result: 'revisar', message: R.niMusicaNiPapelera(name) }
  }
  if (exists(e.dst)) return { result: 'completado', message: R.yaVolvio(name), annotate: () => logArchiveRestored(db, e.data as RestoredData) }
  if (exists(e.src)) return { result: 'no-hecho', message: R.noRestaurado(name) }
  return { result: 'revisar', message: R.niPapeleraNiLugar(name) }
}

export class ArchiveTrash {
  constructor(private arch: Archives, private rootPath: (rootId: number) => string | null) {}
  private get db() { return this.arch.db }

  /**
   * La vista previa: qué archivos van. Solo si no es un sample pack, PAILA lo pudo leer entero y todos sus temas ya están
   * afuera. No toca nada.
   */
  plan(archiveId: number): ArchiveTrashPlan {
    const s = this.arch.list().find((x) => x.id === archiveId)
    if (!s) throw new Error(P.noEsta)
    if (s.samplePack) throw new Error(P.samplePack)
    if (s.status !== 'ok') throw new Error(P.noLeido)
    if (!s.audio || s.outside !== s.audio) throw new Error(P.faltanAfuera)
    const no = this.arch.faltaAfuera(archiveId)
    if (no) throw new Error(no)
    const { abs, listing } = this.arch.open(archiveId)
    const root = this.rootPath(s.rootId)!
    const files = (listing.volumes.length ? listing.volumes : [abs]).map((v) => {
      const rel = path.relative(root, v).split(path.sep).join('/')
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(P.fueraMusica)
      let st: fs.Stats
      try { st = fs.statSync(v) } catch { throw new Error(P.falta(path.basename(v))) }
      return { rel, size: st.size, mtime: fechaDeStat(st) }
    })
    return { archiveId, archiveRel: s.rel, rootId: s.rootId, files, bytes: files.reduce((n, f) => n + f.size, 0), audio: s.audio, outside: s.outside }
  }

  /** La vista previa de hoy, si es la misma que `plan` (los mismos archivos, del mismo tamaño y fecha); si cambió, error. */
  vigente(plan: ArchiveTrashPlan): ArchiveTrashPlan {
    const now = this.plan(plan.archiveId)
    const same = now.files.length === plan.files.length && now.files.every((f) => plan.files.some((p) => p.rel === f.rel && p.size === f.size && Math.abs(p.mtime - f.mtime) <= 2000))
    if (!same) throw new Error(P.cambio)
    return now
  }

  /** Lo manda a la papelera (llamar con el candado tomado). Si cambió desde la vista previa, no toca nada. Todo en una tanda. */
  async apply(plan: ArchiveTrashPlan): Promise<ArchiveTrashResult> {
    const r = await this.applyMany([plan])
    if (r.failed.length && !r.done && r.failed.every((f) => f.antes)) throw new Error(r.failed[0].error)
    return { batch: r.batch ?? 0, done: r.done, failed: r.failed.map(({ name, error }) => ({ name, error })), bytes: r.bytes }
  }

  /**
   * Varios comprimidos en una sola tanda (el Aplicar único, core/aplicar.ts): cada uno se vuelve a revisar (que siga todo afuera, que
   * no sea un sample pack, que sus archivos sean los de la vista previa) y el que cambió no se toca y vuelve con el motivo. Un rar
   * partido a medias queda inservible: si una parte no pudo, las de ese comprimido que ya se movieron vuelven; y lo mismo si se canceló con
   * uno por la mitad (`correr`: para entre un archivo y el siguiente). `antes`: falló antes de mover nada.
   */
  async applyMany(plans: ArchiveTrashPlan[], correr: RunOpts<TrashedData> = {}): Promise<{ batch: number | null; done: number; bytes: number; hechos: number[]; failed: { archiveId: number; name: string; error: string; antes?: boolean }[]; carpetas?: CarpetaPapelera[] }> {
    if (soloLectura()) throw new Error(J.soloLectura)
    const batch = Date.now()
    const folder = trashBatch(`zip-${batch}`)
    const failed: { archiveId: number; name: string; error: string; antes?: boolean }[] = []
    const steps: Step<TrashedData>[] = [], mirados = new Set<number>()
    // justo antes de mover el primer archivo de cada comprimido: lo de adentro está afuera, en el disco, y se lee (core/la-que-queda.ts)
    const antes = (s: Step<TrashedData>) => { const id = s.data.archiveId; const no = mirados.has(id) ? null : this.arch.faltaAfuera(id); if (!no) mirados.add(id); return no }
    for (const plan of plans) {
      try {
        this.vigente(plan)
        if (!this.rootPath(plan.rootId)) throw new Error(P.sinDisco)
      } catch (e) { failed.push({ archiveId: plan.archiveId, name: path.posix.basename(plan.archiveRel), error: (e as Error).message, antes: true }); continue }
      const root = this.rootPath(plan.rootId)!
      for (const f of plan.files) {
        const trashRel = `_PAILA/papelera/${folder}/${f.rel}`
        steps.push({ kind: 'sacar', op: 'zip-papelera', rootId: null, fileId: null, src: path.join(root, ...f.rel.split('/')), dst: path.join(root, ...trashRel.split('/')),
          size: f.size, mtime: f.mtime, data: { batch, archiveId: plan.archiveId, rootId: plan.rootId, rel: f.rel, trashRel, size: f.size, mtime: f.mtime },
          missing: P.yaNoEsta, taken: P.enPapelera })
      }
    }
    if (!steps.length) return { batch: null, done: 0, bytes: 0, hechos: [], failed }
    const r = await runMovesAsync<TrashedData>(this.db, steps, { rootPath: this.rootPath, annotate: (s) => logArchiveTrashed(this.db, s.data), antes }, correr)
    const malos = new Set(r.failed.map((f) => f.step.data.archiveId))
    // al cancelar, a lo sumo uno quedó con partes acá y partes allá: vuelve entero
    const cortado = r.cancelled ? plans.find((p) => { const n = r.done.filter((s) => s.data.archiveId === p.archiveId).length; return n > 0 && n < p.files.length && !malos.has(p.archiveId) }) : undefined
    failed.push(...r.failed.map((f) => ({ archiveId: f.step.data.archiveId, name: path.posix.basename(f.step.data.rel), error: f.error })))
    if (r.done.some((s) => malos.has(s.data.archiveId))) {
      const back = await this.undo(batch, [...malos])
      failed.push(...back.failed.map((f) => ({ archiveId: -1, name: path.posix.basename(f.rel), error: f.error })))
    }
    if (cortado) {
      const back = await this.undo(batch, [cortado.archiveId])
      failed.push(...back.failed.map((f) => ({ archiveId: cortado.archiveId, name: path.posix.basename(f.rel), error: f.error })))
    }
    const quedan = r.done.filter((s) => !malos.has(s.data.archiveId) && s.data.archiveId !== cortado?.archiveId)
    // la carpeta exacta que se creó, por disco: «Borrar definitivo» borra solo esa (core/purge.ts, purgeCarpetas)
    const carpetas = [...new Set(quedan.map((s) => s.data.rootId))].map((rootId) => ({ rootId, carpeta: folder }))
    return { batch: quedan.length ? batch : null, done: quedan.length, bytes: quedan.reduce((n, s) => n + s.data.size, 0), hechos: [...new Set(quedan.map((s) => s.data.archiveId))], failed, carpetas }
  }

  /** Las tandas, para el Historial (kind 'comprimido-papelera'). */
  history(): HistoryEntry[] {
    // todas las carpetas de música de la tanda (de las que falta restaurar): con comprimidos de dos discos, antes miraba una sola (m12)
    // lo de una carpeta que sacaste de PAILA es «de afuera» también si después se borró para siempre: no se cuenta como borrado (`idos`
    // es solo de las carpetas que siguen), igual que un tema de la papelera (core/history-files.ts; revisión de E192)
    const sinVolver = 'restored_at IS NULL', dentro = enPaila('root_id'), quitada = `${sinVolver} AND NOT ${dentro}`
    const rows = this.db.prepare(`SELECT batch, GROUP_CONCAT(DISTINCT CASE WHEN ${sinVolver} AND purged_at IS NULL AND ${dentro} THEN root_id END) AS roots, MIN(rel) AS rel, MIN(at) AS at, COUNT(*) AS n,
      COUNT(DISTINCT archive_id) AS k, SUM(size) AS bytes, SUM(restored_at IS NOT NULL) AS restored, MIN(CASE WHEN ${sinVolver} AND ${dentro} THEN purged_at END) AS purged,
      SUM(${sinVolver} AND purged_at IS NOT NULL AND ${dentro}) AS idos, SUM(${quitada}) AS fuera, COUNT(DISTINCT CASE WHEN ${quitada} THEN archive_id END) AS kFuera,
      GROUP_CONCAT(DISTINCT CASE WHEN ${quitada} THEN root_id END) AS rootsFuera FROM archive_trashed GROUP BY batch ORDER BY batch`).all() as
      { batch: number; roots: string | null; rel: string; at: string; n: number; k: number; bytes: number; restored: number; purged: string | null; idos: number; fuera: number; kFuera: number; rootsFuera: string | null }[]
    const q = quitadas(this.db)
    return rows.map((b) => {
      // lo que se borró para siempre (se vació la papelera) no vuelve ni frena lo demás (D229), y lo de una carpeta que sacaste de PAILA
      // queda como está: `vivos` es lo que se puede traer
      const vivos = b.n - b.restored - b.idos - b.fuera
      const agotada = vivos === 0 && b.restored === 0 // nunca volvió nada, y lo que quedaba se borró o es de la carpeta quitada
      const undone = vivos === 0 && !agotada
      const alguno = (b.roots ?? '').split(',').filter(Boolean).some((id) => !!this.rootPath(Number(id)))
      const lasQuitadas = nombres(q, (b.rootsFuera ?? '').split(',').filter(Boolean).map(Number))
      const whyNot = undone ? P.yaRestauro : agotada ? (b.idos ? purgedMsg(b.purged!) : P.carpetaQuitada(lasQuitadas)) : !alguno ? P.discoNo : null
      const name = path.posix.basename(b.rel), aviso = b.fuera ? P.quedanFuera(b.kFuera, lasQuitadas) : null
      const e: HistoryEntry = { kind: 'comprimido-papelera', id: b.batch, at: b.at, files: b.n, undone, canUndo: !whyNot, whyNot,
        summary: b.k > 1 ? P.resumenVarios(b.k, MB(b.bytes)) : P.resumen(name, b.n - 1, MB(b.bytes)), note: agotada ? null : aviso,
        ...(b.idos ? { borrados: b.idos } : {}), ...(agotada ? { agotada } : {}) }
      if (aviso && agotada) avisoDeParte.set(e, aviso)
      return e
    })
  }

  historyDetail(batch: number): HistoryDetailRow[] {
    const rs = this.db.prepare('SELECT rel, restored_at IS NOT NULL AS restored, restored_at IS NULL AND purged_at IS NOT NULL AS ido FROM archive_trashed WHERE batch = ? ORDER BY rel').all(batch) as { rel: string; restored: number; ido: number }[]
    return rs.map((r) => ({ name: path.posix.basename(r.rel), folder: path.posix.dirname(r.rel), what: r.ido ? H.borradoSiempre : P.aLaPapelera, before: null, after: null, undone: !!r.restored }))
  }

  /** Restaurar: cada archivo vuelve a su lugar (de la tanda, o solo de esos comprimidos). Si ya hay otro ahí, no se pisa nada. */
  async undo(batch: number, archiveIds?: number[]): Promise<HistoryUndoResult> {
    const solo = archiveIds ? ` AND archive_id IN (${archiveIds.map(Number).join(',') || '-1'})` : ''
    const rs = this.db.prepare(`SELECT id, archive_id AS archiveId, root_id AS rootId, rel, trash_rel AS trashRel, purged_at AS purged FROM archive_trashed WHERE batch = ? AND restored_at IS NULL AND ${enPaila('root_id')}${solo}`).all(batch) as
      { id: number; archiveId: number | null; rootId: number; rel: string; trashRel: string; purged: string | null }[]
    const out: HistoryUndoResult = { done: 0, failed: [] }
    const steps: Step<RestoredData>[] = []
    const raiz = new Map<number, string>() // de cada uno, su carpeta de música: hasta dónde sacar carpetas vacías de la papelera (m12)
    for (const r of rs) {
      if (r.purged) { out.borrados = (out.borrados ?? 0) + 1; continue } // se borró para siempre: no vuelve, y no es una falla (D229)
      const root = this.rootPath(r.rootId)
      if (!root) { out.failed.push({ rel: r.rel, error: P.discoNo }); continue }
      raiz.set(r.id, root)
      steps.push({ kind: 'sacar', op: 'zip-restaurar', rootId: null, fileId: null, src: path.join(root, ...r.trashRel.split('/')), dst: path.join(root, ...r.rel.split('/')),
        data: { id: r.id, archiveId: r.archiveId }, missing: P.noEstaPapelera, taken: P.ocupado })
    }
    const r = await runMovesAsync<RestoredData>(this.db, steps, { rootPath: this.rootPath, annotate: (s) => logArchiveRestored(this.db, s.data),
      after: (s) => { const root = raiz.get(s.data.id); if (root) pruneEmpty(root, path.dirname(s.src)) } })
    out.done = r.done.length
    out.failed.push(...r.failed.map((f) => ({ rel: path.basename(f.step.dst!), error: f.error })))
    return out
  }
}
