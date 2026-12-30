// Lo que el módulo «¿son el mismo?» saca de la base: los códigos de grabación que ya se leyeron de los tags (file_isrc) y lo que
// la persona ya contestó sobre repetidos: los archivos que dijo que se quedan (dejar_como_esta, grupo 'repetidos').
// Ahí entran dos cosas: «No son duplicados» / «Dejar así», y lo que devolvió de la papelera A MANO, archivo por archivo («este lo
// quiero»: lo anota core/trash.ts al restaurar). Deshacer una tanda entera NO es eso: es arrepentirse de un Aplicar, y esas copias
// se vuelven a proponer. Lo devuelto a mano antes de que esto existiera (o con una versión anterior de PAILA) se reconoce en la
// papelera por cómo quedó la tanda (`devueltosSinAnotar`); al guardar los grupos queda anotado (`anotarDevueltos`).
import type { Db } from '../db'
import { dejadosDe, dejarComoEsta } from '../estado-dejar'
import { guardarAjuste, leerAjuste } from '../datos/ajustes'

/** Los códigos de grabación de cada tema, si valen para el archivo de hoy. Un tag puede traer dos. */
export function codigosDe(db: Db): (id: number) => string[] {
  const filas = db.prepare(`SELECT i.file_id AS id, i.isrc FROM file_isrc i JOIN files f ON f.id = i.file_id
    WHERE i.isrc IS NOT NULL AND i.size = f.size AND ABS(i.mtime - f.mtime) < 1`).all() as { id: number; isrc: string }[]
  const de = new Map(filas.map((r) => [r.id, [...new Set(r.isrc.toUpperCase().split(/[^A-Z0-9]+/).filter((x) => x.length === 12))]]))
  return (id) => de.get(id) ?? []
}

const HASTA = 'repetidos.devueltos'
/** Una tanda deshecha entera vuelve toda junta: todas sus filas restauradas, en un par de minutos. */
const SEGUNDOS_DE_UNA_TANDA = 120
/**
 * Lo que la persona devolvió de la papelera a mano y todavía no está anotado como «se queda»: de una tanda de repetidos volvieron
 * algunos y otros no, o volvieron en varias veces. Con cada uno va la copia que se había quedado en su lugar. Solo lee.
 */
function devueltosSinAnotar(db: Db): { ids: number[]; hasta: string | null } {
  const desde = leerAjuste(db, HASTA) ?? ''
  const filas = db.prepare(`SELECT t.file_id AS a, t.kept_id AS b, t.restored_at AS at FROM trash_log t
    JOIN (SELECT batch_id, COUNT(*) AS n, SUM(restored_at IS NOT NULL) AS r, (julianday(MAX(restored_at)) - julianday(MIN(restored_at))) * 86400 AS s
          FROM trash_log GROUP BY batch_id) x ON x.batch_id = t.batch_id
    WHERE t.restored_at IS NOT NULL AND t.kept_id IS NOT NULL AND t.restored_at > ? AND NOT (x.r = x.n AND x.s <= ?)`).all(desde, SEGUNDOS_DE_UNA_TANDA) as { a: number; b: number; at: string }[]
  return { ids: [...new Set(filas.flatMap((x) => [x.a, x.b]))], hasta: filas.reduce<string | null>((m, x) => (m == null || x.at > m ? x.at : m), null) }
}
/**
 * Los anota en la base (lo llama quien guarda los grupos, core/repetidos-guardados.ts) y recuerda hasta cuándo miró: lo que después
 * se saque de «dejados» no vuelve a entrar solo.
 */
export function anotarDevueltos(db: Db) {
  const d = devueltosSinAnotar(db)
  if (d.hasta == null) return
  const estan = db.prepare('SELECT 1 FROM files WHERE id = ?')
  dejarComoEsta(db, 'repetidos', d.ids.filter((id) => estan.get(id)))
  guardarAjuste(db, HASTA, d.hasta)
}

/**
 * Lo que devuelve la papelera desde que lo anota ella misma (core/trash.ts) no se deduce por las fechas: una tanda entera que tardó más de
 * dos minutos, o con uno que no pudo volver, pasaba por «de a uno, a mano» y sus copias no se volvían a mostrar.
 */
export function yaMirado(db: Db) {
  const { m } = db.prepare('SELECT MAX(restored_at) AS m FROM trash_log').get() as { m: string | null }
  if (m && m > (leerAjuste(db, HASTA) ?? '')) guardarAjuste(db, HASTA, m)
}

/** Lo que se acaba de devolver de la papelera a mano (renglones de trash_log): si era un repetido, él y la copia que quedó en su lugar se quedan. */
export function devueltoAMano(db: Db, logIds: number[]) {
  const par = db.prepare('SELECT file_id AS a, kept_id AS b FROM trash_log WHERE id = ? AND kept_id IS NOT NULL')
  const ids = logIds.flatMap((id) => { const p = par.get(id) as { a: number; b: number } | undefined; return p ? [p.a, p.b] : [] })
  if (ids.length) dejarComoEsta(db, 'repetidos', [...new Set(ids)])
}

/** Los archivos que la persona dijo que se quedan: no vuelven a proponerse ni a contar como repetidos. Solo lee. */
export function dejadosRepetidos(db: Db): Set<number> {
  return new Set([...dejadosDe(db, 'repetidos'), ...devueltosSinAnotar(db).ids])
}
