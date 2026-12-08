// Completar tags desde MusicBrainz (y tapas desde Cover Art Archive). Solo se envían artista y título (y la duración) del tema.
// Respeta el límite de MusicBrainz (1 pedido por segundo) y solo completa lo que está vacío: nunca pisa un tag.
import { visible, type Db } from './db'
import { normalize } from './duplicates'
import { ERR, fetchSinBrotli } from './online/http'
import { discoPorCarpeta, type DiscoCandidato } from './mb-carpeta'

export type Confidence = 'alta' | 'media'
export interface MbResult {
  mbid: string; score: number; confidence: Confidence
  artist: string; title: string
  album: string | null; year: string | null; releaseId: string | null; track: string | null
  genre: string | null
  /** El release parece un vivo, una recopilación o similar: no se tilda solo. */
  suspicious: boolean
  /** El año en que salió el tema por primera vez ("first-release-date"): el de una recopilación no sirve (docs/pruebas/mp5-internet-dudoso.md). */
  anioOriginal?: string | null
  /** El disco se eligió entre todas las grabaciones que coinciden (desde el 05/12; las de antes miraban solo la mejor puntuada). */
  todas?: true
  /** Salió de las grabaciones que AcoustID reconoce por el sonido del archivo (no por el nombre). */
  sonido?: true
  /** Los discos donde aparece (para elegir el mismo disco para toda la carpeta, mb-carpeta.ts; desde el 05/12). */
  discos?: DiscoCandidato[]
  /** El disco se eligió por la carpeta: cuántos de sus temas están en él (y cuántos tiene la carpeta). */
  carpeta?: { temas: number; de: number }
}
export interface MbProposal extends MbResult { fileId: number; rel: string; /** lo que el tema ya tiene hoy */ current: { artist: string; title: string; album: string | null; year: string | null; genre: string | null }; fills: { field: 'album' | 'year' | 'genre' | 'track'; value: string; /** el año original del tema (de un disco sospechoso) */ original?: true }[] }
export type MbStatus = 'ok' | 'sin_resultado' | 'error'

type FetchFn = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>

const GENERIC_TAGS = new Set(['seen live', 'favorites', 'favourite', 'love', 'argentina', 'argentine', 'spanish', 'latin', 'english', 'male vocalists', 'female vocalists', '90s', '80s', '00s', '2000s', '2010s', '70s', 'chill', 'party', 'dance'])
const LIVEISH = /\b(live|en vivo|vivo|concert|concierto|unplugged|ac[uú]stic[oa]?|session(s)?|bootleg|tribute|tributo|karaoke|remix(es)?|best of|greatest hits|grandes [eé]xitos|hits|recopilaci[oó]n|estadio|club|\d{1,2} de [a-z]+,? \d{4}|\d{2}\/\d{2}\/\d{2,4})\b/i
const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase())

/** Con qué nombre se preguntó (para saber si después cambió). */
const consulta = (t: { artist: string; title: string }) => `${normalize(t.artist)}|${normalize(t.title)}`

export class MusicBrainz {
  private last = 0
  /** Las grabaciones de MusicBrainz que AcoustID reconoce por la huella de ese tema (la app lo conecta si hay clave; si no, nada). */
  sonidoDe: ((fileId: number) => Promise<string[]>) | null = null
  constructor(private db: Db, private ua: string, private fetchFn: FetchFn = (u, i) => fetchSinBrotli(u, i) as unknown as ReturnType<FetchFn>, private gapMs = 1100) {}

