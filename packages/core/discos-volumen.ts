// Los grupos con que Volumen parejo calcula la ganancia por disco (core/replaygain.ts), que queda escrita en los archivos. Son los de
// siempre —por carpeta, desde dos temas— y no los discos de Tu música (shared/discos.ts): cambiarlos cambiaría lo que ya está escrito.
// Se unen cuando se rehaga esa pantalla. También dicen qué disco era cada clave guardada antes (core/discos-claves.ts).
import { visible, type Db } from './db'
import { fold, loose } from './names'
import { isVarious } from './online/hits'
import { albumDisc, albumKey, num, realAlbum, type AlbumGroup } from './albums'
import { carpetaDeSueltos } from '@paila/shared/no-es-disco'
import { discOf, discParent } from '@paila/shared/orden-discos'
import { masComun } from '@paila/shared/claves-disco'
import { joinedNames } from '@paila/shared/discos'
import { setReason } from '@paila/shared/sets'

/** Los grupos de Volumen parejo: los temas de una carpeta con el mismo álbum, desde dos. */
export function gruposDeVolumen(db: Db): AlbumGroup[] {
  const rows = db.prepare(
    `SELECT id, rel_path AS rel, title, artist, album_artist AS albumArtist, album, track, year, duration, ext FROM files
     WHERE ${visible()} AND error IS NULL AND kind = 'musica' ORDER BY rel_path`,
  ).all() as unknown as { id: number; rel: string; title: string | null; artist: string | null; albumArtist: string | null; album: string | null; track: string | null; year: string | null; duration: number | null; ext: string }[]
  const perDir = new Map<string, number>(), perRaw = new Map<string, number>()
  const groups = new Map<string, { r: (typeof rows)[number]; disc: number | null; base: string }[]>()
  for (const r of rows) {
    const i = r.rel.lastIndexOf('/')
    const raw = i < 0 ? '' : r.rel.slice(0, i)
    const dir = discParent(raw)
    perDir.set(dir, (perDir.get(dir) ?? 0) + 1)
    perRaw.set(raw, (perRaw.get(raw) ?? 0) + 1)
    if (setReason(r.rel, r.duration, r) || !realAlbum(r.album)) continue
    const { base, disc } = albumDisc(r.album!)
    const k = `${dir}\u0000${fold(base)}`
    groups.set(k, [...(groups.get(k) ?? []), { r, disc: disc ?? discOf(r.rel), base }])
  }
  // "TruenoTierra2" al lado de "Trueno Tierra" en la misma carpeta: el segundo disco de un álbum doble
  for (const [k, items] of [...groups]) {
    const dir = k.slice(0, k.indexOf('\u0000'))
    const m = loose(items[0].base).match(/^(.*\D)([2-9])$/)
    const target = m && [...groups.keys()].find((o) => o !== k && o.startsWith(`${dir}\u0000`) && loose(groups.get(o)![0].base) === m[1])
    if (!target) continue
    groups.get(target)!.push(...items.map((x) => ({ ...x, disc: x.disc ?? Number(m![2]) })))
    groups.delete(k)
  }
  // "Lobo suelto/Cordero atado" en CD 1 y CD 2: un disco por nombre, cada uno en la carpeta de sus temas
  for (const [k, items] of [...groups]) {
    const parts = joinedNames(items[0].base)
    if (!parts) continue
    const discs = new Set(items.map((x) => x.disc))
    if (discs.size !== parts.length || ![...discs].every((d) => d != null && d >= 1 && d <= parts.length)) continue
    groups.delete(k)
    for (const [i, name] of parts.entries()) {
      const its = items.filter((x) => x.disc === i + 1).map((x) => ({ ...x, disc: null, base: name }))
      const dirs = new Set(its.map((x) => x.r.rel.slice(0, Math.max(0, x.r.rel.lastIndexOf('/')))))
      const own = dirs.size === 1 ? [...dirs][0] : k.slice(0, k.indexOf('\u0000'))
      groups.set(`${own}\u0000${fold(name)}`, its)
    }
  }
  const out: AlbumGroup[] = []
  for (const [k, items] of groups) {
    const dir = k.slice(0, k.indexOf('\u0000'))
    const last = dir.split('/').pop() ?? ''
    if (items.length < 2 || !dir || carpetaDeSueltos(last)) continue
    const rs = items.map((x) => x.r)
    const albumArtist = masComun(rs.map((r) => r.albumArtist))
    const artists = new Set(rs.map((r) => fold(r.artist ?? '')).filter(Boolean))
    const various = (!albumArtist && artists.size > Math.max(2, rs.length / 2)) || (!!albumArtist && isVarious(albumArtist))
    const artist = various ? 'Varios Artistas' : albumArtist ?? masComun(rs.map((r) => r.artist)) ?? ''
    if (!artist) continue
    const album = masComun(items.map((x) => x.base))!
    const tracks = items.map(({ r, disc }) => ({ id: r.id, rel: r.rel, title: r.title, artist: r.artist, track: num(r.track), disc, duration: r.duration, ext: r.ext }))
      .sort((a, b) => (a.disc ?? 1) - (b.disc ?? 1) || (a.track ?? 1e6) - (b.track ?? 1e6) || a.rel.localeCompare(b.rel, 'es', { numeric: true }))
    const ownFolder = rs.length / (perDir.get(dir) ?? perRaw.get(dir) ?? rs.length) >= 0.8
    // la carpeta del artista ("Rock/Callejeros" con varios discos sueltos adentro) también vale; una carpeta-playlist no
    const la = loose(last), lb = loose(artist)
    const artistFolder = !various && la.length >= 3 && lb.length >= 3 && (la.includes(lb) || lb.includes(la))
    out.push({ key: albumKey(artist, album), dir, artist, album, year: masComun(rs.map((r) => r.year?.slice(0, 4) ?? null)), ownFolder, checkable: ownFolder || artistFolder, various, tracks })
  }
  return out.sort((a, b) => a.artist.localeCompare(b.artist, 'es') || a.album.localeCompare(b.album, 'es'))
}
