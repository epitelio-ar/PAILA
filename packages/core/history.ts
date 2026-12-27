// Historial único: junta en una sola lista todo lo que PAILA hizo sobre archivos (tags y nombres, papelera, organizador,
// limpieza de Espacio, reemplazos, conversiones y "Mejorar playlist"), y lo copiado afuera (pendrive, celular, otros programas:
// history-copies.ts), del más nuevo al más viejo.
// Leer es solo lectura sobre los registros de cada módulo; deshacer llama al deshacer que ya tiene cada uno. Cada tipo de
// tanda se arma en su archivo: history-files.ts (tags, papelera, organizador) y history-replace.ts (reemplazos y
// conversiones); los textos comunes, en history-text.ts. Las partes de cada Aplicar van juntas y cada tanda sabe qué vino después y la
// toca: deshacerla deshace antes eso, de lo más nuevo a lo más viejo, y al final se sacan las carpetas vacías que había creado PAILA
// (core/history-cadena.ts, core/restos.ts). "Volver a como estaba": un punto por cada Aplicar (`puntos`, `volver`). Lo que se borró
// para siempre no frena ni es una falla: se deshace lo demás y el resultado dice cuántos archivos no volvieron (D229).
import type { Db } from './db'
import type { Changes } from './changes'
import type { Trash } from './trash'
import type { Organizer } from './organizer'
import type { Replacer } from './replace'
import type { Improver } from './improve'
import { purgeEntries, purgeId, purgedFiles } from './purge'
import { idioma } from '@paila/shared/idioma'
import type { HistoryDetail, HistoryDetailRow, HistoryEntry, HistoryKind, HistoryPunto, HistoryRef, HistoryUndoResult } from '@paila/shared/types'
import { agrupar, clave, encadenar, huellasAlDia, puntos, tandasAplicar } from './history-cadena'
import { C } from './history-cadena.textos'
import { cambiosHechos, cuentas } from './history-cuenta'
import { DeshacerPartes } from './deshacer-partes'
import { porPartes } from './deshacer-renglones'
import { sacarCreadas } from './restos'
import { temasBorrados } from './borrados'
import { EmptyDirs } from './emptydirs'
import { gainText } from './foldercover'
import { seratoText } from './seratotag'
import { FIELD, H, bare, base, cap, dirOf } from './history-text'
import { moveEntries, tagEntries, trashEntries } from './history-files'
import { repGroups, replacementEntries } from './history-replace'
import { copyDetail, copyEntries } from './history-copies'
import { listBackups } from './ops/backup'
import { consultaFirma } from './history-firma'
import { deshacerJuntada, juntadaDetalle, juntadasHistorial } from './requests-juntar'

export interface HistoryDeps {
  changes: Changes
  trash: Trash
  organizer: Organizer
  replacer: Replacer
  improver: Improver
  /** Listas traídas de otro lado (core/requests.ts): solo cambian la base. */
  requests?: { history(): HistoryEntry[]; undo(id: number): number; historyDetail(id: number): HistoryDetailRow[] }
  /** Playlists traídas de Rekordbox o de un pendrive, de a tanda (core/listimport.ts): solo cambian la base. */
  imports?: { history(): HistoryEntry[]; undo(id: number): number; historyDetail(id: number): HistoryDetailRow[] }
  /** Temas de la Bandeja pasados a tu Música (core/inboxadd.ts). */
  added?: { history(): HistoryEntry[]; undo(id: number): Promise<HistoryUndoResult>; historyDetail(id: number): HistoryDetailRow[] }
  /** Lo sacado de un ZIP o RAR a una carpeta al lado (core/archive/extract.ts). */
  archives?: { history(): HistoryEntry[]; undo(id: number): Promise<HistoryUndoResult>; historyDetail(id: number): HistoryDetailRow[] }
  /** Un ZIP o RAR que ya estaba abierto afuera, mandado a la papelera de PAILA (core/archive/papelera.ts). */
  archiveTrash?: { history(): HistoryEntry[]; undo(id: number, archiveIds?: number[]): Promise<HistoryUndoResult>; historyDetail(id: number): HistoryDetailRow[] }
  /** La acapella y el instrumental que sacó Separar voz (core/stems/separar.ts). */
  separar?: { history(): HistoryEntry[]; undo(id: number): Promise<HistoryUndoResult>; historyDetail(id: number): HistoryDetailRow[] }
  /** Las carpetas vacías que se sacaron desde Espacio (core/emptydirs.ts): deshacer las vuelve a crear. */
  carpetas?: { history(): HistoryEntry[]; undo(id: number, solo?: ReadonlySet<number>): Promise<HistoryUndoResult>; historyDetail(id: number): HistoryDetailRow[] }
  listas?: /* playlists fusionadas o limpiadas (core/playlistops.ts) */ { entries(): HistoryEntry[]; undo(id: number): number; detail(id: number): { rel: string; what: string; before: string | null; after: string | null; undone: boolean }[] }
  /** Carpeta de música de un disco conectado, o null. */
  rootPath: (rootId: number) => string | null
}

