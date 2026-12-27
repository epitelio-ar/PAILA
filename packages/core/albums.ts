// Los discos de la Música para "Discos completos", "Tapas para todo", el estado de la colección y la revisión para servidores. Son
// los mismos de Tu música: qué es un disco lo dice shared/discos.ts. Acá se le suma lo que esas pantallas necesitan: su clave, su
// carpeta, y si la carpeta es suya. "Volumen parejo" todavía arma los suyos (core/discos-volumen.ts).
import { visible, type Db } from './db'
import { fold, loose } from './names'
import { isVarious } from './online/hits'
import { artistasDelCredito, discOf, discParent } from '@paila/shared/orden-discos'
import { albumDisc, masComun, realAlbum, recordar } from '@paila/shared/claves-disco'
import { discosDe, type TemaEnDisco } from '@paila/shared/discos'

export { albumDisc, realAlbum } // viven en shared/claves-disco.ts (los usan también la tabla y Discos)

export interface AlbumTrack { id: number; rel: string; title: string | null; artist: string | null; track: number | null; disc: number | null; duration: number | null; ext: string }
export interface AlbumGroup {
  /** Clave estable del disco (artista y álbum "plegados"): sobrevive a mover la carpeta con Organizar. */
  key: string
  /** Su carpeta; si está repartido, la que tiene más temas suyos. */
  dir: string
  artist: string
  album: string
  year: string | null
  /** El disco ocupa (casi) toda su carpeta: ahí sí va un cover.jpg. */
  ownFolder: boolean
  /** Se puede revisar si está completo: tiene su carpeta o está en la carpeta de su artista (no en una carpeta-playlist). */
  checkable: boolean
  /** Varios artistas distintos sin artista del álbum: un compilado. */
  various: boolean
  tracks: AlbumTrack[]
  /** Con `ownFolder`, los temas que están en carpetas que son del disco: donde va el cover.jpg (uno repartido puede tener un tema en Descargas). */
  enSuCarpeta?: number[]
}

// Carpetas de sueltos: aunque varios temas digan el mismo álbum, no es un disco para completar.
// ("Sueltos", "Singles 2020", "Charly García - Sueltos"; no "Nuevos días", que puede ser un disco).
export const LOOSE_DIR = /^(?:.*\s[-–]\s)?(?:temas\s+)?(?:sueltos?|singles?|varios|misc|descargas?|downloads?|youtube|soundcloud|playlists?|enganchados?|sets?|mixes|para revisar|nuevos|recibidos)(?:\s+\(?\d{2,4}\)?)?$/i

export const num = (v: string | null) => { const n = parseInt(v ?? '', 10); return Number.isFinite(n) && n > 0 ? n : null }
export const albumKey = (artist: string, album: string) => `${fold(artist)}|${fold(album)}`

type Fila = TemaEnDisco & { year: string | null; duration: number | null; ext: string; error: string | null }
const es = new Intl.Collator('es'), porNombre = new Intl.Collator('es', { numeric: true })
const carpetaDe = (rel: string) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')))

/** Los discos de la Música (desde tres temas), por artista y nombre. Los temas que no se pudieron leer cuentan, pero no van en `tracks`. */
export function albumGroups(db: Db): AlbumGroup[] {
  const rows = db.prepare(
    `SELECT id, root_id AS rootId, rel_path AS rel, kind, title, artist, album_artist AS albumArtist, album, track, year, duration, ext, error FROM files
     WHERE ${visible()} AND kind = 'musica' ORDER BY rel_path`,
  ).all() as unknown as Fila[]
  const deQueDisco = recordar(discParent), enCarpeta = new Map<string, number>()
  const una = (rootId: number, d: string) => enCarpeta.set(`${rootId}|${d}`, (enCarpeta.get(`${rootId}|${d}`) ?? 0) + 1)
  for (const r of rows) { const d = carpetaDe(r.rel), de = deQueDisco(d); una(r.rootId, d); if (de !== d) una(r.rootId, de) }
  const out: AlbumGroup[] = []
  for (const g of discosDe(rows)) {
    const rs = g.temas.filter((t) => t.error == null)
    if (!g.listado || !rs.length) continue
    // dos discos que salieron juntos están cada uno en su CD: esa es su carpeta
    const crudas = new Set(rs.map((r) => carpetaDe(r.rel))), donde = (r: Fila) => (g.nombre && crudas.size === 1 ? carpetaDe(r.rel) : deQueDisco(carpetaDe(r.rel)))
    const porCarpeta = new Map<string, Fila[]>()
    for (const r of rs) { const d = donde(r), x = porCarpeta.get(d); if (x) x.push(r); else porCarpeta.set(d, [r]) }
    const suya = (d: string) => !!d && !LOOSE_DIR.test(d.split('/').pop()!) && porCarpeta.get(d)!.length / enCarpeta.get(`${rs[0].rootId}|${d}`)! >= 0.8
    const dir = [...porCarpeta].reduce((m, x) => (x[1].length > m[1].length ? x : m))[0], last = dir.split('/').pop()!
    const albumArtist = masComun(rs.map((r) => r.albumArtist))
    const various = !g.artista || (!!albumArtist && isVarious(albumArtist))
    const distintos = new Set(rs.map((r) => fold(r.artist ?? '')).filter(Boolean)).size > Math.max(2, rs.length / 2) // «Vera feat. Ana», «Vera feat. Beto»…
    const artist = various ? 'Varios Artistas' : albumArtist ?? masComun(rs.map((r) => (distintos ? artistasDelCredito(r.artist)[0] : r.artist))) ?? g.artista
    const album = g.nombre ?? masComun(rs.map((r) => albumDisc(r.album!).base))!
    const disc = (r: Fila) => (g.nombre ? null : g.cds?.get(r.id) ?? albumDisc(r.album!).disc ?? discOf(r.rel))
    const tracks = rs.map((r) => ({ id: r.id, rel: r.rel, title: r.title, artist: r.artist, track: num(r.track), disc: disc(r), duration: r.duration, ext: r.ext }))
      .sort((a, b) => (a.disc ?? 1) - (b.disc ?? 1) || (a.track ?? 1e6) - (b.track ?? 1e6) || porNombre.compare(a.rel, b.rel))
    const ownFolder = suya(dir)
    // la carpeta del artista ("Rock/Callejeros" con varios discos sueltos adentro) también vale; una carpeta-playlist no
    const la = loose(last), lb = loose(artist)
    const artistFolder = !various && !LOOSE_DIR.test(last) && la.length >= 3 && lb.length >= 3 && (la.includes(lb) || lb.includes(la))
    out.push({
      key: albumKey(artist, album), dir, artist, album, year: masComun(rs.map((r) => r.year?.slice(0, 4) ?? null)), ownFolder, checkable: ownFolder || artistFolder, various, tracks,
      ...(ownFolder ? { enSuCarpeta: rs.filter((r) => suya(donde(r))).map((r) => r.id) } : {}),
    })
  }
  return out.sort((a, b) => es.compare(a.artist, b.artist) || es.compare(a.album, b.album) || es.compare(a.dir, b.dir))
}
