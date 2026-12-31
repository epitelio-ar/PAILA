// "Traer una lista": lo que llega por la Bandeja (lo usa core/requests.ts, `sync`). Los temas que faltaban y la Bandeja encontró
// ("llegó"): cuando el archivo ya está en tu Música (lo copiaste y se escaneó), entra solo a la playlist del pedido, en su lugar.
// Solo cambia la base, nunca archivos.
import fs from 'node:fs'
import path from 'node:path'
import { transaction, visible, type Db } from './db'
import { marcaBase } from './marca-base'
import { sameSong, type LibTrack, type ListMatcher } from './listmatch'
import { faltanQueVuelven } from './faltan-vuelven'
import { siguenFaltando } from './requests-renglones'
import type { Saved } from './requests'
import { T } from './requests.textos'

/** Un tema que llegó y ya se sabe cuál archivo de tu Música es (`hit`). Lo que busca el hilo y aplica el proceso principal. */
export interface Llegado { id: number; hit: number; /** Es ese archivo, sin adivinar por el nombre. */ seguro?: boolean; /** La persona dijo en la Bandeja que es ese, aunque se llame distinto. */ dicho?: boolean }

type Dep = { rows: (ids?: number[]) => LibTrack[]; saved: (requestId: number) => Saved[]; /** `de`: con cuáles de tus temas parear (si no, con todos). */ matcher: (de?: LibTrack[]) => ListMatcher; settle: (s: Saved) => void }

/**
 * Los renglones que esperan un archivo que llegó. `volvio`: ese archivo ya no estaba y volvieron a faltar (core/faltan-vuelven.ts); si lo que
 * pasó es que se movió a mano a tu música, entra igual cuando PAILA lo lee. `desde`: cuándo había llegado.
 */
const pendientes = (db: Db) => db.prepare(
  `SELECT i.id, i.request_id AS requestId, w.id AS wantedId, CASE w.status WHEN 'llego' THEN w.arrived_path ELSE v.path END AS arrived, w.status != 'llego' AS volvio,
     CASE w.status WHEN 'llego' THEN w.updated_at ELSE COALESCE(v.llego_at, v.at) END AS desde
   FROM request_items i JOIN requests r ON r.id = i.request_id JOIN wanted w ON w.id = i.wanted_id LEFT JOIN faltan_vuelven v ON v.id = (SELECT MAX(id) FROM faltan_vuelven WHERE wanted_id = w.id)
   WHERE r.undone_at IS NULL AND w.file_id IS NULL AND ((w.status = 'llego' AND w.arrived_path IS NOT NULL) OR (w.status IN ('pendiente', 'pedido') AND v.path IS NOT NULL))`,
).all() as { id: number; requestId: number; arrived: string; wantedId: number; volvio: number; desde: string }[]

/**
 * La parte que tarda (armar la Música entera para parear, ~1 s): solo lee la base, así que puede correr en un hilo aparte
 * (core/syncworker.ts). Se reconoce por el mismo archivo (nombre y tamaño) o, si se renombró, por el nombre y la duración.
 */
export function buscarLlegados(db: Db, deps: Pick<Dep, 'rows' | 'saved' | 'matcher'>): Llegado[] {
  const todo = pendientes(db)
  if (!todo.length) return []
  const lib = deps.rows()
  const sizeOf = (id: number) => (db.prepare('SELECT size FROM files WHERE id = ?').get(id) as { size: number } | undefined)?.size ?? null
  const leido = db.prepare('SELECT probed_at AS at FROM files WHERE id = ?')
  const hits: Llegado[] = []
  let m: ListMatcher | null = null
  for (const t of todo) {
    const s = deps.saved(t.requestId).find((x) => x.id === t.id)!
    const size = (db.prepare('SELECT size FROM inbox_items WHERE path = ?').get(t.arrived) as { size: number } | undefined)?.size ?? (() => { try { return fs.statSync(t.arrived).size } catch { return null } })()
    const base = path.basename(t.arrived).toLowerCase()
    // si pasó por «Pasar a tu Música», el Historial dice adónde fue: es ese archivo, sin adivinar por el nombre
    const fue = (db.prepare(`SELECT f.id FROM inbox_added a JOIN files f ON f.root_id = a.root_id AND f.rel_path = a.rel WHERE a.src = ? AND a.undone_at IS NULL AND ${visible('f')} ORDER BY a.id DESC LIMIT 1`).get(t.arrived) as { id: number } | undefined)?.id
    let hit = fue ?? lib.find((r) => path.posix.basename(r.rel).toLowerCase() === base && size != null && sizeOf(r.id) === size)?.id ?? null
    if (hit == null) {
      // si el archivo ya no estaba, o a uno tuyo le dijiste «no es ese», entra solo uno que PAILA leyó después de que llegó: es el que moviste a mano,
      // con otro nombre o en otro formato. Los que ya tenías, no: si fueran ese tema, no habría estado faltando
      const nuevo = !!t.volvio || (s.decision === 'no' && s.fileId != null)
      const vale = (id: number) => !nuevo || (id !== s.fileId && ((leido.get(id) as { at: string | null } | undefined)?.at ?? t.desde) >= t.desde)
      const parear = (con: ListMatcher) => { const r = con.match({ position: s.position, artist: s.artist, title: s.title, album: s.album, duration: s.duration, isrc: s.isrc, path: null }); return r.kind === 'isrc' || r.kind === 'exacto' || r.kind === 'probable' ? r.fileId : null }
      m ??= deps.matcher()
      hit = parear(m)
      if (hit != null && !vale(hit)) hit = parear(deps.matcher(lib.filter((r) => vale(r.id))))
    }
    if (hit != null) hits.push({ id: t.id, hit, ...(hit === fue ? { seguro: true } : {}) })
  }
  return hits
}

