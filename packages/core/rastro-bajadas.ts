// El rastro de lo que entró de afuera (NAPIA, la Bandeja, archivos que soltaste): para cada ruta con que llegó un tema, sigue la
// Bandeja (inbox_added), los movimientos (moves_log, encadenados), los reemplazos (replacements: el que entró reemplazó a uno tuyo, o
// después lo reemplazó uno mejor) y la papelera (trash_log: Duplicados en las dos direcciones, vaciada o no) y dice en palabras dónde
// está hoy. Solo lee la base y mira si los archivos existen: no toca nada. Nació de un rastro hecho a mano el 07/12/2026 (colas de NAPIA
// cortadas: D:\PAILA-trabajo\rastro-napia-2026-12-08). Tests: tests/rastro-bajadas.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { INBOX_DONE_DIRS } from './inbox'
import { discoPresente } from './volumes'
import { GRUPOS_RASTRO, type GrupoRastro, type PasoRastro, type RastroTema, type ResumenRastro, type TuVersion } from '@paila/shared/types'

export interface RaizRastro { id: number; path: string; available?: boolean }
export interface OpcionesRastro {
  raices: RaizRastro[]
  /** Las carpetas de la Bandeja (la de ahora y las de antes): ahí están «usados» y «no-sirvió». */
  bandejas?: string[]
  /** Para las pruebas: si un archivo existe. */
  existe?: (abs: string) => boolean
  /** Cómo estaba la base a esa hora (ISO): lo de después no cuenta. Para comparar con un rastro hecho antes (la corrida supervisada). */
  hasta?: string | null
  /** Para las pruebas: probar la Mac desde Windows (dónde está montado cada disco). */
  plataforma?: NodeJS.Platform
}
/** Una ruta que entró y desde cuándo (la hora en que empezó a bajar la lista: un movimiento de antes es de otro archivo con el mismo nombre). */
export interface Entrada { path: string; desde?: string | null; artist?: string | null; title?: string | null }

interface Mov { id: number; root: number; to: string; fileId: number | null; at: string }
interface Tr { id: number; batch: number; fileId: number; root: number; orig: string; reason: string | null; kept: number | null; at: string; purged: string | null }
interface Rep { id: number; fileId: number; root: number; oldRel: string; newRel: string; at: string; undone: string | null; purged: string | null }
interface Fila { id: number; root: number; rel: string; trashed: string | null; missing: string | null }

const WIN = process.platform === 'win32'
/** Rutas de Windows: sin importar mayúsculas ni el tipo de barra. */
const clave = (p: string) => { const r = path.resolve(p); return WIN ? r.toLowerCase() : r }
const k = (root: number, rel: string) => `${root}|${rel}`
const relDe = (raiz: string, p: string): string | null => {
  const a = clave(raiz).replace(/[\\/]+$/, ''), b = clave(p)
  if (!b.startsWith(a + path.sep)) return null
  return path.resolve(p).slice(path.resolve(raiz).replace(/[\\/]+$/, '').length + 1).split(path.sep).join('/')
}
const push = <K, V>(m: Map<K, V[]>, key: K, v: V) => { const l = m.get(key); if (l) l.push(v); else m.set(key, [v]) }

/** Arma el rastro de muchas rutas de una vez (carga las tablas una sola vez). */
export class Rastreador {
  private movs = new Map<string, Mov[]>()
  private trashPorArchivo = new Map<number, Tr[]>()
  private trashPorKept = new Map<number, Tr[]>()
  private trashPorOrig = new Map<string, Tr[]>()
  private repsPorArchivo = new Map<number, Rep[]>()
  private repsPorViejo = new Map<string, Rep[]>()
  private repsPorId = new Map<number, Rep>()
  private bandeja = new Map<string, { root: number; rel: string; at: string; undone: string | null }>()
  private llegados = new Map<string, number>()
  private fila: (id: number) => Fila | undefined
  private filaEn: (root: number, rel: string) => Fila | undefined
  private existe: (abs: string) => boolean
  private paso: (x: string | null) => string | null
  /** Con `hasta`: dónde estaba un archivo que fue a la papelera después de esa hora. */
  private antes = new Map<number, string>()