  private async get(url: string): Promise<{ ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }> {
    const wait = this.last + this.gapMs - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    this.last = Date.now()
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchFn(url, { headers: { 'User-Agent': this.ua, Accept: 'application/json' } })
      if (res.status !== 503 || attempt >= 3) return res
      await new Promise((r) => setTimeout(r, this.gapMs === 0 ? 0 : 5000 * (attempt + 1))) // MusicBrainz pide ir más despacio
      this.last = Date.now()
    }
  }

  /** Busca un tema por artista y título. null = no encontró nada convincente. */
  async lookup(artist: string, title: string, durationSec: number | null): Promise<MbResult | null> {
    const esc = (s: string) => s.replace(/["\\]/g, ' ')
    const q = `recording:"${esc(title)}" AND artist:"${esc(artist)}"`
    const res = await this.get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=25`)
    if (!res.ok) throw new Error(res.status === 503 ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
    const data = (await res.json()) as { recordings?: MbRecording[] }
    const wantA = normalize(artist), wantT = normalize(title)
    const good = (data.recordings ?? []).filter((r) => {
      const a = (r['artist-credit'] ?? []).map((c) => c.name ?? c.artist?.name ?? '').join(' ')
      const sameT = normalize(r.title) === wantT
      const sameA = normalize(a) === wantA || normalize((r['artist-credit'] ?? [])[0]?.artist?.name ?? '') === wantA || wantA.includes(normalize((r['artist-credit'] ?? [])[0]?.artist?.name ?? '~~'))
      const lenOk = durationSec == null || r.length == null || Math.abs(r.length / 1000 - durationSec) <= 6
      return sameT && sameA && lenOk && (r.score ?? 0) >= 80
    })
    return good.length ? resultadoDe(good) : null
  }

  /**
   * Por el sonido (el autor, 05/12: «la versión tiene que partir del sonido, no del nombre»): las grabaciones de MusicBrainz que
   * AcoustID reconoce por la huella acústica del archivo. El disco y el año salen de esas, no de las que se llaman igual. null si
   * ninguna se pudo leer.
   */
  async porSonido(ids: string[]): Promise<MbResult | null> {
    const recs: MbRecording[] = []
    for (const id of ids.slice(0, 3)) {
      const res = await this.get(`https://musicbrainz.org/ws/2/recording/${encodeURIComponent(id)}?inc=releases+release-groups+artist-credits+tags&fmt=json`)
      if (res.status === 404) continue
      if (!res.ok) throw new Error(res.status === 503 ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
      recs.push({ ...(await res.json() as MbRecording), score: 100 })
    }
    return recs.length ? { ...resultadoDe(recs), sonido: true } : null
  }

  /** Tapa frontal de un release (500 px). null si no hay. */
  async cover(releaseId: string): Promise<Uint8Array | null> {
    const res = await this.get(`https://coverartarchive.org/release/${releaseId}/front-500`)
    if (res.status === 404) return null
    if (!res.ok) throw new Error(ERR.respondio('Cover Art Archive', res.status))
    const buf = new Uint8Array(await res.arrayBuffer())
    return buf.length > 1000 ? buf : null
  }

  // ---------- por lotes, con caché ----------

  /** Temas con artista y título pero sin álbum, año o género. */
  candidates(): { id: number; rel: string; artist: string; title: string; duration: number | null; album: string | null; year: string | null; genre: string | null }[] {
    return this.db.prepare(
      `SELECT id, rel_path AS rel, artist, title, duration, album, year, genre FROM files
       WHERE ${visible()} AND error IS NULL AND kind = 'musica' AND artist IS NOT NULL AND artist != '' AND title IS NOT NULL AND title != ''
         AND (album IS NULL OR album = '' OR year IS NULL OR year = '' OR genre IS NULL OR genre = '')`,
    ).all() as unknown as { id: number; rel: string; artist: string; title: string; duration: number | null; album: string | null; year: string | null; genre: string | null }[]
  }

  /**
   * Lo que ya se le preguntó por ese tema. Con `tema` (su artista y título de hoy): si se preguntó con otro nombre (lo cambiaste
   * después, en Arreglar nombres), es como si no se hubiera preguntado, y se vuelve a buscar (la vuelta 1 de
   * docs/diseno/repensar-usabilidad.md: lo que se buscó con un nombre mal escrito quedaba "sin resultado" para siempre). Lo
   * guardado antes de que se anotara el nombre (sin `q`) sigue valiendo.
   */
  cached(fileId: number, tema?: { artist: string; title: string }): { status: MbStatus; result: MbResult | null } | null {
    const r = this.db.prepare('SELECT status, result FROM mb_lookup WHERE file_id = ?').get(fileId) as { status: MbStatus; result: string | null } | undefined
    if (!r) return null
    const data = r.result ? JSON.parse(r.result) as Partial<MbResult> & { q?: string } : null
    if (tema && data?.q && data.q !== consulta(tema)) return null
    return { status: r.status, result: r.status === 'ok' ? data as MbResult : null }
  }

  async run(onProgress: (p: { done: number; total: number; current: string; found: number }) => void, isCancelled: () => boolean, opts: { retryFailed?: boolean } = {}): Promise<{ looked: number; found: number; errors: number }> {
    // un tema sin año cuya respuesta guardada es de un disco sospechoso y no trae el año original (se guardaba desde el 13/11): se
    // vuelve a preguntar una vez, para tener el año en que salió el tema y no el de la recopilación
    const sinOriginal = (c: { year: string | null }, k: { result: MbResult | null }) => !c.year && !!k.result?.suspicious && k.result.anioOriginal === undefined
    // una respuesta de un disco sospechoso guardada antes del 05/12 (el disco salía solo de la grabación mejor puntuada: el vivo
    // de La Renga en vez de Esquivando charcos) se vuelve a preguntar una vez
    const sospechosaVieja = (k: { result: MbResult | null }) => !!k.result?.suspicious && !k.result.todas
    // y una guardada sin la lista de discos (antes del 05/12), en una carpeta de 3 temas o más donde no todos dicen el mismo
    // disco: se vuelve a preguntar una vez para poder elegir el disco de toda la carpeta (mb-carpeta.ts)
    const desparejas = carpetasDesparejas(this.candidates().map((c) => ({ c, k: this.cached(c.id, c) })))
    const sinDiscos = (c: { rel: string }, k: { status: MbStatus; result: MbResult | null }) => k.status === 'ok' && !k.result?.discos && desparejas.has(carpetaDe(c.rel))
    const todo = this.candidates().filter((c) => { const k = this.cached(c.id, c); return !k || (opts.retryFailed && k.status === 'error') || sinOriginal(c, k) || sospechosaVieja(k) || sinDiscos(c, k) })
    let done = 0, found = 0, errors = 0, consecutiveErrors = 0
    const put = this.db.prepare('INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, ?, ?, ?) ON CONFLICT (file_id) DO UPDATE SET status = excluded.status, result = excluded.result, looked_at = excluded.looked_at')
    for (const c of todo) {
      if (isCancelled()) break
      onProgress({ done, total: todo.length, current: `${c.artist} - ${c.title}`, found })
      try {
        // primero por el sonido (la grabación que de verdad es tu archivo); si no lo reconoce, por el nombre
        const ids = this.sonidoDe ? await this.sonidoDe(c.id).catch(() => []) : []
        const r = (ids.length ? await this.porSonido(ids) : null) ?? await this.lookup(c.artist, c.title, c.duration)
        // con el nombre con que se preguntó (`q`): si después cambia, se vuelve a preguntar (cached)
        put.run(c.id, r ? 'ok' : 'sin_resultado', JSON.stringify({ ...r, q: consulta(c) }), new Date().toISOString())
        if (r) found++
        consecutiveErrors = 0
      } catch (e) {
        errors++; consecutiveErrors++
        put.run(c.id, 'error', JSON.stringify({ error: (e as Error).message, q: consulta(c) }), new Date().toISOString())
        if (consecutiveErrors >= 5) throw new Error(ERR.seCorto((e as Error).message)) // probablemente sin internet o bloqueados
      }
      done++
    }
    onProgress({ done, total: todo.length, current: '', found })
    return { looked: done, found, errors }
  }

  /** Propuestas a partir de la caché: solo completa lo vacío. */
  proposals(): MbProposal[] {
    const out: MbProposal[] = []
    // lo que ya está propuesto (en Cambios pendientes) no se vuelve a ofrecer: después de proponer seguía el mismo "Proponer 2
    // cambios" (el autor, 01/11)
    const yaPropuesto = new Set((this.db.prepare("SELECT file_id AS id, field FROM pending_changes WHERE field IN ('album', 'year', 'genre')").all() as { id: number; field: string }[]).map((r) => `${r.id}:${r.field}`))
    const cands = this.candidates().map((c) => ({ c, k: this.cached(c.id, c) }))
    // el disco entero por carpeta: el que comparten más temas de la carpeta, el mismo nombre y año para todos (mb-carpeta.ts)
    const elegidos = discoPorCarpeta(cands.filter(({ k }) => k?.status === 'ok' && k.result?.discos?.length).map(({ c, k }) => ({ fileId: c.id, carpeta: carpetaDe(c.rel), discos: k!.result!.discos!, albumHoy: c.album })))
    for (const { c, k } of cands) {
      if (!k || k.status !== 'ok' || !k.result) continue
      const e = elegidos.get(c.id)
      const r: MbResult = e ? { ...k.result, album: e.album, year: e.year, releaseId: e.releaseId, suspicious: !e.normal && k.result.suspicious, confidence: e.normal ? 'alta' : k.result.confidence, carpeta: { temas: e.temas, de: e.deCarpeta } } : k.result
      const fills: MbProposal['fills'] = []
      if (!c.album && r.album && !yaPropuesto.has(`${c.id}:album`)) fills.push({ field: 'album', value: r.album })
      // de un disco sospechoso, el año del disco es el de la recopilación: se ofrece el original, si lo hay
      if (!c.year && !yaPropuesto.has(`${c.id}:year`)) {
        if (r.suspicious && r.anioOriginal) fills.push({ field: 'year', value: r.anioOriginal, original: true })
        else if (r.year) fills.push({ field: 'year', value: r.year })
      }
      if (!c.genre && r.genre && !yaPropuesto.has(`${c.id}:genre`)) fills.push({ field: 'genre', value: r.genre })
      if (fills.length) out.push({ ...r, fileId: c.id, rel: c.rel, current: { artist: c.artist, title: c.title, album: c.album, year: c.year, genre: c.genre }, fills })
    }
    return out.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'alta' ? -1 : 1) || a.rel.localeCompare(b.rel))
  }
}

