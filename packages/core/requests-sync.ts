// "Traer una lista": lo que llega por la Bandeja (lo usa core/requests.ts, `sync`). Los temas que faltaban y la Bandeja encontró
// ("llegó"): cuando el archivo ya está en tu Música (lo copiaste y se escaneó), entra solo a la playlist del pedido, en su lugar.
// Solo cambia la base, nunca archivos.
import fs from 'node:fs'
import path from 'node:path'
import { transaction, type Db } from './db'
import { marcaBase } from './marca-base'
import { sameSong, type LibTrack, type ListMatcher } from './listmatch'
import type { Saved } from './requests'
import { T } from './requests.textos'

/** Un tema que llegó y ya se sabe cuál archivo de tu Música es (`hit`). Lo que busca el hilo y aplica el proceso principal. */
export interface Llegado { id: number; hit: number }

type Dep = { rows: (ids?: number[]) => LibTrack[]; saved: (requestId: number) => Saved[]; matcher: () => ListMatcher; settle: (s: Saved) => void }

const pendientes = (db: Db) => db.prepare(
  `SELECT i.id, i.request_id AS requestId, w.arrived_path AS arrived FROM request_items i JOIN requests r ON r.id = i.request_id JOIN wanted w ON w.id = i.wanted_id
   WHERE r.undone_at IS NULL AND w.file_id IS NULL AND w.status = 'llego' AND w.arrived_path IS NOT NULL`,
).all() as { id: number; requestId: number; arrived: string }[]

/**
 * La parte que tarda (armar la Música entera para parear, ~1 s): solo lee la base, así que puede correr en un hilo aparte
 * (core/syncworker.ts). Se reconoce por el mismo archivo (nombre y tamaño) o, si se renombró, por el nombre y la duración.
 */
export function buscarLlegados(db: Db, deps: Pick<Dep, 'rows' | 'saved' | 'matcher'>): Llegado[] {
  const todo = pendientes(db)
  if (!todo.length) return []
  const lib = deps.rows()
  const sizeOf = (id: number) => (db.prepare('SELECT size FROM files WHERE id = ?').get(id) as { size: number } | undefined)?.size ?? null
  const hits: Llegado[] = []
  let m: ListMatcher | null = null
  for (const t of todo) {
    const s = deps.saved(t.requestId).find((x) => x.id === t.id)!
    const size = (db.prepare('SELECT size FROM inbox_items WHERE path = ?').get(t.arrived) as { size: number } | undefined)?.size ?? (() => { try { return fs.statSync(t.arrived).size } catch { return null } })()
    const base = path.basename(t.arrived).toLowerCase()
    let hit = lib.find((r) => path.posix.basename(r.rel).toLowerCase() === base && size != null && sizeOf(r.id) === size)?.id ?? null
    if (hit == null) {
      m ??= deps.matcher()
      const r = m.match({ position: s.position, artist: s.artist, title: s.title, album: s.album, duration: s.duration, isrc: s.isrc, path: null })
      if (r.kind === 'isrc' || r.kind === 'exacto' || r.kind === 'probable') hit = r.fileId
    }
    if (hit != null) hits.push({ id: t.id, hit })
  }
  return hits
}

/** Lo que entra de lo encontrado: lo barato, que escribe en la base. Revisa de nuevo que cada tema siga sin resolver. Devuelve cuántos entraron. */
export function aplicarLlegados(db: Db, hits: Llegado[], deps: Pick<Dep, 'rows' | 'saved' | 'settle'>): number {
  if (!hits.length) return 0
  const todo = new Map(pendientes(db).map((t) => [t.id, t]))
  const lib = new Map(deps.rows([...new Set(hits.map((h) => h.hit))]).map((r) => [r.id, r]))
  let added = 0
  for (const { id, hit } of hits) {
    const t = todo.get(id)
    if (!t) continue
    const s = deps.saved(t.requestId).find((x) => x.id === id)!
    // que no sea un tema que ya está en el pedido por otro lado (sería otro tema con el mismo nombre)
    if (db.prepare('SELECT 1 FROM request_items WHERE request_id = ? AND file_id = ? AND id != ?').get(s.requestId, hit, s.id)) continue
    // ni otro tema que bajó en su lugar: si sus tags dicen otro título, no entra (nunca «Spanish Eddie» por «Self Control»: uso real del 24/10)
    const got = lib.get(hit)
    if (got?.title && !sameSong({ artist: got.artist ?? s.artist, title: got.title }, { artist: s.artist, title: s.title })) continue
    transaction(db, () => {
      db.prepare("UPDATE request_items SET kind = 'llego', file_id = ?, decision = 'si', arrived_at = ? WHERE id = ?").run(hit, new Date().toISOString(), s.id)
      const name = (db.prepare('SELECT name FROM requests WHERE id = ?').get(s.requestId) as { name: string }).name
      db.prepare("UPDATE wanted SET status = 'reemplazado', note = ?, updated_at = ? WHERE id = ?").run(T.yaEnMusica(name), new Date().toISOString(), s.wantedId)
      deps.settle({ ...s, kind: 'llego', fileId: hit, decision: 'si', wantedId: null, wantedCreated: 0 })
      db.prepare('UPDATE request_items SET wanted_id = COALESCE(wanted_id, ?) WHERE id = ?').run(s.wantedId, s.id)
    })
    added++
  }
  return added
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
  private anotar() { this.revisado = { marca: marcaBase(this.db), at: Date.now() } }
  buscar(): Llegado[] { return buscarLlegados(this.db, this.deps) }

  sync(): number {
    if (this.vigente()) return 0
    const n = syncArrived(this.db, this.deps)
    this.anotar()
    return n
  }

  luego(): Promise<number> {
    if (this.vigente()) return Promise.resolve(0)
    if (!this.buscarFuera) return Promise.resolve(this.sync())
    this.enCurso ??= this.buscarFuera().then((hits) => {
      const n = aplicarLlegados(this.db, hits ?? [], this.deps)
      if (hits) this.anotar()
      return n
    }).finally(() => { this.enCurso = null })
    return this.enCurso
  }
}
