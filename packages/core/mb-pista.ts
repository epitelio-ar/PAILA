// El número de pista desde MusicBrainz (D130b, 13/12): en qué lugar del disco está la grabación que coincide con el tema. Sale de
// lo mismo que ya se pide (la búsqueda trae, por cada disco, el lugar de esa grabación): no suma pedidos. Solo para temas sin
// número, y solo del disco que se propone (o del que ya dice su tag de álbum). Lo que puede estar mal va sin tildar.
import { visible, type Db } from './db'
import { normalize, titlesDisagree } from './dupnames'
import type { DiscoCandidato } from './mb-carpeta'
import { mismoArtista } from './mismo-artista'
import { porOtrasLetras } from './otras-letras'

/** Dónde está la grabación en un disco: número, en qué disco de la caja y si todas las ediciones de ese disco dicen lo mismo. */
export interface Pista {
  n: number; d: number; /** las demás ediciones del mismo disco la tienen en el mismo lugar */ igual: boolean
  /** el nombre de la grabación que está en ese lugar (el sonido puede traer otra canción del mismo disco) */ titulo?: string
}

interface MbTrack { number?: string; position?: number }
interface MbMedium { position?: number; 'track-offset'?: number; track?: MbTrack[]; tracks?: MbTrack[] }
export interface ReleaseConPista { id: string; 'release-group'?: { id?: string }; media?: MbMedium[]; /** de qué grabación vino */ titulo?: string }

/** El lugar en un disco: la búsqueda trae `track` y `track-offset`; la consulta por número, `tracks` con `position`. */
function lugar(r: ReleaseConPista): { n: number; d: number } | null {
  for (const m of r.media ?? []) {
    const t = (m.track ?? m.tracks ?? [])[0]
    if (!t) continue
    const n = t.position ?? (m['track-offset'] != null ? m['track-offset'] + 1 : Number.parseInt(t.number ?? '', 10))
    if (Number.isInteger(n) && n > 0 && n < 1000) return { n, d: m.position ?? 1 }
  }
  return null
}

/** De todos los discos de las grabaciones que coinciden: el lugar en los discos pedidos (`ids`), con el acuerdo entre ediciones. */
export function pistasDe(releases: ReleaseConPista[], ids: (string | null | undefined)[]): Record<string, Pista> {
  const porGrupo = new Map<string, Set<string>>()
  const de = new Map<string, { n: number; d: number; g: string; titulo?: string; dos?: true }>()
  for (const r of releases) {
    const l = lugar(r), ya = de.get(r.id)
    if (!l) continue
    if (ya) { if (ya.n !== l.n || ya.d !== l.d) ya.dos = true; continue } // dos grabaciones en dos lugares del mismo disco: no se sabe
    const g = r['release-group']?.id ?? r.id
    de.set(r.id, { ...l, g, ...(r.titulo ? { titulo: r.titulo } : {}) })
    porGrupo.set(g, (porGrupo.get(g) ?? new Set()).add(`${l.d}:${l.n}`))
  }
  const out: Record<string, Pista> = {}
  for (const id of ids) {
    const x = id ? de.get(id) : undefined
    if (id && x) out[id] = { n: x.n, d: x.d, igual: !x.dos && (porGrupo.get(x.g)?.size ?? 1) === 1, ...(x.titulo ? { titulo: x.titulo } : {}) }
  }
  return out
}

/** Lo que hace falta de la respuesta de MusicBrainz (ya con el disco elegido por carpeta). */
export interface ParaPista { title?: string; album: string | null; releaseId: string | null; discos?: DiscoCandidato[]; pistas?: Record<string, Pista> }
export interface PistaPropuesta { n: number; /** el disco salió del tag de álbum que ya tiene el tema (no de uno propuesto) */ desdeTag: boolean; dudoso: boolean; releaseId: string }

const numeroDelNombre = (rel: string) => { const m = /^(\d{1,3})(?=[\s._\-)\]])/.exec(rel.slice(rel.lastIndexOf('/') + 1)); return m ? Number(m[1]) : null }
export const sinNumero = (track: string | null | undefined) => !track || !(Number.parseInt(track, 10) > 0)

/**
 * El número para un tema sin número. Del disco propuesto si no tiene álbum; si ya tiene, de un disco de la respuesta que se llame
 * igual que su tag (si ninguno, nada: puede ser de otro disco). Va sin tildar si el disco es de más de uno (caja), si otra edición
 * lo tiene en otro lugar, si el nombre del archivo dice otro número o si sale de un tag que es un vivo o una recopilación. Si la
 * grabación de ese lugar se llama distinto que el tema, nada; si se llama parecido, sin tildar.
 */