interface MbRelease { id: string; title: string; date?: string; status?: string; 'track-count'?: number; 'release-group'?: { id?: string; 'primary-type'?: string; 'secondary-types'?: string[] } }
interface MbRecording {
  id: string; title: string; score?: number; length?: number; 'first-release-date'?: string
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

/** De las grabaciones que coinciden (por el nombre o por el sonido): el disco más "normal" entre todas, el año más viejo y el género. */
function resultadoDe(good: MbRecording[]): MbResult {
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
  // salía 2023 con la de la mejor puntuada; medición del 13/11)
  const primero = good.map((r) => (r['first-release-date'] ?? '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)).sort()[0] ?? ''
  const tags = (best.tags ?? []).filter((t) => !GENERIC_TAGS.has(t.name.toLowerCase())).sort((a, b) => b.count - a.count)
  return {
    mbid: best.id, score: best.score ?? 0, confidence: (best.score ?? 0) >= 95 && good.length >= 1 ? 'alta' : 'media',
    artist: (best['artist-credit'] ?? []).map((c) => c.name ?? c.artist?.name).join(''), title: best.title,
    album: rel?.title ?? null, year: /^\d{4}$/.test(year) ? year : null, releaseId: rel?.id ?? null, track: null,
    genre: tags[0] && tags[0].count >= 1 ? titleCase(tags[0].name) : null,
    anioOriginal: /^\d{4}$/.test(primero) ? primero : null, todas: true, discos: discosDe(parejas),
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

/** La carpeta de un tema ("La Renga/Esquivando charcos/07 - x.mp3" → "La Renga/Esquivando charcos"). */
const carpetaDe = (rel: string) => (rel.includes('/') ? rel.replace(/\/[^/]*$/, '') : '')

/** Carpetas de 3 temas o más, con respuestas guardadas que no dicen todas el mismo disco. */
function carpetasDesparejas(xs: { c: { rel: string }; k: { status: MbStatus; result: MbResult | null } | null }[]): Set<string> {
  const discos = new Map<string, { n: number; albums: Set<string> }>()
  for (const { c, k } of xs) {
    const d = discos.get(carpetaDe(c.rel)) ?? { n: 0, albums: new Set() }
    d.n++
    if (k?.status === 'ok' && k.result?.album) d.albums.add(normalize(k.result.album))
    discos.set(carpetaDe(c.rel), d)
  }
  return new Set([...discos].filter(([, d]) => d.n >= 3 && d.albums.size > 1).map(([k]) => k))
}
