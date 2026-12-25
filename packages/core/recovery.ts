// Recuperación al abrir PAILA: si la vez anterior se cortó en medio de una operación (luz, cuelgue, cierre forzado),
// el diario (core/journal.ts) tiene anotado lo que quedó a medias. Acá se mira dónde quedó cada archivo y se deja todo
// consistente: si ya estaba en su lugar nuevo se completa la anotación; si no se llegó a mover, se da por no hecho; si una
// escritura de tags quedó a medias, el archivo vuelve a como estaba (core/recovery-tags.ts). Nunca se borra un
// archivo de la persona: lo que haya que sacar del medio va a la papelera de PAILA.
import fs from 'node:fs'
import path from 'node:path'
import { OpJournal, soloLectura, type JournalEntry, type RecoveryResult } from './journal'
import { logMove, logMoveUndo, type MoveData } from './organizer'
import { logRestore, logTrash, type TrashData } from './trash'
import { esLaSobra, logReplaceUndo, type ReplaceUndoData, type Sobra } from './replace'
import { markPurged } from './purge'
import { discoPresente } from './volumes'
import { anotarFalla } from './fallas'
import { causaDe, esPasajera, fraseDe, type Causa } from './causas'
import { seRinde } from './reintento'
import { anotarIntento, fallasDe } from './sin-terminar'
import { dondeQuedo, fileName } from './recovery-cierre'
import { logAdded, type AddData } from './inboxadd'
import { recoverExtract } from './archive/extract'
import { recoverArchiveTrash } from './archive/papelera'
import { recoverStems } from './stems/separar'
import { moveNoClobber, sacarTemporal, trashBatch } from './safefs'
import { Playlists } from './playlists'
import type { Db } from './db'
import { OP_KIND } from './ops/types'
import { sameFile } from './ops/checks'
import { recoverCopy } from './ops/copy'
import { recoverTags } from './recovery-tags'
import { workDir } from './changes-file'
import type { RecoveryItem, RecoveryReport } from '@paila/shared/types'
import { OP_NAME, T } from './recovery.textos'

export interface RecoveryDeps {
  /** Carpeta de música (ruta de hoy) de un disco conectado, o null. */
  rootPath: (rootId: number) => string | null
  ffmpeg: string
  /** Carpeta de las copias de resguardo (userData/resguardo): lo que quede ahí sin anotación pendiente se limpia. */
  backupDir?: string
  /** Carpetas de trabajo de PAILA (conversiones a medio hacer): se vacían. */
  workDirs?: string[]
  /** Donde la Bandeja abre los ZIP: lo que quede ahí es una copia de PAILA (no se vacía al abrir: la Bandeja la sigue usando). */
  inboxWork?: string
}

/** ¿Existe exactamente con ese nombre? (Windows no distingue mayúsculas: "a.mp3" y "A.mp3" serían el mismo archivo.) */
function existsExact(p: string): boolean {
  try { return fs.readdirSync(path.dirname(p)).includes(path.basename(p)) } catch { return false }
}

/** Saca carpetas vacías desde `dir` hacia arriba, sin pasar de `root`. Nunca algo con contenido. */
function pruneEmpty(root: string, dir: string) {
  let cur = dir
  while (cur.length > root.length && cur.toLowerCase().startsWith(root.toLowerCase())) {
    try { if (fs.readdirSync(cur).length) return; fs.rmdirSync(cur) } catch { return }
    cur = path.dirname(cur)
  }
}

/**
 * Qué hacer con una operación a medias. `annotate` = lo que faltaba guardar en la base (se guarda junto con la
 * resolución, en una sola transacción: un segundo corte no lo anota dos veces); `after` = limpieza que va recién cuando
 * la resolución ya quedó anotada.
 */
interface Outcome { result: RecoveryResult; message: string; annotate?: () => void; after?: () => void }

export interface RecoverOpts {
  /**
   * Con la app abierta (cuando vuelve un disco): solo las anotaciones de estos discos (y las de la Bandeja, que no son de
   * ningún disco de la biblioteca), y sin vaciar las carpetas de trabajo ni las copias de resguardo, que una operación en
   * segundo plano podría estar usando. Tiene que correr con el candado de operaciones tomado. `sin`: las que no se prueban esta vez.
   */
  live?: { roots: number[]; sin?: ReadonlySet<number> }
}