/** ¿El nombre de ese archivo («Artista - Tema.mp3») dice que es este tema? */
const loNombra = (file: string, s: { artist: string; title: string }) => sameSong({ artist: s.artist, title: path.parse(file).name.replace(/^.*? - /, '') }, s)

/** Lo que entra de lo encontrado: lo barato, que escribe en la base. Revisa de nuevo que cada tema siga sin resolver. Devuelve cuántos entraron. */
export function aplicarLlegados(db: Db, hits: Llegado[], deps: Pick<Dep, 'rows' | 'saved' | 'settle'>): number {
  if (!hits.length) return 0
  const todo = new Map(pendientes(db).map((t) => [t.id, t]))
  const lib = new Map(deps.rows([...new Set(hits.map((h) => h.hit))]).map((r) => [r.id, r]))
  let added = 0
  const resueltas = new Set<number>()
  // otro renglón de la misma lista anotado con la misma fila (dos versiones del tema); el de otra lista no la hace dudosa
  const compartida = db.prepare('SELECT 1 FROM request_items WHERE wanted_id = ? AND id != ? AND request_id = ?'), yaLoTiene = db.prepare('SELECT artist, title FROM request_items WHERE request_id = ? AND file_id = ? AND id != ?')
  for (const { id, hit, seguro, dicho } of hits) {
    const t = todo.get(id)
    if (!t) continue
    const s = deps.saved(t.requestId).find((x) => x.id === id)!
    // un archivo, un solo renglón: con la duda, el otro sigue faltando. Salvo el mismo tema dos veces en la lista, anotado en cada uno con ese archivo
    const otros = yaLoTiene.all(s.requestId, hit, s.id) as { artist: string; title: string }[]
    if (otros.length && !(seguro && !compartida.get(s.wantedId, s.id, s.requestId) && otros.every((o) => sameSong(o, s)))) continue
    // ni otro tema que bajó en su lugar: si sus tags dicen otro título, no entra (nunca «Spanish Eddie» por «Self Control»: uso real del 24/10).
    // Lo que elegiste a mano en NAPIA sí: ya dijiste que es ese (core/playlist-de-napia.ts lo deja decidido)
    const got = lib.get(hit), si = s.decision === 'si' || (dicho && !compartida.get(s.wantedId, s.id, s.requestId))
    if (!si && got?.title && !sameSong({ artist: got.artist ?? s.artist, title: got.title }, { artist: s.artist, title: s.title })) continue
    // sin título en sus datos y anotado para dos versiones («Uno» y «Uno (Radio Edit)»): es de la que dice el nombre del archivo
    if (!si && !got?.title && !loNombra(t.arrived, s) && [...todo.values()].some((x) => x.id !== id && x.requestId === t.requestId && x.arrived === t.arrived && loNombra(x.arrived, deps.saved(x.requestId).find((y) => y.id === x.id)!))) continue
    transaction(db, () => {
      db.prepare("UPDATE request_items SET kind = 'llego', file_id = ?, decision = 'si', arrived_at = ? WHERE id = ?").run(hit, new Date().toISOString(), s.id)
      const name = (db.prepare('SELECT name FROM requests WHERE id = ?').get(s.requestId) as { name: string }).name
      db.prepare("UPDATE wanted SET status = 'reemplazado', note = ?, updated_at = ? WHERE id = ?").run(T.yaEnMusica(name), new Date().toISOString(), s.wantedId)
      deps.settle({ ...s, kind: 'llego', fileId: hit, decision: 'si', wantedId: null, wantedCreated: 0 })
      db.prepare('UPDATE request_items SET wanted_id = COALESCE(wanted_id, ?) WHERE id = ?').run(s.wantedId, s.id)
    })
    added++; resueltas.add(s.wantedId!)
  }
  for (const w of resueltas) siguenFaltando(db, w)
  return added
}