const DETAIL_LIMIT = 500
/** Las tandas seguidas que se deshacen por renglones van juntas (así lo que depende de algo que falla se saltea, y lo demás sigue). */
const juntas = (refs: HistoryRef[]) => refs.reduce<HistoryRef[][]>((l, r) => { const u = l.at(-1); if (u && porPartes(r.kind) && porPartes(u[0].kind)) u.push(r); else l.push([r]); return l }, [])

export class History {
  constructor(private db: Db, private deps: HistoryDeps) {
    // un Aplicar puede tener su parte de carpetas vacías (las que dejó el mover): sin Espacio conectado, se arman con las carpetas de música
    deps.carpetas ??= new EmptyDirs(db, () => (db.prepare('SELECT id FROM roots WHERE removed_at IS NULL').all() as { id: number }[])
      .map((r) => ({ id: r.id, path: deps.rootPath(r.id) ?? '', available: !!deps.rootPath(r.id), rules: [] })))
  }
  private memo = {} // las huellas de la última vez (core/history-cadena.ts, huellasAlDia)

  /**
   * Todo, del más nuevo al más viejo. Armarlo tarda (150–500 ms con una biblioteca de verdad) y la ventana lo pide al cambiar de
   * pantalla: si no cambió nada de lo que muestra (core/history-firma.ts: ni lo que escribe PAILA, ni otro proceso, ni qué discos están
   * conectados, ni el idioma), va la misma lista (el autor, 08/12: que nada trabe la ventana).
   */
  list(): HistoryEntry[] {
    const firma = this.firmaLista()
    if (this.guardada?.firma === firma) return this.guardada.lista
    const lista = this.armarLista()
    // la marca se toma DESPUÉS de armar: si armar escribe en la base (huellas, lo que llegó), eso no cuenta como un cambio y la próxima vez no se rearma
    this.guardada = { firma: this.firmaLista(), lista }
    return lista
  }
  private guardada: { firma: string; lista: HistoryEntry[] } | null = null
  /** Cambia con lo que el Historial muestra (core/history-firma.ts), con los discos que se conectan o desconectan y con el idioma: la lista lleva los textos ya armados (E159). */
  private firmaLista(): string {
    this.firmaDatos ??= consultaFirma(this.db)
    const discos = (this.db.prepare('SELECT id FROM roots').all() as { id: number }[]).map((r) => (this.deps.rootPath(r.id) ? r.id : -r.id)).join(',')
    return `${this.firmaDatos()}|${discos}|${idioma()}`
  }
  private firmaDatos: (() => string) | null = null