/** ¿Está el disco de esta anotación? (Lo de afuera de tu Música guarda rutas completas; de una copia se mira solo el destino.) */
const suDisco = (e: JournalEntry, deps: RecoveryDeps) => {
  const afuera = e.rootId != null ? [] : e.op === 'copia' ? [e.dst] : [e.src, e.dst]
  return () => (e.rootId == null || deps.rootPath(e.rootId) != null) && afuera.every((p) => !p || discoPresente(p))
}

/**
 * Queda abierta para la próxima vez. Lo demás se confirma antes de cerrarlo: un tropiezo de la red, de un cable o del antivirus dice lo mismo que
 * una falla de verdad. Un nombre que Windows no acepta y un disco protegido no cambian por probar de nuevo.
 */
const seSigueProbando = (causa: Causa, antes: number) => esPasajera(causa) || (causa !== 'nombre' && causa !== 'solo-lectura' && !seRinde(causa, antes + 1))

/**
 * Revisa el diario y resuelve lo que quedó a medias. Correr al abrir, antes de escanear o analizar, o con la app abierta
 * cuando vuelve un disco (`opts.live`), siempre sin ninguna operación en marcha. Devuelve el aviso para la persona.
 * Cada anotación va por su lado: si una no se puede terminar por algo que se arregla solo (causas.ts: la base ocupada, el archivo tomado por
 * otro programa o que dejó de responder, el disco lleno o que se fue), queda abierta con su motivo para la próxima vez, y se sigue con las
 * demás (cuántas veces: core/sin-terminar.ts). Lo que no se va a arreglar solo se cierra «para revisar», diciendo dónde quedó cada cosa.
 */
export async function recover(db: Db, deps: RecoveryDeps, opts: RecoverOpts = {}): Promise<RecoveryReport> {
  const bootAt = new Date().toISOString()
  if (soloLectura()) return report(db, bootAt) // abierta solo para mirar: no termina ni vuelve atrás nada en el disco
  const journal = new OpJournal(db)
  const playlists = new Playlists(db, () => null)
  const live = opts.live ? new Set(opts.live.roots) : null
  for (const e of journal.open()) {
    if (live && ((e.rootId != null && !live.has(e.rootId)) || opts.live!.sin?.has(e.id))) continue
    let out: Outcome | null
    const presente = suDisco(e, deps)
    try {
      try {
        out = await resolveOne(db, deps, playlists, journal, e)
        if (out) journal.resolve(e.id, out.result, out.message, out.annotate)
      } catch (err) {
        if (!db.isOpen || !presente()) throw err
        const causa = causaDe(err)
        if (seSigueProbando(causa, fallasDe(db).get(e.id)?.veces ?? 0)) throw err
        anotarFalla('terminar lo que quedó a medias (queda para revisar)', err)
        out = { result: 'revisar', message: T.noResuelto(fileName(e.dst ?? e.src), fraseDe(err, causa)) + dondeQuedo(e, deps.rootPath) }
        journal.resolve(e.id, out.result, out.message)
      }
    } catch (err) {
      if (!db.isOpen) throw err // PAILA se cerró en el medio: se revisa al abrir
      anotarFalla('terminar lo que quedó a medias (se vuelve a probar)', err)
      anotarIntento(db, e.id, err, causaDe(err), presente, e.rootId != null ? deps.rootPath(e.rootId) : e.dst && path.dirname(e.dst))
      continue
    }
    fallasDe(db).delete(e.id)
    try { out?.after?.() } catch { /* era solo limpieza */ } // sin `out`: el disco no está, se vuelve a mirar la próxima vez
  }
  if (!live) try { cleanLeftovers(db, deps) } catch (err) { anotarFalla('limpiar lo que quedó de una corrida cortada', err) }
  return report(db, bootAt)
}

/**
 * Los discos (carpetas de música) que tienen algo a medias sin resolver, y si hay algo a medias de la Bandeja cuyo disco
 * ya está (lo de la Bandeja guarda rutas completas: alcanza con mirar si está la unidad). `sin`: las anotaciones que no cuentan.
 */
export function pendingRoots(db: Db, sin?: ReadonlySet<number>): { roots: number[]; outside: boolean } {
  const rows = (db.prepare('SELECT id, op, root_id AS r, src_rel AS src, dst_rel AS dst FROM op_journal WHERE recovered_at IS NULL').all() as { id: number; op: string; r: number | null; src: string | null; dst: string | null }[]).filter((x) => !sin?.has(x.id))
  const drive = (p: string | null) => !!p && discoPresente(p)
  // una copia hacia afuera se resuelve con solo mirar el destino (el tema de origen no se tocó)
  return { roots: [...new Set(rows.filter((x) => x.r != null).map((x) => x.r!))], outside: rows.some((x) => x.r == null && (x.op === 'copia' || drive(x.src)) && drive(x.dst)) }
}

