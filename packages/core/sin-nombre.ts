// Los temas cuyo nombre no dice qué tema son: la única cuenta. La leen Track ID (core/trackid.ts), el Inicio (core/estado-grupos.ts)
// y Ordenar (core/revision.ts); antes cada una tenía su regla y daban tres números (26/12). Qué nombre no sirve lo dice
// `sinNombreUtil` (core/trackid-nombres.ts). No cuentan los sets y enganchados (no son un tema) ni lo que separó PAILA (tiene el
// nombre que le puso). Lo que cada pantalla deja afuera de más, lo dice ella. Tests: tests/numeros-una-sola-cuenta.test.ts.
import { allRows, visible, type Db } from './db'
import { setReason } from '@paila/shared/sets'
import { separadaPorPailaRuta, sinNombreUtil } from './trackid-nombres'

export interface TemaSinNombre {
  id: number; rel: string; artist: string | null; title: string | null; duration: number | null; kind: 'musica' | 'revisar'
  /** PAILA ya lo escuchó: se puede comparar por cómo suena. */
  huella: boolean
}

export function temasSinNombre(db: Db): TemaSinNombre[] {
  const separados = new Set(allRows<{ k: string }>(db, "SELECT root_id || '|' || rel AS k FROM stems_made WHERE undone_at IS NULL").map((r) => r.k))
  return allRows<Omit<TemaSinNombre, 'huella'> & { root: number; huella: number }>(db,
    `SELECT f.id, f.root_id AS root, f.rel_path AS rel, f.artist, f.title, f.duration, f.kind, a.chromaprint IS NOT NULL AS huella
     FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar') ORDER BY f.rel_path`)
    .filter((r) => sinNombreUtil(r.artist, r.title) && !setReason(r.rel, r.duration, { artist: null, title: null })
      && !separadaPorPailaRuta(r.rel) && !separados.has(`${r.root}|${r.rel}`))
    .map(({ root: _, huella, ...r }) => ({ ...r, huella: !!huella }))
}
