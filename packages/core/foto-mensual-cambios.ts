// Lo hecho y deshecho para la foto mensual (core/foto-mensual.ts, D214): de las mismas tablas que el Historial (core/history.ts), contado
// entre dos fechas o desde siempre. «Hechos» = lo que se hizo en ese tiempo y sigue en pie hoy (lo deshecho no cuenta, como pide el
// informe del resumen del año); «deshechos» = lo que se volvió atrás en ese tiempo. Se cuentan temas distintos, no renglones, salvo
// donde se dice. Solo números: ni rutas, ni nombres, ni los motivos escritos a mano de la papelera. Solo lee.
import type { Db } from './db'

export interface Hecho { hechos: number; deshechos: number }
export interface Cambios {
  /** Temas con algún tag cambiado por PAILA (`temas`), y por campo (title, artist, genre, cover, replaygain…: los del diario). */
  tags: Hecho & { porCampo: Record<string, number> }
  /** Temas que cambiaron de carpeta (`movidos`) o solo de nombre de archivo (`renombrados`); `deshechos`: movimientos vueltos atrás (renglones, con tapas y otros archivos del disco). */
  carpetas: { movidos: number; renombrados: number; deshechos: number }
  /** Temas que pasaron a una copia mejor (Bandeja, Reemplazar, Mejorar calidad). */
  reemplazos: Hecho
  /** A la papelera de PAILA: `hechos` = mandados y no recuperados (`porRepetido`: de esos, desde Duplicados); `deshechos` = recuperados. */
  papelera: Hecho & { porRepetido: number; vaciados: number; bytesVaciados: number }
  /** Temas que entraron a la Música desde la Bandeja (lo que bajó NAPIA y lo que soltaste ahí: la base no los separa). */
  bandeja: Hecho
  /** Temas anotados en «Faltan o suenan mal» y los que llegaron (o se reemplazaron) de esa lista. */
  pedidos: { anotados: number; llegaron: number }
  /** Playlists creadas (sin carpetas) y listas traídas de otro lado que siguen. */
  playlists: { creadas: number; listasTraidas: number }
  /** Temas llevados a Rekordbox (por la fecha de su última exportación) y archivos copiados afuera, por destino (celular, pendrive…). */
  llevados: { rekordbox: number; copias: Record<string, number> }
  /** Temas separados en partes (voz, batería…) y carpetas vacías sacadas. */
  otros: { separados: number; carpetasVacias: number }
}

/** ¿Existe esa tabla? Una base de una PAILA más vieja puede no tenerla. */
export const hayTabla = (db: Db, t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)

/**
 * Lo hecho entre `desde` y `hasta` (ISO, como guarda la base); `desde` null: desde siempre. Lo deshecho después de `hasta` igual
 * resta: la foto dice cómo quedó, no cómo estaba.
 */