  constructor(db: Db, private o: OpcionesRastro) {
    this.existe = o.existe ?? ((p) => { try { return fs.existsSync(p) } catch { return false } })
    const h = o.hasta ?? null
    /** ¿Ya había pasado (a la hora `hasta`)? */
    const paso = (x: string | null) => (x != null && (!h || x <= h) ? x : null)
    const despues = (at: string) => !!h && at > h
    this.paso = paso
    for (const m of db.prepare('SELECT id, root_id AS root, from_rel AS f, to_rel AS t, file_id AS fileId, created_at AS at, undone_at AS undone FROM moves_log ORDER BY id').all() as unknown as (Mov & { f: string; t: string; undone: string | null })[]) {
      if (!paso(m.undone) && !despues(m.at)) push(this.movs, k(m.root, m.f), { id: m.id, root: m.root, to: m.t, fileId: m.fileId, at: m.at })
    }
    for (const t of db.prepare(`SELECT t.id, t.batch_id AS batch, t.file_id AS fileId, f.root_id AS root, t.orig_rel AS orig, t.reason, t.kept_id AS kept, t.created_at AS at, t.purged_at AS purged, t.restored_at AS restored
      FROM trash_log t JOIN files f ON f.id = t.file_id ORDER BY t.id`).all() as unknown as (Tr & { restored: string | null })[]) {
      if (despues(t.at) && !this.antes.has(t.fileId)) this.antes.set(t.fileId, t.orig) // a esa hora todavía estaba ahí
      if (paso(t.restored) || despues(t.at)) continue
      t.purged = paso(t.purged)
      push(this.trashPorArchivo, t.fileId, t)
      if (t.kept != null) push(this.trashPorKept, t.kept, t)
      push(this.trashPorOrig, k(t.root, t.orig), t)
    }
    for (const r of db.prepare(`SELECT r.id, r.file_id AS fileId, f.root_id AS root, r.old_row AS old, r.new_rel AS newRel, r.created_at AS at, r.undone_at AS undone, r.purged_at AS purged
      FROM replacements r JOIN files f ON f.id = r.file_id ORDER BY r.id`).all() as unknown as (Omit<Rep, 'oldRel'> & { old: string })[]) {
      let oldRel = ''
      try { oldRel = String((JSON.parse(r.old) as { rel_path?: string }).rel_path ?? '') } catch { /* fila rota: sin el nombre de antes */ }
      if (despues(r.at)) continue
      const rep: Rep = { id: r.id, fileId: r.fileId, root: r.root, oldRel, newRel: r.newRel, at: r.at, undone: paso(r.undone), purged: paso(r.purged) }
      push(this.repsPorArchivo, rep.fileId, rep); push(this.repsPorViejo, k(rep.root, oldRel), rep); this.repsPorId.set(rep.id, rep)
    }
    // de la Bandeja a tu Música: vale la última vez (si se deshizo, el archivo volvió a la Bandeja)
    for (const b of db.prepare('SELECT root_id AS root, rel, src, at, undone_at AS undone FROM inbox_added ORDER BY id').all() as { root: number; rel: string; src: string; at: string; undone: string | null }[]) {
      if (!despues(b.at)) this.bandeja.set(clave(b.src), { root: b.root, rel: b.rel, at: b.at, undone: paso(b.undone) })
    }
    // lo que llegó y se usó para reemplazar (la Bandeja lo pasó a «usados»): «Faltan o suenan mal» anota adónde y qué reemplazo fue
    for (const w of db.prepare('SELECT arrived_path AS p, replacement_id AS rep FROM wanted WHERE arrived_path IS NOT NULL AND replacement_id IS NOT NULL').all() as { p: string; rep: number }[]) {
      this.llegados.set(clave(w.p), w.rep)
    }
    const porId = db.prepare('SELECT id, root_id AS root, rel_path AS rel, trashed_at AS trashed, missing_at AS missing FROM files WHERE id = ?')
    const porRel = db.prepare('SELECT id, root_id AS root, rel_path AS rel, trashed_at AS trashed, missing_at AS missing FROM files WHERE root_id = ? AND rel_path = ?')
    this.fila = (id) => porId.get(id) as unknown as Fila | undefined
    this.filaEn = (root, rel) => porRel.get(root, rel) as unknown as Fila | undefined
  }

  private raiz(id: number) { return this.o.raices.find((r) => r.id === id) ?? null }
  private abs(root: number, rel: string) { const r = this.raiz(root); return r ? path.join(r.path, ...rel.split('/')) : null }
  /** ¿Se puede mirar el disco? (si no, que un archivo no esté no dice nada) */
  private hayDisco(p: string) { return discoPresente(p, this.existe, this.o.plataforma) }
  private raizConectada(root: number) { const r = this.raiz(root); return !!r && r.available !== false && this.existe(r.path) }