async function resolveOne(db: Db, deps: RecoveryDeps, playlists: Playlists, journal: OpJournal, e: JournalEntry): Promise<Outcome | null> {
  const root = e.rootId != null ? deps.rootPath(e.rootId) : null
  if (e.rootId != null && !root) return null
  const abs = (rel: string) => path.join(root!, ...rel.split('/'))
  const base = fileName
  const aLaPapelera = (d: { replacementId: number; newRel: string }) => moveNoClobber(abs(d.newRel), abs(`_PAILA/papelera/${trashBatch(`reemplazo-${d.replacementId}-recuperado`)}/${d.newRel}`))
  const kind = OP_KIND[e.op] as string | undefined

  // lo que PAILA copiaba afuera (pendrive, celular, archivos de otros programas): la copia temporal es de PAILA
  if (kind === 'copiar') return recoverCopy(db, { fileId: e.fileId, src: e.src, dst: e.dst!, data: e.data, startedAt: e.startedAt }, { aMedias: T.copiaAMedias, hecha: T.copiaHecha, noHecha: T.copiaNoHecha })

  // fuera de la biblioteca (la Bandeja): rutas completas; si su disco no está, se mira la próxima vez
  if (kind === 'sacar') {
    const src = e.src!, dst = e.dst!
    if (!discoPresente(src) || !discoPresente(dst)) return null
    if (e.op === 'abrir' || e.op === 'deshacer-abrir') return recoverExtract(db, { op: e.op, src, dst, data: e.data }, existsExact)
    if (e.op === 'zip-papelera' || e.op === 'zip-restaurar') return recoverArchiveTrash(db, { op: e.op, src, dst, data: e.data }, existsExact)
    if (e.op === 'separar' || e.op === 'deshacer-separar') return recoverStems(db, { op: e.op, src, dst, data: e.data }, existsExact)
    // un tema que la Bandeja pasaba a tu Música: además se anota en el Historial (con deshacer)
    const added = (e.data as Partial<AddData> | null)?.added
    const dir = path.basename(path.dirname(dst)) // usados/ o no-sirvió/: nombres de carpetas, no se traducen
    const done = () => { if (added) logAdded(db, e.data as AddData); else db.prepare('DELETE FROM inbox_items WHERE path = ?').run(src) }
    if (existsExact(src) && existsExact(dst)) {
      // entre discos: la copia ya estaba y faltaba sacar el original. Si quedó igual, el original es de más.
      if (fs.statSync(src).size !== fs.statSync(dst).size) { fs.rmSync(dst, { force: true }); return { result: 'no-hecho', message: T.bandejaAMedias(base(src), dir) } }
      const workDir = !!deps.inboxWork && path.resolve(src).toLowerCase().startsWith(path.resolve(deps.inboxWork).toLowerCase() + path.sep)
      if (workDir) return { result: 'completado', message: T.yaEstabaEn(base(src), dir), annotate: done, after: () => fs.rmSync(src, { force: true }) }
      return { result: 'revisar', message: T.enLasDos(base(src), dir) }
    }
    if (existsExact(src)) return { result: 'no-hecho', message: T.sigueBandeja(base(src)) }
    if (existsExact(dst)) return { result: 'completado', message: T.yaEstabaEn(base(src), dir), annotate: done }
    return { result: 'revisar', message: T.niBandejaNi(base(src), dir) }
  }

  switch (e.op) {
    case 'organizar': case 'limpieza': case 'deshacer-organizar': case 'papelera': case 'restaurar': {
      const src = abs(e.src!), dst = abs(e.dst!), name = base(e.src)
      if (existsExact(src)) { pruneEmpty(root!, path.dirname(dst)); return { result: 'no-hecho', message: T.noSeMovio(name) } }
      if (!existsExact(dst)) return { result: 'revisar', message: T.niUnoNiOtro(name, e.src!, e.dst!) }
      // El archivo ya está en su lugar nuevo: falta anotarlo (el corte fue justo después de mover).
      const annotate = () => {
        if (e.op === 'papelera') logTrash(db, playlists, e.data as TrashData)
        else if (e.op === 'restaurar') logRestore(db, playlists, e.data as { logId: number; fileId: number; moves: { playlist_id: number; position: number }[] })
        else if (e.op === 'deshacer-organizar') logMoveUndo(db, e.data as { logId: number; fileId: number | null; fromRel: string })
        else logMove(db, e.data as MoveData)
      }
      const where = e.op === 'papelera' ? T.aLaPapelera : e.op === 'restaurar' ? T.aSuLugar : T.a(e.dst!)
      return { result: 'completado', message: T.yaSeMovio(name, where), annotate }
    }

    case 'tags': case 'deshacer-tags': return recoverTags(e, root!, deps.ffmpeg, journal)

    case 'reemplazo': {
      const d = e.data as { replacementId: number; oldRel: string; oldTrashRel: string; newRel: string; sobra?: Sobra }
      const n = base(d.oldRel), lugar = abs(d.oldRel), nueva = abs(d.newRel), mismoLugar = sameFile(lugar, nueva)
      // lo que hay donde iba la copia nueva se saca solo si es la que dejó aquel intento; si es otra cosa, no se toca y se dice
      const sobra = esLaSobra(nueva, d.sobra), otro = !sobra && fs.existsSync(nueva), aviso = otro && !mismoLugar ? T.noEsLaCopia(base(d.newRel)) : ''
      if (!existsExact(abs(d.oldTrashRel))) {
        // el original nunca salió de su lugar, o ya volvió y solo faltaba sacar la copia nueva, que otro programa tenía tomada
        if (!fs.existsSync(lugar) || (mismoLugar && d.sobra && sobra)) return { result: 'revisar', message: T.sinOriginal(n, d.oldRel) }
        if (d.sobra && sobra) aLaPapelera(d)
        return { result: 'no-hecho', message: T.noReemplazo(n) + (d.sobra ? aviso : '') }
      }
      // A medias: el original está en la papelera y la copia nueva (si llegó a copiarse) puede estar incompleta. Se vuelve atrás:
      // la copia nueva va a la papelera (nunca se borra) y el original vuelve a su lugar. El archivo elegido sigue donde estaba.
      if (sobra) aLaPapelera(d)
      if (fs.existsSync(lugar)) return { result: 'revisar', message: T.lugarOcupado(n, d.oldTrashRel) }
      moveNoClobber(abs(d.oldTrashRel), lugar)
      return { result: 'vuelto-atras', message: sobra ? T.reemplazoVuelto(n) : T.noReemplazo(n) + aviso }
    }

    case 'deshacer-reemplazo': {
      const d = e.data as ReplaceUndoData
      if (!existsExact(abs(d.newTrashRel))) return { result: 'no-hecho', message: T.noDeshizo(base(d.curRel)) }
      if (existsExact(abs(d.oldTrashRel))) {
        // Solo se había hecho el primer paso: el archivo de hoy vuelve a su lugar.
        moveNoClobber(abs(d.newTrashRel), abs(d.curRel))
        return { result: 'vuelto-atras', message: T.deshacerVuelto(base(d.curRel)) }
      }
      if (!existsExact(abs(d.target))) return { result: 'revisar', message: T.sinOriginal(base(d.curRel), d.target) }
      return { result: 'completado', message: T.yaDeshecho(base(d.curRel)), annotate: () => logReplaceUndo(db, d) }
    }

    case 'vaciar': {
      const rels = (e.data as { rels: string[] }).rels
      const gone = rels.filter((r) => !fs.existsSync(abs(r)))
      return {
        result: 'completado', annotate: () => markPurged(db, e.rootId!, gone),
        message: T.vaciando(gone.length, rels.length),
      }
    }
  }
  return { result: 'revisar', message: T.desconocida(e.op) }
}

