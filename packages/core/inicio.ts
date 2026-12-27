// Consultas del Inicio: los últimos discos que sumaste a la Música (para "Llegaron hace poco"). Solo lee la base.
import { visible, type Db } from './db'
import { enOrdenDeDisco } from '@paila/shared/orden-discos'
import { albumDisc, masComun } from '@paila/shared/claves-disco'
import { discosDe, type TemaEnDisco } from '@paila/shared/discos'
import { joinVistos, llegadaSql } from './vistos'
import type { RecentAlbum } from '@paila/shared/types'

/** El año del disco: el primero que se lea bien (en la base es texto, a veces con "2008.0" o una fecha). */
const yearOf = (g: { year: string | number | null }[]) => { for (const r of g) { const y = parseInt(String(r.year ?? ''), 10); if (y >= 1900 && y <= 2099) return y } return null }

/**
 * Los discos de Tu música (shared/discos.ts) que llegaron último (por el tema que llegó más tarde: core/vistos.ts, no la fecha del
 * archivo, que cambia cuando PAILA escribe los tags). Un disco del que no se sabe cuándo llegó no aparece. El de varios va sin artista.
 */
export function recentAlbums(db: Db, limit = 12): RecentAlbum[] {
  const rows = db.prepare(
    `SELECT f.id, f.root_id AS rootId, f.rel_path AS rel, f.kind, f.title, f.album, f.artist, f.album_artist AS albumArtist, f.year, f.track, f.duration, ${llegadaSql()} AS llego, a.grade
     FROM files f LEFT JOIN analysis a ON a.file_id = f.id ${joinVistos()}
     WHERE f.kind = 'musica' AND f.album IS NOT NULL AND trim(f.album) <> '' AND ${visible('f')}`,
  ).all() as unknown as (TemaEnDisco & { year: string | number | null; llego: number | null; grade: string | null })[]
  return discosDe(rows).filter((d) => d.listado && d.temas.some((t) => t.llego != null))
    .map((d) => ({ d, album: d.nombre ?? masComun(d.temas.map((t) => albumDisc(t.album!).base))!, newest: d.temas.reduce((m, t) => Math.max(m, Number(t.llego ?? 0)), 0) }))
    .sort((a, b) => b.newest - a.newest || a.album.localeCompare(b.album, 'es')).slice(0, limit)
    .map(({ d, album }) => {
      const { temas } = enOrdenDeDisco(d.temas, d.cds)
      return { album, artist: d.artista ? masComun(temas.map((t) => t.albumArtist || t.artist)) : null, year: yearOf(temas), tracks: temas.length, trackId: temas[0].id, grade: masComun(temas.map((t) => t.grade)) }
    })
}