export function pistaPara(t: { rel: string; title?: string; album: string | null; track: string | null }, r: ParaPista): PistaPropuesta | null {
  if (!sinNumero(t.track)) return null
  let id: string | null = null, normal = true
  const desdeTag = !!t.album?.trim()
  if (!desdeTag) id = r.album ? r.releaseId : null
  else {
    const a = normalize(t.album!)
    const d = r.discos?.find((x) => normalize(x.titulo) === a)
    if (r.album && normalize(r.album) === a) id = r.releaseId
    else if (d) { id = d.id; normal = d.normal }
  }
  const p = id ? r.pistas?.[id] : undefined
  if (!id || !p) return null
  // la grabación de ese lugar tiene que ser este tema (comoSeLlama): otro nombre, nada; uno parecido, sin tildar
  const nombre = comoSeLlama(t.title, p.titulo ?? r.title)
  if (nombre === 'otro') return null
  const parecido = nombre === 'parecido'
  const delNombre = numeroDelNombre(t.rel)
  const dudoso = parecido || p.d > 1 || !p.igual || (delNombre != null && delNombre !== p.n) || (desdeTag && !normal)
  return { n: p.n, desdeTag, dudoso, releaseId: id }
}

/**
 * ¿La grabación que encontró internet es este tema? El sonido a veces trae otra canción del mismo disco o compilado ("Billie Jean"
 * → "Vietnam", "Never Gonna Give You Up" → "Tell It to My Heart"; medición del 13/12): con otro nombre, su disco, su año, su género
 * y su número no son del tema. Parecido ("Mi niña bonita" / "Niña bonita", "Set Fire to the Rain" / "… (Thomas Gold dub)"): puede
 * ser otra versión, va sin tildar. Sin alguno de los dos nombres no se puede decir nada: igual.
 */
export function comoSeLlama(tema: string | null | undefined, grabacion: string | null | undefined): 'igual' | 'parecido' | 'otro' {
  if (!tema?.trim() || !grabacion?.trim()) return 'igual'
  // en otro alfabeto el texto de siempre queda vacío: ahí decide lo que está escrito (otras-letras.ts)
  const a = normalize(tema), b = normalize(grabacion), otras = porOtrasLetras(tema, grabacion, a, b)
  if (otras === 'igual' || otras === 'otro') return otras
  if (titlesDisagree([{ rel: '', artist: null, title: tema }, { rel: '', artist: null, title: grabacion }])) return 'otro'
  return a === b && !otras ? 'igual' : 'parecido'
}

/**
 * Lo mismo, mirando también de quién es: una grabación que se llama como el tema pero es de otro artista es otra canción ("So
 * Good" de Anfisa Letyago no es la de Fade, de 1995; medición del 21/12). Sin respuesta no hay nada que decir: igual.
 */
export function esEsteTema(tema: { artist: string | null; title: string | null }, r: { artist?: string | null; title?: string | null } | null | undefined): 'igual' | 'parecido' | 'otro' {
  if (!r) return 'igual'
  return mismoArtista(tema.artist, r.artist) ? comoSeLlama(tema.title, r.title) : 'otro'
}

/** La carpeta de un tema ("La Renga/Esquivando charcos/07 - x.mp3" → "La Renga/Esquivando charcos"). */
export const carpetaDe = (rel: string) => (rel.includes('/') ? rel.replace(/\/[^/]*$/, '') : '')

/** Los números de pista que ya tienen los temas, por carpeta y disco (para no proponer uno repetido): los `ocupados` de marcarChoques. */
export function numerosPorCarpeta(db: Db): Map<string, Set<number>> {
  const m = new Map<string, Set<number>>()
  const filas = db.prepare(`SELECT rel_path AS rel, album, track FROM files WHERE ${visible()} AND album IS NOT NULL AND album != '' AND CAST(track AS INTEGER) > 0`).all() as { rel: string; album: string; track: string }[]
  for (const f of filas) {
    const k = `${carpetaDe(f.rel)}|${normalize(f.album)}`
    m.set(k, (m.get(k) ?? new Set()).add(Number.parseInt(f.track, 10)))
  }
  return m
}

/**
 * Dos temas de la misma carpeta y el mismo disco con el mismo número, o un número que ya tiene otro tema del disco en la carpeta:
 * algo está mal (dos versiones de un tema, otra edición) y esos van sin tildar. `ocupados`: carpeta|disco → números que ya hay.
 */
export function marcarChoques(xs: { rel: string; album: string; p: PistaPropuesta }[], ocupados: Map<string, Set<number>>) {
  const clave = (x: { rel: string; album: string }) => `${carpetaDe(x.rel)}|${normalize(x.album)}`
  const cuenta = new Map<string, number>()
  for (const x of xs) cuenta.set(`${clave(x)}|${x.p.n}`, (cuenta.get(`${clave(x)}|${x.p.n}`) ?? 0) + 1)
  for (const x of xs) if ((cuenta.get(`${clave(x)}|${x.p.n}`) ?? 0) > 1 || ocupados.get(clave(x))?.has(x.p.n)) x.p.dudoso = true
}
