// Las cuatro fuentes de nombres oficiales, cada una con su ritmo y su forma de pedir:
// - MusicBrainz: sin clave, 1 pedido por segundo; artistas con sus alias ("Los Redondos" es alias de Patricio Rey…).
// - Deezer: sin clave, ritmo tranquilo (su límite es 50 pedidos cada 5 s; PAILA hace menos de 3 por segundo).
// - Discogs: con la clave de cada persona (la de su aplicación, Consumer Key + Secret, o su código personal); 60 pedidos por minuto.
// - AcoustID: en online/acoustid.ts (con la clave de aplicación y, desde 2027, la personal; reconoce por la huella acústica).
// Solo se manda el artista, el título y la duración (o la huella acústica): nunca rutas ni nada del usuario.
import { ERR, Polite, type FetchFn, realFetch } from './http'
import { discogsName, plainPunct, type ArtistHit, type CreditPart, type RecHit } from './hits'
import { fold } from '../names'
import { agenteActual } from './agente'

/** Escapa lo que Lucene (el buscador de MusicBrainz) toma como operador. */
const lucene = (s: string) => s.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, ' ').replace(/\s+/g, ' ').trim()
const enc = encodeURIComponent
/** Artista con nombre parecido (perdona una o dos letras: "Weekend" encuentra "Weeknd"). */
const fuzzy = (artist: string) => `artist:(${lucene(artist).split(' ').map((w) => (w.length > 3 ? `${w}~` : w)).join(' ')})`

interface MbArtist { id: string; name: string; score?: number; disambiguation?: string; country?: string; aliases?: { name: string }[] }
interface MbRec { title: string; length?: number; disambiguation?: string; 'artist-credit'?: { name?: string; joinphrase?: string; artist?: { id?: string; name?: string } }[]; releases?: { 'release-group'?: { 'secondary-types'?: string[] } }[] }

export class MusicBrainzNames {
  readonly http: Polite
  constructor(ua: string, fetchFn: FetchFn = realFetch, gapMs?: number) { this.http = new Polite('MusicBrainz', gapMs, fetchFn, ua) }

  /** Artistas que se llaman así (por nombre o por alias). */
  async artists(name: string): Promise<ArtistHit[]> {
    const j = await this.http.json<{ artists?: MbArtist[] }>(`https://musicbrainz.org/ws/2/artist/?query=${enc(lucene(name))}&fmt=json&limit=5`)
    return (j.artists ?? []).map((a) => ({
      source: 'musicbrainz', id: a.id, name: plainPunct(a.name), score: a.score ?? 0,
      aliases: (a.aliases ?? []).map((x) => plainPunct(x.name)), note: [a.disambiguation, a.country].filter(Boolean).join(' · ') || undefined,
      ...(a.country ? { country: a.country } : {}),
    }))
  }

  /** Grabaciones con ese título: de los artistas ya encontrados (`arids`) o, si no hay, de un artista con nombre parecido. */
  async recordings(artist: string, title: string, arids: string[]): Promise<RecHit[]> {
    const ask = (w: string) => this.http.json<{ recordings?: MbRec[] }>(`https://musicbrainz.org/ws/2/recording/?query=${enc(`recording:(${titleWords(title)}) AND ${w}`)}&fmt=json&limit=${PER_TRACK}`)
    let j = await ask(arids.length ? byIds(arids) : fuzzy(artist))
    // nada entre esos artistas ("The Weekend" es también una banda canadiense): se prueba con un nombre parecido
    if (!j.recordings?.length && arids.length) j = await ask(fuzzy(artist))
    return (j.recordings ?? []).map(recHit)
  }

