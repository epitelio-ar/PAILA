// "Traer una lista": qué renglón guardado es cada tema de una lista, y el archivo que llegó para cada uno. Lo usan «traerla otra vez»
// (core/requests-update.ts) y la playlist que pide NAPIA (core/playlist-de-napia.ts). Solo cambia la base, nunca archivos.
// Tests: tests/playlist-de-napia.test.ts.
import { transaction, visible, type Db } from './db'
import { sameSong } from './listmatch'
import { requestTitle } from './listnames'
import type { RequestItem } from '@paila/shared/types'

type Tema = { artist: string; title: string; duration?: number | null }

/**
 * Qué renglón de los que están (`hay`) es cada tema de la lista (por su posición): primero los que se escriben igual, después los que son el mismo
 * tema escrito distinto (`sameSong`). Cada renglón, uno solo.
 */
export function emparejar<S extends Tema & { id: number }>(hay: S[], temas: (Tema & { position: number })[]): Map<number, S> {
  const out = new Map<number, S>(), usados = new Set<number>(), orden = [...temas].sort((a, b) => a.position - b.position)
  const igual = (s: Tema, t: Tema) => s.artist === t.artist && s.title === t.title && sameSong(s, t)
  for (const es of [igual, sameSong]) for (const t of orden) {
    const s = out.has(t.position) ? undefined : hay.find((x) => !usados.has(x.id) && es(x, t))
    if (s) { out.set(t.position, s); usados.add(s.id) }
  }
  return out
}

/** El renglón de cada tema en una lista guardada (`hay`), el mismo que tomaría «traerla otra vez». Sin el archivo si ya no está en tu música. */
export function renglones(db: Db, hay: RequestItem[], temas: RequestItem[]): Map<number, RequestItem> {
  const esta = db.prepare(`SELECT 1 FROM files WHERE id = ? AND ${visible()}`)
  return new Map([...emparejar(hay.filter((i) => i.versionOf == null), temas)].map(([p, i]) => [p, i.file && !esta.get(i.file.id) ? { ...i, file: null } : i]))
}

/**
 * El archivo que llegó para cada uno de estos renglones: entra a su lugar cuando esté en tu música (core/requests-sync.ts). Cada uno queda con su
 * propia fila en «Faltan o suenan mal»: dos versiones del mismo tema comparten el nombre, y el archivo de una quedaba anotado en la otra.
 * `si`: ya se dijo que es ese, aunque sus datos digan otra cosa. El que tenía un «no es ese» lo conserva: si no, volvía a entrar el que no era.
 */
export function anotarLlegados(db: Db, xs: { id: number; path: string; si: boolean }[]): void {
  if (!xs.length) return
  const de = db.prepare("SELECT artist, title, wanted_id AS w, wanted_created AS creada, decision = 'no' AND file_id IS NOT NULL AS no FROM request_items WHERE id = ?")
  const sirve = db.prepare(`SELECT 1 FROM wanted WHERE id = ?1 AND file_id IS NULL AND status IN ('pendiente', 'pedido', 'llego')
    AND NOT EXISTS (SELECT 1 FROM request_items i JOIN requests r ON r.id = i.request_id WHERE i.wanted_id = ?1 AND i.id != ?2 AND r.undone_at IS NULL)`)
  const nueva = db.prepare("INSERT INTO wanted (file_id, ref_file_id, artist, title, status, reason, added_at, updated_at) VALUES (NULL, NULL, ?, ?, 'llego', 'falta', ?, ?)")
  const llego = db.prepare("UPDATE wanted SET status = 'llego', arrived_path = ?, updated_at = ? WHERE id = ?")
  const queda = db.prepare("UPDATE request_items SET kind = 'none', file_id = NULL, decision = ?, why = '', wanted_id = ?, wanted_created = ? WHERE id = ?"), conNo = db.prepare('UPDATE request_items SET wanted_id = ?, wanted_created = ? WHERE id = ?')
  transaction(db, () => {
    for (const x of xs) {
      const s = de.get(x.id) as { artist: string; title: string; w: number | null; creada: number; no: number | null }, at = new Date().toISOString()
      const suya = s.w != null && !!sirve.get(s.w, x.id)
      const w = suya ? s.w! : Number(nueva.run(s.artist.trim(), requestTitle(s.title).trim(), at, at).lastInsertRowid)
      llego.run(x.path, at, w)
      if (s.no) conNo.run(w, suya ? s.creada : 1, x.id); else queda.run(x.si ? 'si' : null, w, suya ? s.creada : 1, x.id)
    }
  })
}

/**
 * Entró el archivo de esa fila de «Faltan o suenan mal», que compartían varios renglones (dos versiones del mismo tema): los que no eran ese se
 * siguen buscando, cada uno con la suya. Antes quedaban sin fila: faltaban en la lista y nadie los buscaba más.
 */
export function siguenFaltando(db: Db, wantedId: number): void {
  const nueva = db.prepare("INSERT INTO wanted (file_id, ref_file_id, artist, title, status, reason, added_at, updated_at) VALUES (NULL, NULL, ?, ?, 'pendiente', 'falta', ?, ?)")
  const queda = db.prepare('UPDATE request_items SET wanted_id = ?, wanted_created = 1 WHERE id = ?')
  const otros = db.prepare('SELECT i.id, i.artist, i.title FROM request_items i JOIN requests r ON r.id = i.request_id WHERE i.wanted_id = ? AND i.file_id IS NULL AND r.undone_at IS NULL').all(wantedId) as { id: number; artist: string; title: string }[]
  if (otros.length) transaction(db, () => { for (const s of otros) { const at = new Date().toISOString(); queda.run(Number(nueva.run(s.artist.trim(), requestTitle(s.title).trim(), at, at).lastInsertRowid), s.id) } })
}
