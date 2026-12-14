// Cuándo llegó cada tema a la Música. La fecha del archivo no sirve: cambia cada vez que PAILA le escribe los tags (en la base de
// El autor, 3.078 temas de hace años decían 2026), y `probed_at` es la última vez que se leyó, no la primera. Por eso el escaneo anota
// en `vistos` (v65) la primera vez que PAILA ve cada tema, y esa fecha no cambia más: ni con tags nuevos, ni al moverlo, ni al
// reemplazarlo por una copia mejor. Es solo una fecha por número de tema, sin nada de la persona.
// «Llegó» (llegadaSql): si PAILA lo vio más de un día después de que agregaste la carpeta, llegó ese día. Si lo vio con la carpeta
// (ya estaba), cuenta la fecha del archivo, pero solo si nadie lo tocó desde entonces; si no, no se sabe y no se inventa.
// Lo usan el Inicio («Llegaron hace poco», core/inicio.ts), las playlists con regla «Agregados en los últimos N días»
// (core/playlists.ts) y la fecha de alta que va a Rekordbox (core/rekordbox.ts). Nació del informe del resumen del año
// (docs/pruebas/2026-12-13-resumen-del-anio.md). Tests: tests/vistos.test.ts.
import type { Db } from './db'
import { fechaLocal } from './notasdeuso'

/** Un ISO de la base pasado a milisegundos, en SQL (como files.mtime). */
const msSql = (col: string) => `CAST(ROUND((julianday(${col}) - 2440587.5) * 86400000) AS INTEGER)`

/**
 * Cuándo llegó el tema a la Música, en milisegundos, o NULL si no se sabe. Necesita `files f` y {@link joinVistos}.
 * Sin fila en `vistos` (no pasa después de la v65, salvo en una base armada a mano) vale la fecha del archivo, como antes.
 */
export function llegadaSql(f = 'f', v = 'v', r = 'r'): string {
  return `(CASE WHEN ${v}.at IS NULL THEN ${f}.mtime
    WHEN julianday(${v}.at) - julianday(${r}.added_at) > 1 THEN ${msSql(`${v}.at`)}
    WHEN ${f}.mtime <= ${msSql(`${v}.at`)} THEN ${f}.mtime END)`
}

/** Los dos LEFT JOIN que pide {@link llegadaSql}. */
export const joinVistos = (f = 'f', v = 'v', r = 'r') => `LEFT JOIN vistos ${v} ON ${v}.file_id = ${f}.id LEFT JOIN roots ${r} ON ${r}.id = ${f}.root_id`

/** Para el escaneo: anota la primera vez que ve un tema (si ya estaba anotado, no cambia nada). */
export function anotadorDeVistos(db: Db): (rootId: number, rel: string, at: string) => void {
  const st = db.prepare('INSERT OR IGNORE INTO vistos (file_id, at) SELECT id, ? FROM files WHERE root_id = ? AND rel_path = ?')
  return (rootId, rel, at) => { st.run(at, rootId, rel) }
}

/**
 * El día de alta para Rekordbox (AAAA-MM-DD): cuándo llegó; si no se sabe, cuándo lo vio PAILA por primera vez. En la hora de la compu:
 * en hora universal, un tema que llegó a las 22 h en Argentina figuraba con fecha del día siguiente (revisión del 13/12, m8).
 */
export function diaDeAlta(r: { llegadaMs?: number | null; vistoAt?: string | null; probedAt: string | null }, ahora = new Date()): string {
  const ms = r.llegadaMs ?? (r.vistoAt ? Date.parse(r.vistoAt) : r.probedAt ? Date.parse(r.probedAt) : NaN)
  return fechaLocal(Number.isFinite(ms) ? new Date(ms) : ahora)
}