  /**
   * Las grabaciones de varios temas en un solo pedido: MusicBrainz deja hacer un pedido por segundo, pero cada pedido puede
   * preguntar por varios temas a la vez (su buscador acepta "esto O aquello" y devuelve hasta 100 resultados). La regla se
   * respeta igual y la espera baja varias veces: con un tema por pedido, MusicBrainz se llevaba 14 de los 17 minutos de una
   * búsqueda de 124 temas (el autor, 11/12).
   * Acá se pide más justo que de a uno: de cada tema, solo las grabaciones de sus artistas (`arids`, obligatorios) que tienen
   * todas las palabras del título (las de un paréntesis suman puntaje pero no son obligatorias: "(Remix)", "(En vivo)"). Con
   * "alguna palabra", como pide `recordings`, un tema con un título común ("Money", "Será") se llevaba los 100 resultados y a
   * los demás no les llegaba ninguno (prueba del 11/12: 31 de 100 temas completos).
   * De cada tema se guardan hasta `PER_TRACK` grabaciones, primero las que duran lo mismo que el archivo (`durations`): un
   * tema muy grabado ("Englishman in New York": más de cien, todas con el mismo puntaje) traía diez cualesquiera, y la del
   * disco podía no estar entre ellas.
   * `complete`: se vieron todas las del tema; si no, los 100 resultados no alcanzaron y pueden faltar (se pide solo).
   * Lo que no aparece así (un título escrito distinto, un artista que MusicBrainz no conoce) se pregunta de a uno con `recordings`.
   */
  async recordingsMany(asks: MbAsk[]): Promise<{ hits: RecHit[]; complete: boolean }[]> {
    if (!asks.length) return []
    const parts = asks.map((a) => titleParts(a.title))
    const query = asks.map((a, i) => `(recording:(${[...parts[i].must.map((w) => `+${w.q}`), ...parts[i].extra].join(' ')}) AND ${byIds(a.arids)})`).join(' OR ')
    const j = await this.http.json<{ count?: number; recordings?: MbRec[] }>(`https://musicbrainz.org/ws/2/recording/?query=${enc(query)}&fmt=json&limit=${MB_MAX}`)
    const recs = j.recordings ?? []
    const cut = (j.count ?? recs.length) > recs.length
    const got = recs.map((r) => ({ r, title: new Set(terms(r.title).map(plain).filter(Boolean)), ids: new Set((r['artist-credit'] ?? []).map((c) => c.artist?.id).filter(Boolean)) }))
    return asks.map((a, i) => {
      // de este tema: de uno de sus artistas y con todas las palabras del título; van en el orden de MusicBrainz (por puntaje)
      const mine = parts[i].must.length ? got.filter((x) => a.arids.some((id) => x.ids.has(id)) && parts[i].must.every((w) => x.title.has(w.f))) : []
      const near = (x: (typeof got)[number]) => x.r.length != null && (a.durations ?? []).some((d) => Math.abs(x.r.length! / 1000 - d) <= NEAR_S)
      const best = [...mine.filter(near), ...mine.filter((x) => !near(x))]
      return { hits: best.slice(0, PER_TRACK).map((x) => recHit(x.r)), complete: parts[i].must.length > 0 && !cut }
    })
  }
}

/**
 * Un tema para preguntarle a MusicBrainz: el artista principal, el título y los artistas de MusicBrainz que pueden ser ese
 * nombre. `durations`: cuánto duran sus archivos (segundos), para quedarse con las grabaciones de esa duración.
 */
export interface MbAsk { artist: string; title: string; arids: string[]; durations?: number[] }
/** Dos duraciones son "la misma" hasta con esta diferencia (segundos): la que usa PAILA para confirmar un tema (core/official.ts). */
const NEAR_S = 7
/** Cuántas grabaciones se guardan por tema, y el máximo de resultados que MusicBrainz devuelve en un pedido. */
const PER_TRACK = 10, MB_MAX = 100
/** Las palabras del título para el buscador; un título cortado en 30 letras (tags viejos) termina con media palabra: se busca sin ella. */
function titleWords(title: string): string {
  const ws = lucene(title).split(' ')
  return title.length >= 28 && ws.length > 2 ? ws.slice(0, -1).join(' ') : ws.join(' ')
}
/**
 * El título para pedir de a varios: las palabras que tienen que estar (`must`: las de afuera de los paréntesis; si no queda
 * ninguna, todas) y las que solo suman puntaje (`extra`: las de los paréntesis). En minúsculas, así "AND", "OR" y "NOT" de un
 * título no se toman como órdenes. `q`: la palabra como se pide, con sus apóstrofos (el buscador ignora acentos, pero "dont" no
 * encuentra "Don't"); `f`: como se compara acá con lo que vuelve, sin signos.
 */
