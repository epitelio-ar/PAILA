// D137 (el autor, 14/12): el año original de MusicBrainz para un tema que ya tiene un año más nuevo (una remasterización, una
// recopilación). Se ofrece como corrección sin tildar, con la nota «Año original: 1982 (el tuyo dice 2008)» (core/changes-nota.ts),
// y nunca pisa nada sin que la persona la tilde (core/revision-internet.ts). Lo usa core/musicbrainz.ts, proposals.
import { visible, type Db } from './db'
import { loose } from './names'
import { mismoArtista } from './mismo-artista'
import { carpetaDe, comoSeLlama } from './mb-pista'
import { isPlaceholder } from '@paila/shared/relleno'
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

/**
 * E135 (20/12): el año para un tema que no tiene. La edición elegida puede ser una reedición (Wrecking Ball 2023, Beat It 2022):
 * si este mismo tema (mismo nombre y artista) salió antes, va ese año como original, y unificarAnioOriginal lo iguala en el disco.
 */
export function anioParaVacio(tema: { artist: string }, r: Pick<MbResult, 'artist' | 'year' | 'anioOriginal'>, nombre: 'igual' | 'parecido' | 'otro'): MbFill {
  const antes = !!r.anioOriginal && !!r.year && r.anioOriginal < r.year && nombre === 'igual' && mismoArtista(tema.artist, r.artist)
  return antes ? { field: 'year', value: r.anioOriginal!, original: true } : { field: 'year', value: r.year! }
}

// ¿es el mismo artista? La vara vive en mismo-artista.ts (la comparten el sonido, lo que se propone y el año original)
export { mismoArtista }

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

const anio = (s: string) => Number(s.trim().slice(0, 4))
/** El año que más se repite (los cuatro números), o null. */
function moda(xs: (string | null | undefined)[]): string | null {
  const n = new Map<string, number>()
  for (const x of xs) if (x?.trim() && /^\d{4}/.test(x.trim())) n.set(x.trim().slice(0, 4), (n.get(x.trim().slice(0, 4)) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null
}

/**
 * E133 (20/12): el año original tiene que ser uno solo por disco. Revolver (2009) proponía 1985, 1997, 1999 y 1966 en el mismo
 * disco: cada tema encontraba otras grabaciones (reediciones) y tomaba la más vieja de las que vinieron. Se agrupa por carpeta y
 * disco; si los años originales no coinciden y el disco es de un solo artista, vale el más viejo para todos; si es de varios (una
 * recopilación), no se propone ninguno, porque no hay cómo saber cuál es. Los simples que salieron uno o dos años antes que el
 * disco no cuentan como su año original (Dua Lipa 2017). Un tema sin artista o sin título de verdad («Unknown») no tiene año
 * original confiable. Cambia las propuestas en el lugar y devuelve las que quedan con algo.
 */
export function unificarAnioOriginal(props: MbProposal[]): MbProposal[] {
  const esOriginal = (f: MbFill) => f.field === 'year' && (f.original || f.corrige)
  for (const p of props) if (isPlaceholder(p.current.artist ?? '') || isPlaceholder(p.current.title ?? '')) p.fills = p.fills.filter((f) => !esOriginal(f))
  const grupos = new Map<string, MbProposal[]>()
  for (const p of props) {
    if (!p.current.album?.trim() || !p.fills.some(esOriginal)) continue
    const k = `${carpetaDe(p.rel)}|${loose(p.current.album)}`
    grupos.set(k, [...(grupos.get(k) ?? []), p])
  }
  for (const ps of grupos.values()) {
    const anios = [...new Set(ps.flatMap((p) => p.fills.filter(esOriginal).map((f) => f.value)))].sort()
    if (anios.length < 2) continue
    const unArtista = ps.every((p) => mismoArtista(p.current.artist, ps[0].current.artist))
    // los simples salen uno o dos años antes que su disco (Dua Lipa, 2017: «Be the One» 2015, «Blow Your Mind» 2016): ese no es
    // el año del disco. Vale como original solo lo que es más de dos años anterior al año del disco (una reedición, como Revolver 2009)
    const base = moda(ps.map((p) => p.current.year)) ?? moda(ps.map((p) => p.year))
    const viejos = base ? anios.filter((a) => anio(base) - anio(a) > 2) : anios
    for (const p of ps) {
      if (!unArtista || !viejos.length) {
        p.fills = p.fills.filter((f) => !esOriginal(f))
        // sin año, el del disco (el que tienen los otros temas, o el de la edición encontrada)
        if (unArtista && base && !p.current.year?.trim() && !p.fills.some((f) => f.field === 'year')) p.fills.push({ field: 'year', value: base })
        continue
      }
      for (const f of p.fills) if (esOriginal(f)) f.value = viejos[0]
      p.fills = p.fills.filter((f) => !(f.corrige && f.value >= f.corrige))
    }
  }
  return props.filter((p) => p.fills.length > 0)
}
