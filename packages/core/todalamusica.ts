// «Toda tu música» como lo que se lleva (el autor, 13/12, D200): la colección Música entera en vez de una playlist, para
// quien carga todo en el pendrive del auto o en el celular. Va en el orden de los discos (artista, año, disco y número de pista), como la tabla.
import { visible, type Db } from './db'
import { ordenDeDiscos } from '@paila/shared/orden-discos'
import type { CarrySource, Track } from '@paila/shared/types'
import { TODA_LA_MUSICA } from '@paila/shared/types'
import { tr } from '@paila/shared/idioma'

/** Los temas de la colección Música que están en el disco (sin la papelera, lo excluido ni lo desaparecido). */
export function todaLaMusica(db: Db): number[] {
  // el mismo orden de discos que la tabla (shared/orden-discos.ts): artista, año, disco, CD 1 y CD 2, número de pista
  const filas = db.prepare(`SELECT f.id, f.rel_path AS rel, f.artist, f.album_artist AS albumArtist, f.title, f.album, f.track, f.year
    FROM files f WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica'`).all() as unknown as Track[]
  return ordenDeDiscos(filas).map((r) => r.id)
}

/** El nombre y los temas de lo que se lleva: una playlist por su número, o toda la música con `TODA_LA_MUSICA`. */
export function fuenteDe(db: Db, playlists: { tree(): { id: number; name: string }[]; trackIds(id: number): number[] }, id: number): { name: string; ids: number[] } {
  if (id === TODA_LA_MUSICA) return { name: tr({ es: 'Toda tu música', en: 'All your music' }), ids: todaLaMusica(db) }
  return { name: playlists.tree().find((n) => n.id === id)?.name ?? 'Playlist', ids: playlists.trackIds(id) }
}

/** Lo mismo para lo que se copia: una playlist (o toda la música), o los temas elegidos, con el nombre de su carpeta (que se escribe afuera: no se traduce). */
export const loQueSeCopia = (db: Db, playlists: Parameters<typeof fuenteDe>[1], s: CarrySource): { name: string; ids: number[] } =>
  ('playlistId' in s ? fuenteDe(db, playlists, s.playlistId) : { name: s.name || 'Selección', ids: s.ids }) // idioma-ok