function titleParts(title: string): { must: { q: string; f: string }[]; extra: string[] } {
  const all = terms(titleWords(title)).filter(plain)
  const out = new Set(terms(title.replace(/[([][^)\]]*[)\]]/g, ' ')).map(plain))
  const must = all.filter((w) => out.has(plain(w)))
  const pair = (w: string) => ({ q: w, f: plain(w) })
  return must.length ? { must: must.map(pair), extra: all.filter((w) => !out.has(plain(w))) } : { must: all.map(pair), extra: [] }
}
const byIds = (arids: string[]) => `(${arids.map((id) => `arid:${id}`).join(' OR ')})`
/** Las palabras de un texto como van al buscador: sin lo que toma como órdenes, en minúsculas y con los apóstrofos comunes. */
const terms = (s: string) => lucene(plainPunct(s)).toLowerCase().split(' ').filter(Boolean)
/** Una palabra sin acentos ni signos, para comparar ("Don’t" y "don't" → "dont"; "’n’" → "n"). */
const plain = (w: string) => fold(w).replace(/[^\p{L}\p{N}]/gu, '')
function recHit(r: MbRec): RecHit {
  return {
    source: 'musicbrainz', title: plainPunct(r.title), length: r.length ? r.length / 1000 : null,
    // el nombre de la ficha del artista (el oficial), no el "acreditado como" de ese disco
    credit: (r['artist-credit'] ?? []).map((c): CreditPart => ({ name: plainPunct(c.artist?.name ?? c.name ?? ''), join: c.joinphrase ?? '' })),
    odd: /\b(live|en vivo|karaoke|instrumental|demo)\b/i.test(r.disambiguation ?? '') || (r.releases ?? []).every((x) => (x['release-group']?.['secondary-types'] ?? []).some((s) => ['Live', 'Compilation', 'Karaoke'].includes(s))),
  }
}

/** Los códigos de error de Deezer que importan: se pasó el cupo de pedidos (50 cada 5 s) y «no hay datos». */
const CUPO = 4, SIN_DATOS = 800
interface DzTrack { id?: number; title: string; duration?: number; artist?: { name: string }; album?: { title?: string; record_type?: string } }
export class Deezer {
  readonly http: Polite
  constructor(fetchFn: FetchFn = realFetch, gapMs?: number, ua = agenteActual()) { this.http = new Polite('Deezer', gapMs, fetchFn, ua) }

  async artists(name: string): Promise<ArtistHit[]> {
    const j = await this.http.json<{ data?: { id: number; name: string; nb_fan?: number }[]; error?: { message?: string } }>(`https://api.deezer.com/search/artist?q=${enc(name)}&limit=5`)
    if (j.error) throw new Error(`Deezer: ${j.error.message ?? 'error'}`)
    return (j.data ?? []).map((a, i) => ({ source: 'deezer', id: String(a.id), name: plainPunct(a.name), score: 100 - i * 5, aliases: [], fans: a.nb_fan ?? 0 }))
  }

  /** Primero la búsqueda exacta (artista y tema); si no hay nada, la libre (perdona errores de tipeo: "The Weekend"). */
  async recordings(artist: string, title: string): Promise<RecHit[]> {
    const q = (s: string) => s.replace(/"/g, ' ')
    let j = await this.http.json<{ data?: DzTrack[] }>(`https://api.deezer.com/search?q=${enc(`artist:"${q(artist)}" track:"${q(title)}"`)}&limit=10`)
    if (!j.data?.length) j = await this.http.json<{ data?: DzTrack[] }>(`https://api.deezer.com/search?q=${enc(`${q(artist)} ${q(title)}`)}&limit=10`)
    // un remix o versión que Deezer no tiene: se busca el tema original (sirve para el nombre del artista, no del título)
    const base = title.replace(/\s*[([][^)\]]*[)\]]/g, '').trim()
    if (!j.data?.length && base && base !== title) j = await this.http.json<{ data?: DzTrack[] }>(`https://api.deezer.com/search?q=${enc(`${q(artist)} ${q(base)}`)}&limit=10`)
    return (j.data ?? []).map((t) => ({
      source: 'deezer', ...(t.id != null ? { id: String(t.id) } : {}), title: plainPunct(t.title), length: t.duration ?? null, credit: [{ name: plainPunct(t.artist?.name ?? ''), join: '' }],
      odd: /\b(karaoke|tribute|tributo|cover)\b/i.test(t.album?.title ?? ''),
    }))
  }

  /**
   * El tema exacto que tiene ese ISRC (el código único de cada grabación), o null si Deezer no lo tiene. Sin clave:
   * `track/isrc:<código>`. Sirve para "Traer una lista" (un tema de un CSV de Spotify pasa a ser un tema de Deezer), para
   * «Disco, año y pista» (core/mb-codigo.ts) y como evidencia de los nombres oficiales (core/official-codigo.ts).
   * Deezer contesta los errores con un 200: «no data» (código 800) es que no lo tiene; cualquier otro (el 4, «Quota limit
   * exceeded») es que no se pudo preguntar, y tira: no se guarda como «no lo conoce».
   */
  async byIsrc(isrc: string): Promise<RecHit | null> {
    const t = await this.http.json<DzTrack & { error?: { message?: string; code?: number } }>(`https://api.deezer.com/2.0/track/isrc:${enc(isrc)}`)
    if (t.error && t.error.code !== SIN_DATOS) throw new Error(t.error.code === CUPO ? ERR.despacio('Deezer') : `Deezer: ${t.error.message ?? 'error'}`)
    if (t.error || !t.title) return null
    return { source: 'deezer', ...(t.id != null ? { id: String(t.id) } : {}), title: plainPunct(t.title), length: t.duration ?? null, credit: [{ name: plainPunct(t.artist?.name ?? ''), join: '' }] }
  }
}

