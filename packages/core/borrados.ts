// Lo que se borró para siempre (D229): los temas que estaban en la papelera cuando se vació (o que se aplicaron con «Borrar
// definitivo»). Esos ya no vuelven, y lo que una tanda les había hecho antes (tags, moverlos, reemplazarlos) no se deshace: no frena
// lo demás ni cuenta como falla. Lo usan el Historial (core/history-files.ts, core/history-replace.ts, core/history-cadena.ts) y los
// que deshacen (core/changes.ts, core/organizer.ts). Solo lee. Una fila borrada nunca se restaura, así que un tema no sale de acá.
import type { Db } from './db'

/** Los números de los temas borrados para siempre. Se pide una vez por lista o por deshacer (trash_log no tiene índice por tema). */
export function temasBorrados(db: Db): Set<number> {
  const rs = db.prepare('SELECT DISTINCT file_id AS f FROM trash_log WHERE purged_at IS NOT NULL AND restored_at IS NULL').all() as { f: number }[]
  return new Set(rs.map((r) => r.f))
}
