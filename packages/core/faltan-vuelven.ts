// «Faltan o suenan mal»: un tema marcado «llegó» cuyo archivo ya no está en ningún lado (ni en tu Música, ni en la papelera, ni en la
// Bandeja, y PAILA no lo movió: core/rastro-bajadas.ts) vuelve a faltar solo, y queda anotado (tabla faltan_vuelven y la nota del
// tema). Con el disco desconectado no se toca nada: que no esté no dice nada. Solo cambia la base, nunca archivos. Lo corre PAILA al
// abrir y Sonido al mirar dónde quedó cada tema (apps/paila/electron/ipc/rastro.ts); de los renglones de una lista, core/requests-sync.ts. Caso real: 43 temas del 01/11 seguían como «llegó»
// con una ruta que ya no existía (D:\PAILA-trabajo\rastro-napia-2026-12-08). Tests: tests/faltan-vuelven.test.ts.
import { transaction, type Db } from './db'
import { Rastreador, type OpcionesRastro } from './rastro-bajadas'
import type { FaltaQueVuelve } from '@paila/shared/types'
import { fecha, textos } from '@paila/shared/idioma'

const T = textos({
  nota: {
    es: (d: string) => `Figuraba como llegado, pero el archivo ya no estaba en ningún lado (lo vio PAILA el ${d}): vuelve a faltar.`,
    en: (d: string) => `It was marked as arrived, but the file was nowhere to be found anymore (PAILA saw it on ${d}): it's missing again.`,
  },
})

/** Pasa a «falta» lo que llegó y ya no está. Devuelve los que volvieron (vacío si no hubo ninguno). `solo`: mirar solo estas filas. */
export function faltanQueVuelven(db: Db, o: OpcionesRastro, ahora = new Date(), solo?: Set<number>): FaltaQueVuelve[] {
  const filas = (db.prepare("SELECT id, artist, title, note, arrived_path AS path, updated_at AS llego FROM wanted WHERE status = 'llego' AND arrived_path IS NOT NULL").all() as
    { id: number; artist: string; title: string; note: string; path: string; llego: string }[]).filter((f) => !solo || solo.has(f.id))
  if (!filas.length) return []
  const rastro = new Rastreador(db, o).seguirTodos(filas.map((f) => ({ path: f.path })))
  const vuelven = filas.filter((_, i) => rastro[i].grupo === 'noEsta')
  if (!vuelven.length) return []
  const at = ahora.toISOString()
  const nota = T.nota(fecha(ahora))
  transaction(db, () => {
    const upd = db.prepare("UPDATE wanted SET status = 'pendiente', arrived_path = NULL, note = ?, updated_at = ? WHERE id = ? AND status = 'llego'")
    const log = db.prepare('INSERT INTO faltan_vuelven (wanted_id, artist, title, path, llego_at, at) VALUES (?, ?, ?, ?, ?, ?)')
    for (const f of vuelven) {
      upd.run(f.note ? `${f.note} · ${nota}` : nota, at, f.id)
      log.run(f.id, f.artist, f.title, f.path, f.llego, at)
    }
  })
  return vuelven.map((f) => ({ wantedId: f.id, artist: f.artist, title: f.title, path: f.path, at }))
}

/** Lo que volvió a faltar (lo más nuevo primero), para mostrarlo. */
export function faltasQueVolvieron(db: Db, limite = 200): FaltaQueVuelve[] {
  return db.prepare('SELECT wanted_id AS wantedId, artist, title, path, at FROM faltan_vuelven ORDER BY id DESC LIMIT ?').all(limite) as unknown as FaltaQueVuelve[]
}
