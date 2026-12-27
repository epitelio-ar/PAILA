// Consultas del reproductor: el disco de un tema, en su orden, para "seguir por álbum". Solo lee la base.
import { visible, type Db } from './db'
import { enOrdenDeDisco } from '@paila/shared/orden-discos'
import { discosDe, familiaDeDisco, type TemaEnDisco } from '@paila/shared/discos'

/** Los temas que no pueden sonar porque su archivo desapareció (la lista de Tu música los muestra, tachados): la cola los saltea. */
export function noSuenan(db: Db): number[] {
  return (db.prepare('SELECT id FROM files WHERE missing_at IS NOT NULL').all() as { id: number }[]).map((r) => r.id)
}

/** Los temas del disco de `id`, en orden de CD y pista: el mismo disco que muestra su página (shared/discos.ts). Sin disco, solo ese tema. */
export function albumQueue(db: Db, id: number): number[] {
  const f = db.prepare('SELECT album FROM files WHERE id = ?').get(id) as { album: string | null } | undefined
  if (!f) return []
  if (!f.album?.trim()) return [id]
  // solo los que se llaman así, con cualquiera de sus ediciones: de esos salen los discos, sin leer la biblioteca entera
  const clave = familiaDeDisco(f.album)
  const nombres = (db.prepare("SELECT DISTINCT album FROM files WHERE album IS NOT NULL AND trim(album) <> ''").all() as { album: string }[]).map((r) => r.album).filter((a) => familiaDeDisco(a) === clave)
  const temas = db.prepare(
    `SELECT id, root_id AS rootId, rel_path AS rel, kind, artist, album_artist AS albumArtist, title, album, track FROM files f WHERE album IN (SELECT value FROM json_each(?)) AND ${visible('f')}`,
  ).all(JSON.stringify(nombres)) as unknown as TemaEnDisco[]
  const suyo = discosDe(temas).find((d) => d.temas.some((t) => t.id === id))
  return suyo ? enOrdenDeDisco(suyo.temas, suyo.cds).temas.map((t) => t.id) : [id]
}