/**
 * Lo que esperaba en la Bandeja y se descartó (el archivo ya no está en ningún lado y no pasó a tu música) vuelve a faltar, sin esperar a la
 * próxima vez que se abra PAILA. Con las reglas de core/faltan-vuelven.ts: con el disco desconectado no se toca. Devuelve los que no están, para no
 * mirar otra vez los mismos (`yaVistos`): borrar un archivo no cambia la base, así que se mira siempre.
 */
function descartados(db: Db, yaVistos: string): string {
  const paso = db.prepare('SELECT 1 FROM inbox_added WHERE src = ? AND undone_at IS NULL')
  const xs = pendientes(db).filter((t) => !t.volvio && !fs.existsSync(t.arrived) && !paso.get(t.arrived)), son = xs.map((x) => x.arrived).join('|')
  if (!xs.length || son === yaVistos) return son
  const raices = (db.prepare('SELECT r.id, r.rel_path AS rel, v.last_mount AS base FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.removed_at IS NULL').all() as { id: number; rel: string; base: string }[]).map((r) => ({ id: r.id, path: path.join(r.base, r.rel) }))
  // `usados` y `no-sirvió` están en la carpeta de la Bandeja, que es alguna de las de arriba
  const arriba = (f: string): string[] => { const d = path.dirname(f); return d === f ? [] : [d, ...arriba(d)] }
  faltanQueVuelven(db, { raices, bandejas: [...new Set(xs.flatMap((x) => arriba(x.arrived)))] }, new Date(), new Set(xs.map((x) => x.wantedId)))
  return son
}

/** Todo junto, parado (las pruebas y quien no tiene un hilo). Devuelve cuántos entraron. */
export function syncArrived(db: Db, deps: Dep): number { return aplicarLlegados(db, buscarLlegados(db, deps), deps) }

/**
 * Lo que llegó por la Bandeja, revisado de a poco: si la base no cambió desde la última vez (y pasó menos de un minuto), revisar de nuevo no
 * encuentra nada (Sonido lo pedía en cada entrada y costaba ~0,4 s: banco del 14/12). `luego` busca en otro hilo (`buscarFuera`, que lo pone el
 * proceso principal) y acá solo entra lo encontrado: dos pedidos a la vez esperan el mismo.
 */
export class RevisionBandeja {
  private revisado: { marca: string; at: number } | null = null
  private enCurso: Promise<number> | null = null
  buscarFuera: (() => Promise<Llegado[] | null>) | null = null
  constructor(private db: Db, private deps: Dep) {}

  private vigente() { return !!this.revisado && this.revisado.marca === marcaBase(this.db) && Date.now() - this.revisado.at < 60_000 }
  private sinArchivo = ''
  /** Lo que se dijo en la Bandeja y no se pudo anotar en la lista. */
  private sinAvisar = new Map<string, number>()
  private faltan() {
    for (const [llego, fileId] of [...this.sinAvisar]) try { this.esUnoTuyo(llego, fileId) } catch { /* queda para la próxima */ }
    this.sinArchivo = descartados(this.db, this.sinArchivo)
  }
  private anotar() { this.revisado = { marca: marcaBase(this.db), at: Date.now() } }
  buscar(): Llegado[] { return buscarLlegados(this.db, this.deps) }

  /**
   * En la Bandeja se dijo que ese archivo es uno tuyo (lo reemplazó, o la copia se apartó porque la tuya es mejor): el renglón que lo esperaba
   * queda con el tuyo. Si el tuyo ya ocupa otro renglón, este vuelve a faltar: no hay nada más que esperar. Si la base falla, se prueba de nuevo en la
   * próxima revisión.
   */
  esUnoTuyo(llego: string, fileId: number): void {
    const esperan = () => pendientes(this.db).filter((t) => !t.volvio && t.arrived === llego)
    this.sinAvisar.set(llego, fileId)
    aplicarLlegados(this.db, esperan().map((t) => ({ id: t.id, hit: fileId, dicho: true })), this.deps)
    for (const t of esperan()) this.db.prepare("UPDATE wanted SET status = 'pendiente', arrived_path = NULL, updated_at = ? WHERE id = ?").run(new Date().toISOString(), t.wantedId)
    this.sinAvisar.delete(llego)
  }

  sync(): number {
    if (this.vigente()) { this.faltan(); return 0 }
    const n = syncArrived(this.db, this.deps)
    this.faltan()
    this.anotar()
    return n
  }

  luego(): Promise<number> {
    if (this.vigente()) { this.faltan(); return Promise.resolve(0) }
    if (!this.buscarFuera) return Promise.resolve(this.sync())
    this.enCurso ??= this.buscarFuera().then((hits) => {
      const n = aplicarLlegados(this.db, hits ?? [], this.deps)
      if (hits) this.faltan()
      if (hits) this.anotar()
      return n
    }).finally(() => { this.enCurso = null })
    return this.enCurso
  }
}