export function cambiosEntre(db: Db, desde: string | null, hasta: string): Cambios {
  const en = (col: string) => `${col} IS NOT NULL AND ${col} < ? ${desde ? `AND ${col} >= ?` : ''}`
  const p = desde ? [hasta, desde] : [hasta]
  const n = (tabla: string, sql: string) => hayTabla(db, tabla) ? Number((db.prepare(sql).get(...p) as { n: number | null }).n ?? 0) : 0

  const porCampo: Record<string, number> = {}
  if (hayTabla(db, 'journal')) {
    for (const r of db.prepare(`SELECT field, COUNT(DISTINCT file_id) AS n FROM journal WHERE ${en('applied_at')} AND undone_at IS NULL GROUP BY field ORDER BY field`).all(...p) as { field: string; n: number }[]) porCampo[r.field] = r.n
  }
  const copias: Record<string, number> = {}
  if (hayTabla(db, 'copies_log')) for (const r of db.prepare(`SELECT kind, COUNT(*) AS n FROM copies_log WHERE ${en('at')} GROUP BY kind ORDER BY kind`).all(...p) as { kind: string; n: number }[]) copias[r.kind] = r.n

  return {
    tags: {
      hechos: n('journal', `SELECT COUNT(DISTINCT file_id) AS n FROM journal WHERE ${en('applied_at')} AND undone_at IS NULL`),
      deshechos: n('journal', `SELECT COUNT(DISTINCT file_id) AS n FROM journal WHERE ${en('undone_at')}`),
      porCampo,
    },
    carpetas: movimientos(db, desde, hasta),
    reemplazos: {
      hechos: n('replacements', `SELECT COUNT(DISTINCT file_id) AS n FROM replacements WHERE ${en('created_at')} AND undone_at IS NULL`),
      deshechos: n('replacements', `SELECT COUNT(*) AS n FROM replacements WHERE ${en('undone_at')}`),
    },
    papelera: {
      hechos: n('trash_log', `SELECT COUNT(DISTINCT file_id) AS n FROM trash_log WHERE ${en('created_at')} AND restored_at IS NULL`),
      porRepetido: n('trash_log', `SELECT COUNT(DISTINCT file_id) AS n FROM trash_log WHERE ${en('created_at')} AND restored_at IS NULL AND reason = 'Duplicados'`),
      deshechos: n('trash_log', `SELECT COUNT(*) AS n FROM trash_log WHERE ${en('restored_at')}`),
      vaciados: n('trash_log', `SELECT COUNT(DISTINCT file_id) AS n FROM trash_log WHERE ${en('purged_at')}`),
      bytesVaciados: n('trash_log', `SELECT SUM(f.size) AS n FROM files f WHERE f.id IN (SELECT file_id FROM trash_log WHERE ${en('purged_at')})`),
    },
    bandeja: {
      hechos: n('inbox_added', `SELECT COUNT(*) AS n FROM inbox_added WHERE ${en('at')} AND undone_at IS NULL`),
      deshechos: n('inbox_added', `SELECT COUNT(*) AS n FROM inbox_added WHERE ${en('undone_at')}`),
    },
    pedidos: {
      anotados: n('wanted', `SELECT COUNT(*) AS n FROM wanted WHERE ${en('added_at')}`),
      llegaron: n('wanted', `SELECT COUNT(*) AS n FROM wanted WHERE status IN ('llego', 'reemplazado') AND ${en('updated_at')}`),
    },
    playlists: {
      creadas: n('playlists', `SELECT COUNT(*) AS n FROM playlists WHERE kind <> 'folder' AND ${en('created_at')}`),
      listasTraidas: n('requests', `SELECT COUNT(*) AS n FROM requests WHERE ${en('created_at')} AND undone_at IS NULL`),
    },
    llevados: { rekordbox: n('rb_exports', `SELECT COUNT(*) AS n FROM rb_exports WHERE ${en('exported_at')}`), copias },
    otros: {
      separados: n('stems_made', `SELECT COUNT(DISTINCT batch) AS n FROM stems_made WHERE ${en('at')} AND undone_at IS NULL`),
      carpetasVacias: n('empty_dirs_log', `SELECT COUNT(*) AS n FROM empty_dirs_log WHERE ${en('at')} AND restored_at IS NULL`),
    },
  }
}

const carpetaDe = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '').toLowerCase()

/** Los movimientos de Organizar (moves_log): las rutas se comparan acá y no salen de esta función. */
function movimientos(db: Db, desde: string | null, hasta: string): Cambios['carpetas'] {
  const out = { movidos: 0, renombrados: 0, deshechos: 0 }
  if (!hayTabla(db, 'moves_log')) return out
  const movidos = new Set<number>(), renombrados = new Set<number>()
  const dentro = (at: string | null) => !!at && at < hasta && (!desde || at >= desde)
  for (const m of db.prepare('SELECT id, file_id AS fileId, from_rel AS de, to_rel AS a, created_at AS at, undone_at AS undone FROM moves_log').all() as
    { id: number; fileId: number | null; de: string; a: string; at: string; undone: string | null }[]) {
    if (dentro(m.undone)) out.deshechos++
    // sin tema: lo que Organizar lleva junto con el disco (tapas, textos), que no es un tema
    if (m.undone || !dentro(m.at) || m.fileId == null) continue
    ;(carpetaDe(m.de) === carpetaDe(m.a) ? renombrados : movidos).add(m.fileId)
  }
  for (const id of movidos) renombrados.delete(id) // el que se movió y además se renombró cuenta como movido
  return { ...out, movidos: movidos.size, renombrados: renombrados.size }
}