  private armarLista(): HistoryEntry[] {
    this.online = new Map()
    try {
      const { db } = this, on = this.connected, idos = temasBorrados(db)
      const all = [...tagEntries(db, on, idos), ...trashEntries(db, on), ...moveEntries(db, on, idos), ...replacementEntries(db, on, idos), ...this.playlists(), ...(this.deps.listas?.entries() ?? []), ...(this.deps.requests?.history() ?? []), ...(this.deps.requests ? juntadasHistorial(db) : []), ...(this.deps.imports?.history() ?? []), ...(this.deps.added?.history() ?? []), ...(this.deps.archives?.history() ?? []), ...(this.deps.archiveTrash?.history() ?? []), ...(this.deps.separar?.history() ?? []), ...(this.deps.carpetas?.history() ?? []), ...purgeEntries(this.db), ...copyEntries(this.db)]
      // dónde quedó el respaldo de los archivos de cada tanda de Cambios pendientes (ops/backup.ts)
      const bks = listBackups(db)
      for (const e of all) {
        if (e.kind !== 'tags') continue
        const mine = bks.filter((b) => b.ref === e.id && (b.op === 'tags' || b.op === 'deshacer-tags'))
        if (mine.length) e.backups = mine.map((b) => ({ id: b.id, dir: b.dir, files: b.files, bytes: b.bytes, op: b.op, exists: b.exists, light: b.light }))
      }
      const { lista, partes } = agrupar(db, all)
      lista.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id))
      encadenar(lista, partes, huellasAlDia(db, this.memo))
      const cs = cuentas(db)
      for (const e of lista) { const c = cs.get(clave(e)); if (c) e.cuenta = c }
      return lista
    } finally { this.online = null }
  }

  // Mientras se arma la lista, si un disco está conectado se pregunta una vez por disco (no una vez por tema de cada tanda).
  private online: Map<number, boolean> | null = null
  private connected = (rootId: number): boolean => {
    let v = this.online?.get(rootId)
    if (v == null) { v = !!this.deps.rootPath(rootId); this.online?.set(rootId, v) }
    return v
  }

  /** Qué archivos tocó una tanda y qué les cambió (las primeras 500 filas). */
  detail(kind: HistoryKind, id: number): HistoryDetail {
    const rows = this.detailRows(kind, id)
    return { rows: rows.slice(0, DETAIL_LIMIT), total: rows.length }
  }

  /**
   * Deshace una tanda. Antes vuelve a revisar que se pueda (el estado pudo cambiar desde que se armó la lista). Si después vino algo
   * que la toca, solo con `cadena`: se deshace eso antes, de lo más nuevo a lo más viejo (nunca a medias).
   */
  async undo(kind: HistoryKind, id: number, opts: { cadena?: boolean } = {}): Promise<HistoryUndoResult> {
    const lista = this.list()
    const e = lista.find((x) => x.kind === kind && x.id === id)
    if (!e) throw new Error(H.noEsta)
    if (!e.canUndo) throw new Error(e.whyNot ?? H.noSePuede)
    if (e.cadena?.length && !opts.cadena) throw new Error(C.hayCadena(e.cadena.length))
    // lo que ella y su cadena mandaron a la papelera y se borró para siempre: no vuelve, y se dice
    const borrados = (e.borrados ?? 0) + (e.cadena ?? []).reduce((a, c) => a + (lista.find((x) => x.kind === c.kind && x.id === c.id)?.borrados ?? 0), 0)
    return this.enOrden([...(e.cadena ?? []), e], borrados, opts.cadena)
  }

  /** Deshacer un tipo de cambio de una tanda, o una sola cosa (core/deshacer-partes.ts). */
  get partes(): DeshacerPartes { return (this.suelto ??= new DeshacerPartes(this.db, this.deps)) }
  private suelto: DeshacerPartes | null = null

  /** Los puntos de "Volver a como estaba": uno por cada Aplicar, con lo que deshace. */
  puntos(): HistoryPunto[] { return puntos(this.list()) }

  /** Vuelve a como estaba antes de ese Aplicar: lo deshace a él y todo lo que tocó archivos después, de lo más nuevo a lo más viejo. */
  async volver(tanda: number): Promise<HistoryUndoResult> {
    const p = this.puntos().find((x) => x.tanda === tanda)
    if (!p) throw new Error(C.noEsPunto)
    if (!p.canUndo) throw new Error(p.whyNot ?? H.noSePuede)
    return this.enOrden(p.entradas, p.borrados ?? 0)
  }

  /**
   * Deshace en ese orden. Si una falla en algo, las más viejas esperan (nada a medias). Al final, las carpetas vacías que creó PAILA.
   * `contar`: que diga los cambios aunque no haya un Aplicar (las elegidas en el Historial se suman). `borrados`: los archivos de esas tandas que se borraron para siempre. No vuelven y no son una falla: no cortan nada (D229).
   */
  private async enOrden(refs: HistoryRef[], borrados = 0, contar = false): Promise<HistoryUndoResult> {
    const out: HistoryUndoResult = { done: 0, failed: [], ...(borrados ? { borrados } : {}) }
    let tandas = 0
    const hechos = cambiosHechos(this.db, refs)
    try {
      for (const l of juntas(refs)) {
        const x = porPartes(l[0].kind) ? await this.partes.enteras(l) : await this.uno(l[0].kind, l[0].id)
        out.done += x.done; out.failed.push(...x.failed); tandas += l.length
        if (x.tapasSinCarpeta) out.tapasSinCarpeta = (out.tapasSinCarpeta ?? 0) + x.tapasSinCarpeta
        if (x.failed.some((f) => !f.tuyo)) break // lo que cambió la persona queda como está y no frena lo demás
      }
    } finally {
      const carpetas = sacarCreadas(this.db, this.deps.rootPath)
      if (carpetas) out.carpetas = carpetas
      if (refs.length > 1) out.tandas = tandas
      const deshechos = hechos - cambiosHechos(this.db, refs) // lo que quedó anotado como deshecho
      if (refs.some((r) => r.kind === 'aplicar')) out.cambios = deshechos
      if (contar) out.renglones = deshechos
    }
    return out
  }

  /** Lo que no tiene renglones de archivos: cada módulo deshace su tanda. */
  private async uno(kind: HistoryKind, id: number): Promise<HistoryUndoResult> {
    const { improver } = this.deps
    switch (kind) {
      case 'playlist': return { done: improver.undo(id), failed: [] }
      case 'pedido': case 'listas': return { done: (kind === 'listas' ? this.deps.listas! : this.deps.requests!).undo(id), failed: [] }
      case 'juntadas': return { done: deshacerJuntada(this.db, id), failed: [] }
      case 'traidas': return { done: this.deps.imports!.undo(id), failed: [] }
      case 'bandeja': return this.deps.added!.undo(id)
      case 'comprimido': return this.deps.archives!.undo(id)
      case 'separar': return this.deps.separar!.undo(id)
      case 'vaciado': throw new Error(H.vaciarNoSeDeshace)
      default: throw new Error(H.noSePuede)
    }
  }

  // ---------- Mejorar playlist (improve_log) ----------

  private playlists(): HistoryEntry[] {
    return this.deps.improver.batches().map((b) => {
      // '(playlist borrada)' lo pone core/improve.ts cuando la playlist ya no está: es un dato, no se traduce
      const summary = H.playlist(b.playlistName === '(playlist borrada)' ? null : b.playlistName, b.swaps)
      return { kind: 'playlist' as const, id: b.batchId, at: b.createdAt, files: b.swaps, summary, undone: b.undone, canUndo: !b.undone, whyNot: b.undone ? H.yaDeshizo : null, note: null }
    })
  }

  // ---------- detalle ----------

  private detailRows(kind: HistoryKind, id: number): HistoryDetailRow[] {
    // con el tema (fileId) cuando sigue en tu Música: el nombre abre su ficha desde el Historial (el autor, 08/12)
    const row = (rel: string, what: string, before: string | null, after: string | null, undone: boolean, fileId?: number | null): HistoryDetailRow => ({ name: base(rel), folder: dirOf(rel), what, before, after, undone, ...(fileId != null ? { fileId } : {}) })
    switch (kind) {
      case 'aplicar': return (tandasAplicar(this.db).find((t) => t.id === id)?.partes ?? []).flatMap((p) => this.detailRows(p.kind, p.id))
      case 'tags': {
        const rs = this.db.prepare('SELECT id, file_id AS fileId, rel_path AS rel, field, before, after, undone_at IS NOT NULL AS undone FROM journal WHERE batch_id = ? ORDER BY rel_path, id').all(id) as
          { id: number; fileId: number | null; rel: string; field: string; before: string | null; after: string | null; undone: number }[]
        return rs.map((r) => {
          const show = (v: string | null, which: 'before' | 'after') => r.field === 'cover' || r.field === 'folderCover' ? (v ? (which === 'before' ? H.conTapa : H.tapaNueva) : H.sinTapa)
            : r.field === 'replaygain' ? gainText(v) : r.field === 'serato' ? seratoText(v) : r.field === 'extension' && v ? `.${v}` : v
          return { ...row(r.rel, cap(FIELD[r.field] ? bare(FIELD[r.field]) : r.field), show(r.before, 'before'), show(r.after, 'after'), !!r.undone, r.fileId), clave: `j:${r.id}` }
        })
      }
      case 'papelera': {
        const rs = this.db.prepare('SELECT id, file_id AS fileId, orig_rel AS rel, reason, restored_at IS NOT NULL AS undone, restored_at IS NULL AND purged_at IS NOT NULL AS ido FROM trash_log WHERE batch_id = ? ORDER BY orig_rel').all(id) as { id: number; fileId: number | null; rel: string; reason: string | null; undone: number; ido: number }[]
        // lo que sigue en la papelera no tiene ficha: solo lo que volvió. Lo que se vació de la papelera lo dice
        return rs.map((r) => ({ ...row(r.rel, r.ido ? H.borradoSiempre : H.aLaPapelera, null, null, !!r.undone, r.undone ? r.fileId : null), clave: `t:${r.id}` }))
      }
      case 'organizar': case 'limpieza': {
        const rs = this.db.prepare('SELECT id, from_rel AS fromRel, to_rel AS toRel, file_id AS fileId, undone_at IS NOT NULL AS undone, undone_at IS NULL AND purged_at IS NOT NULL AS ido FROM moves_log WHERE batch_id = ? ORDER BY from_rel').all(id) as
          { id: number; fromRel: string; toRel: string; fileId: number | null; undone: number; ido: number }[]
        return rs.map((r) => ({ clave: `m:${r.id}`, ...(kind === 'limpieza'
          ? row(r.fromRel, r.ido ? H.borradoSiempre : H.aLaPapelera, null, null, !!r.undone)
          // la carpeta de origen ya va en "antes": no se repite al lado del nombre
          : { ...row(r.fromRel, r.fileId == null ? H.acompana : H.movido, dirOf(r.fromRel) || H.raiz,
            base(r.toRel) !== base(r.fromRel) ? r.toRel : dirOf(r.toRel) || H.raiz, !!r.undone, r.fileId), folder: '' }) }))
      }
      case 'reemplazo': case 'conversion': case 'recorte': {
        const g = repGroups(this.db).find((x) => x[0].id === id) ?? []
        return g.map((r) => row(r.oldRel, r.cls === 'reemplazo' ? H.reemplazado : r.cls === 'recorte' ? H.recortado : H.convertido, base(r.oldRel), base(r.newRel), r.undone)).map((x, i) => ({ ...x, clave: `r:${g[i].id}` }))
      }
      case 'playlist': {
        const rs = this.db.prepare(
          `SELECT o.rel_path AS oldRel, n.rel_path AS newRel, l.undone_at IS NOT NULL AS undone FROM improve_log l
           LEFT JOIN files o ON o.id = l.old_file LEFT JOIN files n ON n.id = l.new_file WHERE l.batch_id = ? ORDER BY l.position`,
        ).all(id) as { oldRel: string | null; newRel: string | null; undone: number }[]
        return rs.map((r) => row(r.oldRel ?? H.temaNoEsta, H.versionMejor, r.oldRel && base(r.oldRel), r.newRel ?? H.temaNoEsta, !!r.undone))
      }
      case 'listas': return (this.deps.listas?.detail(id) ?? []).map((r) => row(r.rel, r.what, r.before, r.after, r.undone))
      case 'pedido': return this.deps.requests?.historyDetail(id) ?? []
      case 'juntadas': return juntadaDetalle(this.db, id)
      case 'traidas': return this.deps.imports?.historyDetail(id) ?? []
      case 'bandeja': return this.deps.added?.historyDetail(id) ?? []
      case 'comprimido': return this.deps.archives?.historyDetail(id) ?? []
      case 'comprimido-papelera': return this.deps.archiveTrash?.historyDetail(id) ?? []
      case 'separar': return this.deps.separar?.historyDetail(id) ?? []
      case 'carpetas': return this.deps.carpetas?.historyDetail(id) ?? []
      case 'copia': return copyDetail(this.db, id)
      case 'vaciado': return purgedFiles(this.db).filter((r) => purgeId(r.at) === id).map((r) => row(r.rel, r.what, null, H.borrado, false))
    }
  }
}
