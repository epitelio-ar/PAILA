// Las mayúsculas como se publicó el tema (el autor, 08/12: "TRATANDO DE OLVIDAR de cjs es Tratando de Olvidar según lo
// publicado"). MusicBrainz reescribe las mayúsculas con sus reglas ("Tratando de olvidar"), por eso lo oficial no las tocaba
// (`keepCase`). Deezer las guarda como las subió el sello: el título va como en Deezer cuando encontró justo ese tema; el
// artista, solo si Deezer y MusicBrainz lo escriben igual (los sellos a veces se equivocan: "Ca7riel", "elaggume").
// Lo usa la regla "oficial" (core/tidy-official.ts); se lee lo ya buscado y guardado, sin salir a internet.
import type { Db } from './db'
import { loose } from './names'
import { OnlineCache } from './online/http'
import type { RecHit } from './online/hits'
import { mainArtist, recKey, type NameRow } from './official-findings'

export interface Publicado { title?: string; artist?: string }

/** Solo cambian mayúsculas (con las mismas letras y tildes). */
export const soloMayusculas = (a: string, b: string) => a !== b && a.toLowerCase() === b.toLowerCase()

/** Las grabaciones de una fuente que son justo este tema: mismo título, mismo artista, misma duración si se sabe; ni vivo ni karaoke. */
function mismas(hits: RecHit[], r: NameRow, lead: string): RecHit[] {
  return hits.filter((h) => !h.odd && !h.titleFromQuery && loose(h.title) === loose(r.title!) && h.credit.some((c) => loose(c.name) === loose(lead))
    && (r.duration == null || h.length == null || Math.abs(h.length - r.duration) <= 7))
}

/** Un solo valor si todas dicen lo mismo; si se contradicen, ninguno. */
const unico = (xs: string[]) => (xs.length && xs.every((x) => x === xs[0]) ? xs[0] : undefined)

/** Por tema, el título y el artista principal como se publicaron, cuando se sabe. */
export function mayusculasPublicadas(db: Db, rows: NameRow[]): Map<number, Publicado> {
  const cache = new OnlineCache(db)
  cache.known('deezer'); cache.known('musicbrainz')
  const out = new Map<number, Publicado>()
  const de = (s: 'deezer' | 'musicbrainz', r: NameRow) => { const c = cache.get<RecHit[]>(s, recKey(r.artist!, r.title!)); return c?.status === 'ok' && c.data ? c.data : [] }
  for (const r of rows) {
    if (!r.artist?.trim() || !r.title?.trim()) continue
    const lead = mainArtist(r.artist)
    const dz = mismas(de('deezer', r), r, lead)
    if (!dz.length) continue
    const p: Publicado = {}
    const title = unico(dz.map((h) => h.title))
    if (title) p.title = title
    const nombre = (hs: RecHit[]) => hs.map((h) => h.credit.find((c) => loose(c.name) === loose(lead))!.name)
    const mb = mismas(de('musicbrainz', r), r, lead)
    const artist = mb.length ? unico([...nombre(dz), ...nombre(mb)]) : undefined
    if (artist) p.artist = artist
    if (p.title || p.artist) out.set(r.id, p)
  }
  return out
}
