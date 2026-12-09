// Las listas traídas repetidas se juntan en una (el autor, 09/12: "junta"). Antes de que "Traer una lista" ofreciera actualizar la
// que ya estaba, traer dos veces la misma armaba otro pedido sobre la misma playlist: en el uso real del 24 y 25/10 quedaron cinco
// «Fiesta 2026». Se juntan los pedidos vivos de una misma playlist: queda el más nuevo (el emparejado más al día) y de los otros
// trae lo que le falta: lo que decidiste ("No es", "Los dos"), lo que llegó por la Bandeja, lo anotado en «Mejorar calidad» y los
// temas que solo estaban en ellos. Nada se borra: los otros quedan escondidos (deshechos) y la playlist y «Mejorar calidad» no se
// tocan. Se deshace desde el Historial, y una juntada deshecha no se vuelve a hacer sola. Solo cambia la base, nunca archivos.
import type { Db } from './db'
import { transaction } from './db'
import { sameSong } from './listmatch'
import { SURE } from './requests'
import type { HistoryDetailRow, HistoryEntry } from '@paila/shared/types'
import { textos, cant, fechaHora } from '@paila/shared/idioma'

const T = textos({
  resumen: { es: (n: number, nombre: string) => `Juntó ${cant(n, 'lista repetida', 'listas repetidas')} en «${nombre}»`, en: (n: number, nombre: string) => `Merged ${cant(n, 'repeated list', 'repeated lists')} into «${nombre}»` },
  decision: { es: 'trae lo que decidiste', en: 'brings what you decided' },
  llego: { es: 'trae lo que llegó', en: 'brings what arrived' },
  anotado: { es: 'trae lo anotado', en: 'brings what was noted' },
  suma: { es: 'se suma (estaba solo en la otra)', en: 'added (it was only in the other one)' },
  juntada: { es: (cuando: string) => `La traída el ${cuando}, juntada en esta`, en: (cuando: string) => `The one brought in on ${cuando}, merged into this one` },
  noEsta: { es: 'Esa juntada ya no está.', en: 'That merge is no longer there.' },
  yaDeshecha: { es: 'Ya está deshecha.', en: 'It is already undone.' },
})

interface Fila { id: number; request_id: number; position: number; artist: string; title: string; kind: string; file_id: number | null; decision: string | null; why: string; wanted_id: number | null; wanted_created: number; arrived_at: string | null }
type Campos = Pick<Fila, 'kind' | 'file_id' | 'decision' | 'why' | 'wanted_id' | 'wanted_created' | 'arrived_at'>
/** Lo que cambió una juntada, para deshacerla: cada tema del que quedó como estaba antes, los temas que se mudaron y las parejas de "Los dos". */
interface Datos { merged: number[]; nombre: string; cambios: { id: number; antes: Campos; que: string }[]; mudados: { id: number; de: number; position: number }[]; versiones: { item: number; antes: number }[] }

const CAMPOS = ['kind', 'file_id', 'decision', 'why', 'wanted_id', 'wanted_created', 'arrived_at'] as const
const campos = (f: Fila): Campos => ({ kind: f.kind, file_id: f.file_id, decision: f.decision, why: f.why, wanted_id: f.wanted_id, wanted_created: f.wanted_created, arrived_at: f.arrived_at })
const filas = (db: Db, requestId: number) => db.prepare('SELECT id, request_id, position, artist, title, kind, file_id, decision, why, wanted_id, wanted_created, arrived_at FROM request_items WHERE request_id = ? ORDER BY position, id').all(requestId) as unknown as Fila[]
const versionDe = (db: Db, itemId: number) => (db.prepare('SELECT of_item AS o FROM request_versions WHERE item_id = ?').get(itemId) as { o: number } | undefined)?.o ?? null
const tieneVersion = (db: Db, itemId: number) => (db.prepare('SELECT item_id AS i FROM request_versions WHERE of_item = ?').get(itemId) as { i: number } | undefined)?.i ?? null

