// Del lado de MusicBrainz, qué disco, año, género y lugar en el disco salen de las grabaciones que coinciden con un tema (por el
// sonido o por el nombre: musicbrainz.ts). Puro. Separado de musicbrainz.ts para que cada archivo se lea entero.
import type { MbResult, MbStatus } from './musicbrainz'
import { normalize } from './duplicates'
import type { DiscoCandidato } from './mb-carpeta'
import type { RecHit } from './online/hits'
import { carpetaDe, pistasDe, type ReleaseConPista } from './mb-pista'
import { mismoArtista } from './mismo-artista'

const GENERIC_TAGS = new Set(['seen live', 'favorites', 'favourite', 'love', 'argentina', 'argentine', 'spanish', 'latin', 'english', 'male vocalists', 'female vocalists', '90s', '80s', '00s', '2000s', '2010s', '70s', 'chill', 'party', 'dance'])
export const LIVEISH = /\b(live|en vivo|vivo|concert|concierto|unplugged|ac[uú]stic[oa]?|session(s)?|bootleg|tribute|tributo|karaoke|remix(es)?|best of|greatest hits|grandes [eé]xitos|hits|recopilaci[oó]n|estadio|club|\d{1,2} de [a-z]+,? \d{4}|\d{2}\/\d{2}\/\d{2,4})\b/i
const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase())

export interface MbRelease extends ReleaseConPista { id: string; title: string; date?: string; status?: string; 'track-count'?: number; 'release-group'?: { id?: string; 'primary-type'?: string; 'secondary-types'?: string[] } }
export interface MbRecording {
  id: string; title: string; score?: number; length?: number; 'first-release-date'?: string
  /** los códigos de grabación que tiene y qué versión es («mono», «live»): los usa el paso por código (mb-codigo.ts) */ isrcs?: string[]; disambiguation?: string
  'artist-credit'?: { name?: string; artist?: { name?: string } }[]; releases?: MbRelease[]; tags?: { name: string; count: number }[]
}

/** El release más "normal": oficial, álbum o sencillo (no recopilación ni bootleg), el más antiguo. */
/**
 * ¿Todas las letras del título son latinas? ("WHEN WE ALL FALL ASLEEP…" sí, "Björk" sí, la edición japonesa "ホエン・ウィー…" no). Se
 * prefiere la edición en letras latinas, y un dato en otro alfabeto no entra tildado (revision-internet.ts, criterioMb; 13/11).
 */
export const enLetrasLatinas = (s: string | null | undefined) => !s || ![...s].some((ch) => /\p{L}/u.test(ch) && !/\p{Script=Latin}/u.test(ch))

export function pickRelease(rs: MbRelease[]): MbRelease | null {
  if (!rs.length) return null
  const score = (r: MbRelease) => {
    let s = 0
    if (r.status === 'Official') s += 10
    if (r.status === 'Bootleg') s -= 10
    const t = r['release-group']?.['primary-type']
    if (t === 'Album') s += 6; else if (t === 'EP' || t === 'Single') s += 4
    if ((r['release-group']?.['secondary-types'] ?? []).some((x) => ['Compilation', 'Live', 'Remix', 'DJ-mix', 'Soundtrack'].includes(x))) s -= 6
    if (LIVEISH.test(r.title)) s -= 7
    if (enLetrasLatinas(r.title)) s += 8 // antes que la misma edición en otro alfabeto ("bury a friend", Billie Eilish)
    return s
  }
  return [...rs].sort((a, b) => score(b) - score(a) || (a.date ?? '9999').localeCompare(b.date ?? '9999'))[0]
}

/** El crédito de una grabación, con los artistas pegados ("ShakiraMaluma"): así se guarda en `mb_lookup` desde siempre. */
const credito = (r: MbRecording) => (r['artist-credit'] ?? []).map((c) => c.name ?? c.artist?.name).join('')
/** El mismo crédito con los artistas separados, para comparar: mismo-artista.ts mira palabras enteras. */
export const quienes = (r: MbRecording) => (r['artist-credit'] ?? []).map((c) => c.name ?? c.artist?.name).filter(Boolean).join(' & ')

