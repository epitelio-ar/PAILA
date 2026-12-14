// D137 (el autor, 14/12): el año original de MusicBrainz para un tema que ya tiene un año más nuevo (una remasterización, una
// recopilación). Se ofrece como corrección sin tildar, con la nota «Año original: 1982 (el tuyo dice 2008)» (core/changes-nota.ts),
// y nunca pisa nada sin que la persona la tilde (core/revision-internet.ts). Lo usa core/musicbrainz.ts, proposals.
import { visible, type Db } from './db'
import { loose } from './names'
import { artistParts, isSeparator } from './artists'
import { comoSeLlama } from './mb-pista'
import type { Candidato, MbFill, MbProposal, MbResult, MbStatus } from './musicbrainz'

/** Lo que hace que un tema se busque en MusicBrainz: le falta el disco, el año, el género o el número de pista. */
export const LE_FALTA = "(album IS NULL OR album = '' OR year IS NULL OR year = '' OR genre IS NULL OR genre = '' OR track IS NULL OR CAST(track AS INTEGER) <= 0)"

/**
 * D137 (el autor, 14/12: «decidí vos»): un tema que ya tiene año y MusicBrainz dice que salió antes (las remasterizaciones y las
 * recopilaciones traen el año de la reedición: "Thriller" 1996). Se ofrece el año original como corrección, nunca tildada (revision-
 * internet.ts, criterioMb). Solo si la grabación es este tema: el mismo nombre (no "parecido": un remix sale después que el original)
 * y el mismo artista (el sonido a veces trae un cover o una canción con el mismo nombre: "Bad Blood" de Bastille por la de Taylor
 * Swift). Si MusicBrainz dice que salió después, nada: casi siempre había encontrado un vivo o una recopilación posterior y el año
 * del tema era el bueno. Corrida del 14/12: docs/pruebas/2026-12-14-anio-original.md.
 */
export function correccionDeAnio(tema: { artist: string; year: string | null }, r: Pick<MbResult, 'artist' | 'anioOriginal'>, nombre: 'igual' | 'parecido' | 'otro'): MbFill | null {
  const suyo = /^(\d{4})/.exec(tema.year ?? '')?.[1], original = r.anioOriginal
  if (!suyo || !original || !/^\d{4}$/.test(original) || original >= suyo) return null
  if (nombre !== 'igual' || !mismoArtista(tema.artist, r.artist)) return null
  return { field: 'year', value: original, original: true, corrige: tema.year!.trim() }
}

/** ¿Es el mismo artista? El principal del tema adentro de lo que dice MusicBrainz ("Fergie feat. will.i.am" / "Fergiewill.i.am"), o al revés. */
export function mismoArtista(tema: string | null | undefined, mb: string | null | undefined): boolean {
  const principal = (a: string) => loose(artistParts(a).find((p) => !isSeparator(p))?.trim() ?? a)
  const a = principal(tema ?? ''), b = loose(mb ?? '')
  return !!a && !!b && (b.includes(a) || a.includes(principal(mb ?? '')))
}

/**
 * Los temas que no les falta nada no se buscan, pero si tienen una respuesta guardada (se buscaron cuando les faltaba algo), su año
 * también se puede corregir. Solo el año: lo demás ya lo tienen. `cached`: lo que MusicBrainz contestó (musicbrainz.ts, cached).
 */
export function correccionesDeCompletos(db: Db, cached: (id: number, tema: Candidato) => { status: MbStatus; result: MbResult | null } | null, yaPropuesto: Set<string>): MbProposal[] {
  const out: MbProposal[] = []
  const completos = db.prepare(
    `SELECT id, rel_path AS rel, artist, title, duration, album, year, genre, track FROM files
     WHERE ${visible()} AND error IS NULL AND kind = 'musica' AND artist IS NOT NULL AND artist != '' AND title IS NOT NULL AND title != ''
       AND NOT ${LE_FALTA} AND EXISTS (SELECT 1 FROM mb_lookup m WHERE m.file_id = files.id AND m.status = 'ok')`,
  ).all() as unknown as Candidato[]
  for (const c of completos) {
    const k = cached(c.id, c)
    if (!k || k.status !== 'ok' || !k.result || yaPropuesto.has(`${c.id}:year`)) continue
    const f = correccionDeAnio(c, k.result, comoSeLlama(c.title, k.result.title))
    if (f) out.push({ ...k.result, fileId: c.id, rel: c.rel, current: { artist: c.artist, title: c.title, album: c.album, year: c.year, genre: c.genre, track: c.track }, fills: [f] })
  }
  return out
}