/** Los grupos de pedidos repetidos: vivos, de la misma playlist, que no vengan de Rekordbox ni de una juntada deshecha (el más nuevo al final). */
export function repetidas(db: Db): number[][] {
  const rs = db.prepare(
    `SELECT id, playlist_id AS pl FROM requests WHERE undone_at IS NULL AND playlist_id IS NOT NULL
       AND id NOT IN (SELECT request_id FROM request_import WHERE import_id IS NOT NULL) ORDER BY id`,
  ).all() as { id: number; pl: number }[]
  // una juntada que deshiciste no se vuelve a hacer sola: sus pedidos quedan como estaban
  const deshechas = new Set((db.prepare('SELECT survivor, data FROM request_merges WHERE undone_at IS NOT NULL').all() as { survivor: number; data: string }[])
    .flatMap((m) => [m.survivor, ...(JSON.parse(m.data) as Datos).merged]))
  const por = new Map<number, number[]>()
  for (const r of rs) if (!deshechas.has(r.id)) por.set(r.pl, [...(por.get(r.pl) ?? []), r.id])
  return [...por.values()].filter((g) => g.length > 1)
}

/** Junta un grupo en el más nuevo. Devuelve el número de la juntada. Corre en su transacción. */
export function juntar(db: Db, grupo: number[]): number {
  const [queda, ...otros] = [...grupo].sort((a, b) => b - a)
  const d: Datos = { merged: otros, nombre: (db.prepare('SELECT name FROM requests WHERE id = ?').get(queda) as { name: string }).name, cambios: [], mudados: [], versiones: [] }
  let id = 0
  transaction(db, () => {
    const mios = filas(db, queda).filter((f) => versionDe(db, f.id) == null)
    let siguiente = Math.max(0, ...mios.map((f) => f.position)) + 1
    const cambiar = (f: Fila, nuevo: Partial<Campos>, que: string) => {
      if (!d.cambios.some((c) => c.id === f.id)) d.cambios.push({ id: f.id, antes: campos(f), que })
      Object.assign(f, nuevo)
      db.prepare(`UPDATE request_items SET ${CAMPOS.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...CAMPOS.map((k) => f[k]), f.id)
    }
    const mudar = (o: Fila, position: number) => {
      d.mudados.push({ id: o.id, de: o.request_id, position: o.position })
      db.prepare('UPDATE request_items SET request_id = ?, position = ? WHERE id = ?').run(queda, position, o.id)
    }
    // del más nuevo al más viejo: si dos dicen cosas distintas, vale la más reciente
    for (const otro of otros) {
      const usados = new Set<number>()
      for (const o of filas(db, otro)) {
        if (versionDe(db, o.id) != null) continue // la versión pedida de "Los dos" va con su tema, abajo
        const m = mios.find((f) => !usados.has(f.id) && sameSong(f, o))
        const v = tieneVersion(db, o.id)
        if (!m) {
          // solo estaba en el otro: se suma al final, con su versión pedida si tenía
          const pos = siguiente++
          mudar(o, pos)
          if (v != null) mudar(filas(db, otro).find((x) => x.id === v)!, pos)
          mios.push({ ...o, request_id: queda, position: pos })
          continue
        }
        usados.add(m.id)
        // lo que decidiste del mismo archivo: solo la decisión (cómo lo encontró queda como en el más nuevo); lo que llegó por la
        // Bandeja, con su archivo, salvo que el más nuevo haya encontrado otro seguro; sin archivo en el más nuevo, todo
        const seguro = m.file_id != null && (SURE as string[]).includes(m.kind)
        const mismo = o.file_id != null && o.file_id === m.file_id
        const todo = m.file_id == null || (o.kind === 'llego' && (mismo || !seguro))
        if (m.decision == null && o.decision != null && (todo || mismo)) {
          cambiar(m, todo ? { kind: o.kind, file_id: o.file_id, decision: o.decision, why: o.why, arrived_at: o.arrived_at ?? m.arrived_at } : { decision: o.decision }, o.kind === 'llego' ? T.llego : T.decision)
          if (v != null && tieneVersion(db, m.id) == null) {
            d.versiones.push({ item: v, antes: o.id })
            mudar(filas(db, otro).find((x) => x.id === v)!, m.position)
            db.prepare('UPDATE request_versions SET of_item = ? WHERE item_id = ?').run(m.id, v)
          }
        }
        if (m.wanted_id == null && o.wanted_id != null) cambiar(m, { wanted_id: o.wanted_id, wanted_created: o.wanted_created }, T.anotado)
        else if (m.wanted_id != null && m.wanted_id === o.wanted_id && o.wanted_created && !m.wanted_created) cambiar(m, { wanted_created: 1 }, T.anotado)
      }
    }
    const now = new Date().toISOString()
    id = Number(db.prepare('INSERT INTO request_merges (survivor, data, created_at) VALUES (?, ?, ?)').run(queda, JSON.stringify(d), now).lastInsertRowid)
    for (const o of otros) {
      db.prepare('INSERT OR REPLACE INTO request_merged (request_id, merge_id) VALUES (?, ?)').run(o, id)
      db.prepare('UPDATE requests SET undone_at = ? WHERE id = ?').run(now, o)
    }
  })
  return id
}

/** Al abrir: junta todas las repetidas. Devuelve cuántos pedidos se juntaron. */
export function juntarRepetidas(db: Db): number {
  let n = 0
  for (const g of repetidas(db)) { juntar(db, g); n += g.length - 1 }
  return n
}

/** Deshace una juntada: cada pedido vuelve a estar como antes. */
export function deshacerJuntada(db: Db, id: number): number {
  const r = db.prepare('SELECT survivor, data, undone_at AS undone FROM request_merges WHERE id = ?').get(id) as { survivor: number; data: string; undone: string | null } | undefined
  if (!r) throw new Error(T.noEsta)
  if (r.undone) throw new Error(T.yaDeshecha)
  const d = JSON.parse(r.data) as Datos
  transaction(db, () => {
    for (const v of d.versiones) db.prepare('UPDATE request_versions SET of_item = ? WHERE item_id = ?').run(v.antes, v.item)
    for (const m of d.mudados) db.prepare('UPDATE request_items SET request_id = ?, position = ? WHERE id = ?').run(m.de, m.position, m.id)
    for (const c of d.cambios) db.prepare(`UPDATE request_items SET ${CAMPOS.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...CAMPOS.map((k) => c.antes[k]), c.id)
    for (const o of d.merged) {
      db.prepare('DELETE FROM request_merged WHERE request_id = ? AND merge_id = ?').run(o, id)
      db.prepare('UPDATE requests SET undone_at = NULL WHERE id = ?').run(o)
    }
    db.prepare('UPDATE request_merges SET undone_at = ? WHERE id = ?').run(new Date().toISOString(), id)
  })
  return d.merged.length
}

/** Las juntadas, para el Historial. */
export function juntadasHistorial(db: Db): HistoryEntry[] {
  return (db.prepare('SELECT id, data, created_at AS at, undone_at AS undone FROM request_merges ORDER BY id DESC').all() as { id: number; data: string; at: string; undone: string | null }[]).map((m) => {
    const d = JSON.parse(m.data) as Datos
    return { kind: 'juntadas' as const, id: m.id, at: m.at, files: d.cambios.length + d.mudados.length, summary: T.resumen(d.merged.length, d.nombre), undone: !!m.undone, canUndo: !m.undone, whyNot: m.undone ? T.yaDeshecha : null, note: null }
  })
}

/** Qué cambió una juntada, tema por tema. */
export function juntadaDetalle(db: Db, id: number): HistoryDetailRow[] {
  const r = db.prepare('SELECT data, undone_at AS undone FROM request_merges WHERE id = ?').get(id) as { data: string; undone: string | null } | undefined
  if (!r) return []
  const d = JSON.parse(r.data) as Datos
  const nombre = (itemId: number) => { const x = db.prepare('SELECT position, artist, title FROM request_items WHERE id = ?').get(itemId) as { position: number; artist: string; title: string } | undefined; return x ? `${x.position}. ${x.artist ? `${x.artist} - ` : ''}${x.title}` : String(itemId) }
  return [
    ...d.merged.map((o) => ({ name: T.juntada(fechaHora((db.prepare('SELECT created_at AS at FROM requests WHERE id = ?').get(o) as { at: string } | undefined)?.at ?? '', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })), folder: '', what: d.nombre, before: null, after: null, undone: !!r.undone })),
    ...d.cambios.map((c) => ({ name: nombre(c.id), folder: '', what: c.que, before: null, after: null, undone: !!r.undone })),
    ...d.mudados.filter((m) => !d.versiones.some((v) => v.item === m.id)).map((m) => ({ name: nombre(m.id), folder: '', what: T.suma, before: null, after: null, undone: !!r.undone })),
  ]
}