  /** El rastro de cada ruta. Las versiones "tuyas" son las que no entraron en esta misma tanda de rutas. */
  seguirTodos(entradas: Entrada[]): RastroTema[] {
    const inicios = entradas.map((e) => this.inicio(e))
    const ids = new Set(inicios.flatMap((i) => (i.fileId != null ? [i.fileId] : [])))
    // las carpetas donde bajaron: lo que todavía estaba ahí (otra copia, lo que NAPIA apartó en «descartados») también entró de afuera
    const carpetas = [...new Set(inicios.flatMap((i) => (i.primero ? [`${k(i.primero.root, path.posix.dirname(i.primero.rel))}/`] : [])))]
    const ajeno = (t: Tr) => ids.has(t.fileId) || carpetas.some((c) => k(t.root, t.orig).startsWith(c))
    return entradas.map((e, n) => this.armar(e, inicios[n], ajeno))
  }

  seguir(e: Entrada | string): RastroTema { return this.seguirTodos([typeof e === 'string' ? { path: e } : e])[0] }

  /** Dónde arrancó en tu Música (o afuera) y qué fila de la base es. */
  private inicio(e: Entrada) {
    const pasos: PasoRastro[] = []
    let pos: { root: number; rel: string } | null = null
    let desde = e.desde ?? null
    for (const r of this.o.raices) { const rel = relDe(r.path, e.path); if (rel) { pos = { root: r.id, rel }; break } }
    let rep: Rep | null = null
    if (!pos) {
      const b = this.bandeja.get(clave(e.path))
      if (b && !b.undone) { pos = { root: b.root, rel: b.rel }; desde = b.at; pasos.push({ que: 'bandeja', rel: b.rel, at: b.at }) }
    }
    if (!pos) {
      // ¿se usó para reemplazar uno tuyo? (pasó a «usados» de la Bandeja)
      for (const u of this.usados(e.path)) {
        const id = this.llegados.get(clave(u))
        rep = id != null ? this.repsPorId.get(id) ?? null : null
        if (rep) { pasos.push({ que: 'reemplazo', rel: rep.newRel, at: rep.at }); return { pasos, primero: null, fileId: rep.fileId, rep, desde: rep.at, pos: null } }
      }
      return { pasos, primero: null, fileId: null, rep: null, desde, pos: null }
    }
    const primero = { ...pos }
    // los movimientos encadenados (Ordenar, Arreglar nombres): desde que llegó, uno detrás del otro
    let fileId: number | null = null
    let ultimo = 0, llego = desde
    const vistos = new Set<string>()
    for (;;) {
      const key = k(pos.root, pos.rel)
      if (vistos.has(key)) break
      vistos.add(key)
      const m = (this.movs.get(key) ?? []).find((x) => x.id > ultimo && (!desde || x.at >= desde) && (fileId == null || x.fileId == null || x.fileId === fileId))
      if (!m) break
      ultimo = m.id; llego = m.at
      if (m.fileId != null) fileId ??= m.fileId
      pos = { root: m.root, rel: m.to }
      pasos.push({ que: 'movido', rel: m.to, at: m.at })
    }
    if (fileId == null) {
      // sin el número de archivo en el movimiento: el que fue a la papelera desde ahí después de llegar (ese lugar quedó libre y otro
      // pudo ocuparlo: Duplicados se quedó con uno tuyo y Ordenar lo puso ahí), si no el que está ahí hoy, si no el que se reemplazó
      const t = (this.trashPorOrig.get(k(pos.root, pos.rel)) ?? []).find((x) => !llego || x.at >= llego)
      const f = this.filaEn(pos.root, pos.rel)
      const r = (this.repsPorViejo.get(k(pos.root, pos.rel)) ?? []).find((x) => !llego || x.at >= llego)
      fileId = t?.fileId ?? (f && !f.trashed ? f.id : r?.fileId ?? null)
    }
    return { pasos, primero, fileId, rep, desde, pos }
  }

  /** Dónde pudo quedar en «usados» o «no-sirvió» de la Bandeja (con el mismo nombre, o con "(2)", "(3)"…). */
  private usados(p: string, sub = INBOX_DONE_DIRS[0]): string[] {
    const ext = path.extname(p), stem = path.basename(p, ext)
    const dirs = new Set([...(this.o.bandejas ?? []), path.dirname(p), path.dirname(path.dirname(p))].map((d) => path.resolve(d)))
    return [...dirs].flatMap((d) => [path.join(d, sub, stem + ext), ...[2, 3, 4, 5].map((i) => path.join(d, sub, `${stem} (${i})${ext}`))])
  }

