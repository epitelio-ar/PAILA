// La firma del Historial: cambia solo cuando cambia algo que el Historial muestra (las tablas de lo que PAILA hizo y los temas a
// los que apuntan), y no con cualquier escritura en la base. Antes era `total_changes()` + `data_version`: el análisis, las búsquedas
// de tapas o el estado de la colección escribían cada pocos segundos y el Historial se rearmaba entero (0,2–0,7 s con la ventana
// trabada) hasta 333 veces en un día (registros del autor del 17/12: los «cuelgues»). Lee los datos mismos, así que ve también lo
// que escribe otro proceso (el análisis va aparte). Es solo lo de la base: los discos conectados y el idioma los suma core/history.ts.
import type { Db } from './db'

/** Las tablas que lee el armado del Historial (core/history*.ts y las fuentes de `HistoryDeps`). Las que no existen se saltean. */
export const TABLAS_DEL_HISTORIAL = [
  'files', 'roots', 'journal', 'moves_log', 'trash_log', 'replacements', 'improve_log', 'copies_log', 'tandas', 'empty_dirs_log',
  'empty_dirs_readonly', 'backups', 'backup_state', 'archive_trashed', 'archives', 'archive_extracted', 'op_journal', 'stems_made',
  'inbox_added', 'list_imports', 'playlist_ops', 'playlists', 'playlist_items', 'requests', 'request_items', 'request_import',
  'request_merged', 'request_merges', 'request_versions',
]

/** Una marca de tiempo o un «ya no»: deshacer, restaurar, borrar o completar cambia una fila sin sumar ni sacar ninguna. */
const SE_MARCA = /(_at$|^complete$|^done$|^estado$|^status$)/

/**
 * Arma la consulta de la firma una vez por base (las columnas no cambian mientras PAILA está abierta): por cada tabla, cuántas
 * filas, la última y cuántas tienen cada marca puesta; de `files`, además, la última vez que se leyó un tema (un tema cambiado
 * por afuera puede dejar de poder deshacerse).
 */
export function consultaFirma(db: Db): () => string {
  const existe = new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name))
  const partes: string[] = []
  for (const t of TABLAS_DEL_HISTORIAL) {
    if (!existe.has(t)) continue
    const cols = (db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all() as { name: string }[]).map((c) => c.name)
    const marcas = cols.filter((c) => SE_MARCA.test(c)).map((c) => `IFNULL(SUM(${c} IS NULL), 0)`)
    if (t === 'files' && cols.includes('probed_at')) marcas.push(`IFNULL(MAX(probed_at), '')`)
    partes.push(`(SELECT COUNT(*) || '.' || IFNULL(MAX(rowid), 0)${marcas.map((m) => ` || '.' || ${m}`).join('')} FROM ${t})`)
  }
  const sql = db.prepare(`SELECT ${partes.length ? partes.join(` || '|' || `) : "''"} AS f`)
  return () => (sql.get() as { f: string }).f
}