/** Copias de resguardo sin anotación pendiente y conversiones a medio hacer: son archivos de trabajo de PAILA, no de la persona. */
function cleanLeftovers(db: Db, deps: RecoveryDeps) {
  if (deps.backupDir && fs.existsSync(deps.backupDir)) {
    // se conservan las que siguen anotadas (disco desconectado) y las que la recuperación no pudo usar (para revisar a mano)
    const keep = new Set((db.prepare("SELECT backup FROM op_journal WHERE backup IS NOT NULL AND (recovered_at IS NULL OR result = 'revisar')").all() as { backup: string }[])
      .map((r) => path.resolve(r.backup).toLowerCase()))
    for (const n of fs.readdirSync(deps.backupDir)) {
      const p = path.join(deps.backupDir, n)
      if (!keep.has(path.resolve(p).toLowerCase())) sacarTemporal(p, 'copias de resguardo que sobran')
    }
  }
  for (const dir of deps.workDirs ?? []) {
    try { for (const n of fs.readdirSync(dir)) sacarTemporal(path.join(dir, n), 'carpetas de trabajo') } catch { /* no existe */ }
  }
  // los temporales de las escrituras de tags (_PAILA/escribiendo de cada disco): sin anotación pendiente, son de PAILA y sobran
  const busy = new Set((db.prepare('SELECT data FROM op_journal WHERE recovered_at IS NULL AND data IS NOT NULL').all() as { data: string }[])
    .map((r) => { try { return String((JSON.parse(r.data) as { tmp?: string }).tmp ?? '').toLowerCase() } catch { return '' } }))
  for (const { id } of db.prepare('SELECT id FROM roots').all() as { id: number }[]) {
    const root = deps.rootPath(id)
    if (!root) continue
    const dir = workDir(root)
    try { for (const n of fs.readdirSync(dir)) if (!busy.has(path.join(dir, n).toLowerCase())) sacarTemporal(path.join(dir, n), 'temporales de tags') } catch { /* no existe */ }
  }
}

