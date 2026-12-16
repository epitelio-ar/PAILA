// Consultas del reproductor: el álbum de un tema, en el orden del disco, para "seguir por álbum". Solo lee la base.
import { visible, type Db } from './db'
import { albumDisc, claveDisco, compararEnDisco, discParent } from '@paila/shared/orden-discos'
import { sinEdicion } from '@paila/shared/claves-disco'

/**
 * Los temas del mismo álbum que `id`, en orden: los de su misma carpeta (o sus CD 1 y CD 2) con el mismo nombre de álbum,
 * por disco y número de tema (shared/orden-discos.ts: también «2-05», «A1» o el número del nombre del archivo). Si el tema no tiene álbum, devuelve solo ese tema. Solo temas visibles.
 */
/** Los temas que no pueden sonar porque su archivo desapareció (la lista de Tu música los muestra, tachados): la cola los saltea. */
export function noSuenan(db: Db): number[] {
  return (db.prepare('SELECT id FROM files WHERE missing_at IS NOT NULL').all() as { id: number }[]).map((r) => r.id)
}

export function albumQueue(db: Db, id: number): number[] {
  const f = db.prepare('SELECT root_id, rel_path, album FROM files WHERE id = ?').get(id) as { root_id: number; rel_path: string; album: string | null } | undefined
  if (!f) return []
  const album = f.album?.trim()
  if (!album) return [id]
  // el disco: la misma carpeta (con sus CD 1 y CD 2) y el mismo álbum sin el «(CD 2)» ni la edición («(2022 Mix)»); en orden de disco y pista
  const dirOf = (p: string) => discParent(p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
  const dir = dirOf(f.rel_path), clave = claveDisco(album)
  const rows = db.prepare(
    `SELECT id, rel_path AS rel, track, album FROM files f WHERE root_id = ? AND lower(trim(album)) LIKE lower(?) || '%' AND ${visible('f')}`,
  ).all(f.root_id, sinEdicion(albumDisc(album).base)) as { id: number; rel: string; track: string | null; album: string }[]
  const delDisco = rows.filter((r) => dirOf(r.rel) === dir && claveDisco(r.album) === clave)
  return delDisco.sort(compararEnDisco).map((r) => r.id)
}