/** De las grabaciones que coinciden (por el nombre o por el sonido): el disco más "normal" entre todas, el año más viejo y el género. */
export function resultadoDe(good: MbRecording[]): MbResult {
  good.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  // el disco se elige entre los de TODAS las grabaciones que coinciden, no solo la mejor puntuada: de un tema de La Renga la
  // mejor puntuada era la del vivo "Bailando en una pata" (1995) y el de estudio, Esquivando charcos (1991), estaba en otra
  // (el autor, 05/12). Con puntajes parejos MusicBrainz no ordena por nada útil; las muy por debajo no cuentan.
  const top = good[0].score ?? 0
  const parejas = good.filter((r) => (r.score ?? 0) >= top - 5)
  const rel = pickRelease(parejas.flatMap((r) => r.releases ?? []))
  const best = (rel && parejas.find((r) => r.releases?.includes(rel))) || good[0]
  const year = (rel?.date ?? best['first-release-date'] ?? '').slice(0, 4)
  // el más viejo entre todas las grabaciones que coinciden: cada remasterización es otra grabación con su fecha ("Personal Jesus"
  // salía 2023 con la de la mejor puntuada; medición del 13/11). Solo las del artista de la elegida: por el sonido llegan canciones
  // de otro con el mismo título, y "Sign of the Times" de Harry Styles salía con 1983 (medición del 21/12)
  const deQuien = credito(best)
  const primero = good.filter((r) => r === best || mismoArtista(quienes(best), quienes(r))).map((r) => (r['first-release-date'] ?? '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)).sort()[0] ?? ''
  const discos = discosDe(parejas)
  const tags = (best.tags ?? []).filter((t) => !GENERIC_TAGS.has(t.name.toLowerCase())).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) // empatadas: por nombre, como las da la consulta de a una (la búsqueda las da en cualquier orden)
  return {
    mbid: best.id, score: best.score ?? 0, confidence: (best.score ?? 0) >= 95 && good.length >= 1 ? 'alta' : 'media',
    artist: deQuien, title: best.title,
    album: rel?.title ?? null, year: /^\d{4}$/.test(year) ? year : null, releaseId: rel?.id ?? null, track: null,
    genre: tags[0] && tags[0].count >= 1 ? titleCase(tags[0].name) : null,
    anioOriginal: /^\d{4}$/.test(primero) ? primero : null, todas: true, discos,
    pistas: pistasDe(parejas.flatMap((r) => (r.releases ?? []).map((x) => ({ ...x, titulo: r.title }))), [rel?.id, ...discos.map((d) => d.id)]),
    suspicious: !rel || LIVEISH.test(rel.title) || (rel['release-group']?.['secondary-types'] ?? []).some((x) => ['Live', 'Compilation', 'Remix', 'DJ-mix', 'Bootleg'].includes(x)),
  }
}

const esRaro = (r: MbRelease) => r.status === 'Bootleg' || LIVEISH.test(r.title) || (r['release-group']?.['secondary-types'] ?? []).some((x) => ['Live', 'Compilation', 'Remix', 'DJ-mix', 'Bootleg'].includes(x))
/** Los discos de las grabaciones que coinciden, uno por disco (el grupo de ediciones de MusicBrainz), hasta 30. */
function discosDe(recs: MbRecording[]): DiscoCandidato[] {
  const vistos = new Map<string, DiscoCandidato>()
  for (const r of recs.flatMap((x) => x.releases ?? [])) {
    const grupo = r['release-group']?.id ?? null
    const d: DiscoCandidato = { id: r.id, titulo: r.title, anio: /^\d{4}/.test(r.date ?? '') ? r.date!.slice(0, 4) : null, grupo, normal: r.status === 'Official' && !esRaro(r) }
    const k = grupo ?? `${r.title}|${r.id}`
    const antes = vistos.get(k)
    // del mismo disco queda la edición oficial más vieja
    if (!antes || (d.normal && !antes.normal) || (d.normal === antes.normal && (d.anio ?? '9999') < (antes.anio ?? '9999'))) vistos.set(k, d)
    if (vistos.size >= 30) break
  }
  return [...vistos.values()]
}

/** Carpetas de 3 temas o más, con respuestas guardadas que no dicen todas el mismo disco. */
export function carpetasDesparejas(xs: { c: { rel: string }; k: { status: MbStatus; result: MbResult | null } | null }[]): Set<string> {
  const discos = new Map<string, { n: number; albums: Set<string> }>()
  for (const { c, k } of xs) {
    const d = discos.get(carpetaDe(c.rel)) ?? { n: 0, albums: new Set() }
    d.n++
    if (k?.status === 'ok' && k.result?.album) d.albums.add(normalize(k.result.album))
    discos.set(carpetaDe(c.rel), d)
  }
  return new Set([...discos].filter(([, d]) => d.n >= 3 && d.albums.size > 1).map(([k]) => k))
}

/**
 * Lo que trajo de MusicBrainz la búsqueda de Nombres oficiales para este tema (online_cache, `recKey`): si le preguntó y no vino
 * ninguna grabación con ese título y esa duración (±6 s), la búsqueda por el nombre de «Disco, año y pista» tampoco encontraría
 * nada (pide lo mismo, más justo) y no se repite (el autor, 14/12). `hits` null: no se preguntó, hay que preguntar.
 */
export function yaSinGrabacion(hits: RecHit[] | null, title: string, durationSec: number | null): boolean {
  if (!hits) return false
  const t = normalize(title)
  return !hits.some((h) => normalize(h.title) === t && (durationSec == null || h.length == null || Math.abs(h.length - durationSec) <= 6))
}

/** De lo que trajo la búsqueda por el nombre, las grabaciones de este tema: el mismo título y artista, duración ±6 s, puntaje 80 o más. */
export function coincidenPorNombre(recs: MbRecording[], artist: string, title: string, durationSec: number | null): MbRecording[] {
  const wantA = normalize(artist), wantT = normalize(title)
  return recs.filter((r) => {
    const a = (r['artist-credit'] ?? []).map((c) => c.name ?? c.artist?.name ?? '').join(' ')
    const sameT = normalize(r.title) === wantT
    const sameA = normalize(a) === wantA || normalize((r['artist-credit'] ?? [])[0]?.artist?.name ?? '') === wantA || wantA.includes(normalize((r['artist-credit'] ?? [])[0]?.artist?.name ?? '~~'))
    const lenOk = durationSec == null || r.length == null || Math.abs(r.length / 1000 - durationSec) <= 6
    return sameT && sameA && lenOk && (r.score ?? 0) >= 80
  })
}