/** Qué puede hacer la persona con lo que PAILA dejó de probar cada rato. */
const consejo = (c: Causa) => (c === 'tomado' ? T.sueltalo : c === 'sin-lugar' ? T.haceLugar : c === 'sin-respuesta' ? T.miraElDisco : T.probaVos)

/**
 * Lo que la persona todavía no vio: lo resuelto (sin "Entendido") y lo que sigue pendiente porque falta un disco.
 * `bootAt`: cuándo se abrió PAILA; lo empezado después es una operación en marcha ahora, no algo a medias (salvo lo que ya se sabe que
 * quedó sin terminar). Si el disco está o no se mira en el momento.
 */
export function report(db: Db, bootAt: string): RecoveryReport {
  const sinTerminar = fallasDe(db)
  const rows = db.prepare(
    `SELECT id, op, src_rel AS src, dst_rel AS dst, started_at AS startedAt, recovered_at AS recoveredAt, result, message
     FROM op_journal WHERE seen_at IS NULL ORDER BY id`,
  ).all() as { id: number; op: string; src: string | null; dst: string | null; startedAt: string; recoveredAt: string | null; result: RecoveryResult | null; message: string | null }[]
  const items: RecoveryItem[] = rows.filter((r) => r.recoveredAt || r.startedAt < bootAt || sinTerminar.has(r.id)).map((r) => {
    const base = { id: r.id, op: OP_NAME[r.op] ?? r.op, startedAt: r.startedAt }, n = fileName(r.src ?? r.dst), f = sinTerminar.get(r.id)
    if (r.recoveredAt) return { ...base, result: r.result!, message: r.message ?? '' }
    if (!f?.presente()) return { ...base, result: 'pendiente', message: T.pendiente(n) }
    return f.dejada ? { ...base, result: 'dejado', message: T.dejado(n, f.motivo, consejo(f.causa)) } : { ...base, result: 'sin-terminar', message: T.sinTerminar(n, f.motivo) }
  })
  return { items, pending: items.filter((i) => i.result === 'pendiente' || i.result === 'sin-terminar' || i.result === 'dejado').length }
}

/**
 * "Entendido": lo que mostró ese aviso (`ids`) no se vuelve a mostrar, y se deja de cuidar. Nada más: lo que se resolvió después de que la
 * persona lo leyó no lo vio. Lo pendiente sigue apareciendo hasta resolverse.
 */
export function markSeen(db: Db, ids: number[]) {
  const visto = db.prepare('UPDATE op_journal SET seen_at = ? WHERE id = ? AND recovered_at IS NOT NULL AND seen_at IS NULL'), ahora = new Date().toISOString()
  for (const id of ids) visto.run(ahora, id)
  // Lo ya visto no hace falta guardarlo: la historia de cada cosa está en sus propios registros. Lo que quedó "para revisar"
  // se guarda (su copia de resguardo también).
  db.prepare("DELETE FROM op_journal WHERE seen_at IS NOT NULL AND result != 'revisar'").run()
}