/**
 * La dirección de la página de Discogs de unos datos (sus condiciones piden enlazar a la página que tiene los datos): una
 * edición por su número, o la búsqueda de un tema. null si no es nada de eso (no se abre cualquier dirección).
 */
export function paginaDiscogs(p: { release?: unknown; buscar?: unknown } | null | undefined): string | null {
  if (!p || typeof p !== 'object') return null
  if (typeof p.release === 'string' && /^\d{1,12}$/.test(p.release)) return `https://www.discogs.com/release/${p.release}`
  if (typeof p.buscar === 'string' && p.buscar.trim()) return `https://www.discogs.com/search/?q=${encodeURIComponent(p.buscar.trim().slice(0, 200))}&type=release`
  return null
}

/** Clave de Discogs: la de la aplicación (Consumer Key + Secret) o el código personal de un usuario. */
export type DiscogsKey = { key: string; secret: string } | { token: string }
export const discogsAuth = (k: DiscogsKey) => ('token' in k ? `Discogs token=${k.token}` : `Discogs key=${k.key}, secret=${k.secret}`)

interface DgResult { title: string; year?: string; style?: string[]; genre?: string[] }
export class Discogs {
  readonly http: Polite
  constructor(private auth: DiscogsKey, ua: string, fetchFn: FetchFn = realFetch, gapMs?: number) { this.http = new Polite('Discogs', gapMs, fetchFn, ua) }
  private get h() { return { Authorization: discogsAuth(this.auth) } }

  async artists(name: string): Promise<ArtistHit[]> {
    const j = await this.http.json<{ results?: { id: number; title: string }[] }>(`https://api.discogs.com/database/search?type=artist&q=${enc(name)}&per_page=5`, this.h)
    return (j.results ?? []).map((a, i) => ({ source: 'discogs', id: String(a.id), name: discogsName(a.title), score: 100 - i * 5, aliases: [] }))
  }

  /** Discos de ese artista que tienen un tema con ese título (Discogs no da el título exacto del tema ni su duración). */
  async recordings(artist: string, title: string): Promise<RecHit[]> {
    const j = await this.http.json<{ results?: DgResult[] }>(`https://api.discogs.com/database/search?type=release&artist=${enc(artist)}&track=${enc(title)}&per_page=5`, this.h)
    return (j.results ?? []).map((r) => {
      const who = r.title.includes(' - ') ? r.title.slice(0, r.title.indexOf(' - ')) : r.title
      return { source: 'discogs', title, titleFromQuery: true, length: null, credit: [{ name: discogsName(who), join: '' }], styles: r.style ?? [], genres: r.genre ?? [], release: r.title }
    })
  }

  /** ¿Anda la clave? (una búsqueda chiquita: con clave mala Discogs responde 401). */
  async test(): Promise<void> { await this.http.json(`https://api.discogs.com/database/search?type=artist&q=Nirvana&per_page=1`, this.h) }
}

// AcoustID vive en su archivo (online/acoustid.ts, con la clave personal que pide desde 2027): se sigue ofreciendo desde acá.
export { AcoustId, type AcoustHit } from './acoustid'
