// Las grillas de PAILA ya guardadas, en la octava del BPM de la ficha o en el rango del género (analysis/gridfold.ts):
// una vez para las que se calcularon antes del arreglo del 08/12 (`refoldGridsOnce`, al abrir la app) y cada vez que
// cambian los rangos en Configuración (`applyBpmStyles`). Las de Rekordbox y Serato no se tocan: vuelven como vinieron.
import { transaction, type Db } from './db'
import { foldGridAnalysis, styleRange } from './analysis/gridfold'
import { tempoRange, type Grid } from './analysis/grid'
import type { BpmStyle } from './analysis/bpmrange'

/** Ya se pasaron una vez las grillas viejas (antes del 08/12 la grilla no iba al rango del género). */
export const GRID_FOLD_SETTING = 'grid_fold_v'

/** Pone en la octava de la ficha (o en el rango de su género) las grillas de PAILA que no lo están. Devuelve cuántas cambiaron. */
export function refoldGrids(db: Db, styles?: BpmStyle[]): number {
  const rows = db.prepare(`SELECT g.file_id AS id, g.method, g.bpm, g.segments, g.error_ms AS errorMs, g.variable, g.bar_energy AS barEnergy, f.genre, f.rel_path AS rel, a.bpm AS card
    FROM dj_grid g JOIN files f ON f.id = g.file_id LEFT JOIN analysis a ON a.file_id = g.file_id WHERE g.method IN ('beatthis', 'degara')`).all() as
    { id: number; method: string; bpm: number; segments: string; errorMs: number | null; variable: number; barEnergy: string | null; genre: string | null; rel: string; card: number | null }[]
  const upd = db.prepare('UPDATE dj_grid SET bpm = ?, segments = ?, bar_energy = ? WHERE file_id = ? AND method = ?')
  const tempo = db.prepare('UPDATE dj_tempo SET lo = ?, hi = ? WHERE file_id = ? AND method = ?')
  let changed = 0
  transaction(db, () => {
    for (const r of rows) {
      const range = styleRange(r.genre, r.rel, styles)
      if (r.bpm >= range.min && r.bpm < range.max && (!r.card || Math.abs(r.bpm / r.card - 1) < 0.3)) continue // ya está bien
      const grid: Grid = { bpm: r.bpm, segments: JSON.parse(r.segments), errorMs: r.errorMs ?? 0, variable: !!r.variable }
      const f = foldGridAnalysis({ grid, barEnergy: r.barEnergy ? (JSON.parse(r.barEnergy) as number[]) : [] }, range.min, range.max, r.card)
      if (f.grid === grid) continue
      upd.run(f.grid!.bpm, JSON.stringify(f.grid!.segments), f.barEnergy.length ? JSON.stringify(f.barEnergy) : null, r.id, r.method)
      const t = tempoRange(f.grid!.segments)
      if (t) tempo.run(t.lo, t.hi, r.id, r.method)
      changed++
    }
  })
  return changed
}

/** La primera vez (al abrir la app), las grillas guardadas antes del arreglo. Devuelve cuántas cambiaron (0 si ya se hizo). */
export function refoldGridsOnce(db: Db, styles?: BpmStyle[]): number {
  if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(GRID_FOLD_SETTING)) return 0
  const n = refoldGrids(db, styles)
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(GRID_FOLD_SETTING, '1')
  return n
}
