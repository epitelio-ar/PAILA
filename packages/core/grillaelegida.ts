// Cuál grilla se ve cuando un tema tiene dos (E25, 13/12): la de PAILA y la que trajo Rekordbox o Serato. Al calcular la de
// PAILA de un tema que ya tenía la otra («Escuchar también los que tienen grilla de Rekordbox»), el juez (core/analysis/
// gridjuez.ts) mide las dos contra el audio y el veredicto queda en `dj_grid_juicio`, con la huella de las dos grillas: si
// una cambia (se vuelve a traer de Rekordbox, se recalcula), el veredicto ya no vale y queda lo de siempre. Solo para verla
// en PAILA: al exportar viaja la de siempre (`DjData.grid`), así la grilla de Rekordbox nunca se pisa.
import type { Db } from './db'
import type { DjData, StoredGrid } from './djdata'
import { shiftGrid } from './analysis/grid'
import { juzgar, type Juicio, type Oido } from './analysis/gridjuez'
import type { GridMethod } from '@paila/shared/types'

/** Una cuenta corta de la grilla (FNV-1a de sus tramos): cambia si cambia cualquier golpe. */
function huella(g: StoredGrid): string {
  const s = `${g.method}|${g.bpm}|${JSON.stringify(g.segments)}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return `${g.method}:${h.toString(36)}`
}

/** Las dos grillas que se comparan: la de PAILA de ese método y la de Rekordbox o Serato (la que gana al exportar). */
function par(dj: DjData, id: number, method?: GridMethod) {
  const gs = dj.grids(id)
  const suya = gs.find((g) => g.rbTime), paila = gs.find((g) => !g.rbTime && (!method || g.method === method))
  return suya && paila ? { suya, paila } : null
}

/** Juzga las dos grillas de un tema con lo que se oyó al calcular la de PAILA y guarda el veredicto. null si no tiene las dos. */
export function juzgarTema(db: Db, dj: DjData, id: number, method: GridMethod, oido: Oido): Juicio | null {
  const p = par(dj, id, method)
  if (!p) return null
  // la de Rekordbox está guardada en su tiempo: se pasa al de PAILA (los MP3, `rbShift`) para medirla en el mismo audio
  const j = juzgar(oido, p.paila.segments, shiftGrid(p.suya.segments, -dj.rbShift(id)))
  db.prepare(`INSERT INTO dj_grid_juicio (file_id, elige, motivo, datos, huella, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (file_id) DO UPDATE SET elige = excluded.elige, motivo = excluded.motivo, datos = excluded.datos, huella = excluded.huella, at = excluded.at`)
    .run(id, j.elige, j.motivo, JSON.stringify(j), `${huella(p.paila)}|${huella(p.suya)}`, new Date().toISOString())
  return j
}

/** El veredicto de un tema, si todavía vale (las dos grillas son las mismas que se juzgaron), con las dos grillas. */
export function juicioVigente(db: Db, dj: DjData, id: number): { juicio: Juicio; paila: StoredGrid; suya: StoredGrid } | null {
  const r = db.prepare('SELECT datos, huella FROM dj_grid_juicio WHERE file_id = ?').get(id) as { datos: string; huella: string } | undefined
  if (!r) return null
  const method = r.huella.split(':')[0] as GridMethod
  const p = par(dj, id, method)
  if (!p || r.huella !== `${huella(p.paila)}|${huella(p.suya)}`) return null
  return { juicio: JSON.parse(r.datos) as Juicio, ...p }
}
