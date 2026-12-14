// «Toda tu música» como lo que se lleva (el autor, 13/12, D200): la colección Música entera en vez de una playlist, para
// quien carga todo en el pendrive del auto o en el celular. Va ordenada por artista, álbum y número de pista.
import { visible, type Db } from './db'
import { TODA_LA_MUSICA } from '@paila/shared/types'
import { tr } from '@paila/shared/idioma'

/** Los temas de la colección Música que están en el disco (sin la papelera, lo excluido ni lo desaparecido). */
export function todaLaMusica(db: Db): number[] {
  return (db.prepare(`SELECT f.id FROM files f WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica'
    ORDER BY coalesce(f.album_artist, f.artist, '') COLLATE NOCASE, coalesce(f.album, '') COLLATE NOCASE, CAST(coalesce(f.track, '0') AS INTEGER), f.rel_path`).all() as { id: number }[]).map((r) => r.id)
}

/** El nombre y los temas de lo que se lleva: una playlist por su número, o toda la música con `TODA_LA_MUSICA`. */
export function fuenteDe(db: Db, playlists: { tree(): { id: number; name: string }[]; trackIds(id: number): number[] }, id: number): { name: string; ids: number[] } {
  if (id === TODA_LA_MUSICA) return { name: tr({ es: 'Toda tu música', en: 'All your music' }), ids: todaLaMusica(db) }
  return { name: playlists.tree().find((n) => n.id === id)?.name ?? 'Playlist', ids: playlists.trackIds(id) }
}