  private armar(e: Entrada, i: ReturnType<Rastreador['inicio']>, ajeno: (t: Tr) => boolean): RastroTema {
    const t: RastroTema = { path: e.path, artist: e.artist ?? null, title: e.title ?? null, grupo: 'noEsta', hoy: null, enPapelera: null, tuyas: [], mejorado: null, afuera: null, pasos: i.pasos }
    if (i.fileId == null) return this.sinFila(t, i.pos)
    const f = this.fila(i.fileId)
    if (!f) return this.sinFila(t, i.pos)
    // las versiones tuyas que fueron a la papelera por este (Duplicados se quedó con él), y la que reemplazó al entrar
    t.tuyas = (this.trashPorKept.get(f.id) ?? []).filter((x) => !ajeno(x)).map((x): TuVersion => ({ via: 'duplicados', fileId: x.fileId, rel: x.orig, at: x.at, recuperable: !x.purged, vaciada: !!x.purged, batchId: x.batch, replacementId: null }))
    if (i.rep) t.tuyas.unshift({ via: 'reemplazo', fileId: f.id, rel: i.rep.oldRel, at: i.rep.at, recuperable: !i.rep.purged && !i.rep.undone, vaciada: !!i.rep.purged, batchId: null, replacementId: i.rep.id })
    // después lo reemplazó una copia mejor (el tema sigue siendo el mismo en PAILA)
    const despues = (this.repsPorArchivo.get(f.id) ?? []).filter((r) => !r.undone && (i.rep ? r.id > i.rep.id : !i.desde || r.at >= i.desde))
    const ult = despues[despues.length - 1]
    if (ult) { t.mejorado = { rel: ult.newRel, replacementId: ult.id }; for (const r of despues) t.pasos.push({ que: 'mejorado', rel: r.newRel, at: r.at }) }
    const tr = (this.trashPorArchivo.get(f.id) ?? []).slice(-1)[0]
    if (this.o.hasta ? tr : f.trashed) {
      const kept = tr?.kept != null ? this.fila(tr.kept) : undefined
      const keptRel = kept ? (kept.trashed ? (this.trashPorArchivo.get(kept.id) ?? []).slice(-1)[0]?.orig ?? kept.rel : kept.rel) : null
      t.enPapelera = { fileId: f.id, batchId: tr?.batch ?? 0, rel: tr?.orig ?? f.rel, vaciada: !!tr?.purged, motivo: tr?.reason ?? null, seQuedo: kept && keptRel ? { fileId: kept.id, rel: keptRel } : null }
      t.pasos.push({ que: 'papelera', rel: tr?.orig ?? f.rel, at: tr?.at ?? f.trashed })
      t.grupo = tr?.kept != null ? 'ganoTuya' : 'papelera'
      return t
    }
    // con el disco conectado vale lo que hay; si no, lo que sabía PAILA (lo vio desaparecer al escanear)
    const antes = this.antes.get(f.id)
    const abs = this.abs(f.root, f.rel)
    if (antes == null && (abs && this.raizConectada(f.root) ? !this.existe(abs) : !!this.paso(f.missing))) { t.afuera = f.rel; t.grupo = 'noEsta'; return t }
    t.hoy = { rootId: f.root, rel: antes ?? f.rel, fileId: f.id }
    t.grupo = t.tuyas.length ? 'reemplazo' : 'nuevo'
    return t
  }

  /** Sin fila en la base: en tu Música sin leer, todavía afuera (la Bandeja, «usados», «no-sirvió») o ya no está. */
  private sinFila(t: RastroTema, pos: { root: number; rel: string } | null): RastroTema {
    if (pos) {
      const abs = this.abs(pos.root, pos.rel)
      if (abs && this.existe(abs)) { t.afuera = abs; t.grupo = 'sinBase'; return t }
      if (!this.raizConectada(pos.root)) { t.grupo = 'sinDisco'; return t }
      t.afuera = pos.rel; t.grupo = 'noEsta'; return t
    }
    if (this.existe(t.path)) { t.afuera = t.path; t.grupo = 'enBandeja'; return t }
    for (const sub of INBOX_DONE_DIRS) {
      const u = this.usados(t.path, sub).find((x) => this.existe(x))
      if (u) { t.afuera = u; t.grupo = 'apartado'; t.pasos.push({ que: 'apartado', rel: u, at: null }); return t }
    }
    t.grupo = this.hayDisco(t.path) ? 'noEsta' : 'sinDisco'
    return t
  }
}

/** Cuántos de cada grupo, y cuántas versiones tuyas se pueden recuperar o ya se vaciaron. */
export function resumirRastro(temas: RastroTema[]): ResumenRastro {
  const grupos = Object.fromEntries(GRUPOS_RASTRO.map((g) => [g, 0])) as Record<GrupoRastro, number>
  for (const t of temas) grupos[t.grupo]++
  const tuyas = temas.flatMap((t) => t.tuyas)
  return { total: temas.length, grupos, tuyas: { total: tuyas.length, recuperables: tuyas.filter((x) => x.recuperable).length, vaciadas: tuyas.filter((x) => x.vaciada).length } }
}
