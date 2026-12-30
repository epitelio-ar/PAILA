// Ayuda de los tests de repetidos con archivos de verdad: un grupo como lo guarda Duplicados, sin tener que analizar el sonido.
import { parPendiente } from '@paila/core/revision-armar'
import type { Db } from '@paila/core/db'
import type { DupGroup, DupItem, RepetidosAlDia } from '@paila/shared/types'

/** Suenan igual: PAILA no elige ninguna (`keep`), pregunta. */
export function grupoDe(db: Db, ids: number[], o: Partial<DupGroup> = {}): DupGroup {
  const items = ids.map((id): DupItem => {
    const f = db.prepare('SELECT id, rel_path AS rel, ext, size, kbps, duration, kind, artist, title FROM files WHERE id = ?').get(id) as unknown as DupItem
    return { ...f, grade: null, tagged: !!(f.artist && f.title), playlists: [] }
  })
  return { level: 'quality', label: 'prueba', why: 'suenan igual', items, keep: null, similarity: 0.97, warning: null, decidir: true, ...o }
}
/** Cuántos grupos esperan que la persona diga. */
export const cartasDe = (r: RepetidosAlDia | null) => (r?.grupos ?? []).filter(parPendiente).length
