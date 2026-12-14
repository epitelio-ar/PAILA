// "Buscar nombres oficiales": pregunta a cada fuente de internet por los artistas y temas de la Música y guarda las
// respuestas en `online_cache` (core/official-findings.ts decide después, sin internet). Las fuentes trabajan a la vez,
// cada una con su ritmo; lo ya preguntado no se vuelve a pedir, así que se puede cancelar y retomar.
// Qué se busca: los nombres como quedan después de "Arreglar nombres y tags" (sin basura, feat. parejo, diccionario).
// AcoustID se pregunta por todos los temas con huella acústica: los sin nombre se reconocen, y los que tienen nombre quedan
// "identificados con seguridad" (de ahí aprende core/junkwords.ts las palabras que sobran). Lo que AcoustID reconoce con el
// mismo artista, título y duración ya trae la grabación de MusicBrainz: ese tema no se le vuelve a preguntar. La parte de
// MusicBrainz (qué no hace falta preguntarle y cómo se le pregunta el resto, de a varios) está en core/official-mb.ts.
import type { Db } from './db'
import { visible } from './db'
import { setReason } from './sets'
import { rulesOf, type TidyRule } from '@paila/shared/tidy-profiles'
import { tidy } from './tidy'
import { OnlineCache, type FetchFn, type Polite, type Source } from './online/http'
import { Fila, type Carril, type Pedido } from './online/motor'
import { vigia } from './online/ritmo'
import { AcoustId, Deezer, Discogs, MusicBrainzNames, type AcoustHit, type DiscogsKey } from './online/sources'
import type { ClaveAcoustid } from './online/acoustid'
import { artistKey, auddKey, mainArtist, officialFindings, printKey, recKey, type NameRow } from './official-findings'
import { decideByPrint } from './official'
import { mbDone, mbFree, mbSettle, mbTemas } from './official-mb'
import { AudD } from './online/audd'
import { textos } from '@paila/shared/idioma'

// lo que se ve mientras se busca (el tema de ahora) y por qué se cortó una fuente
const T = textos({
  porSonido: { es: (a: string, t: string) => `${a} - ${t} (por el sonido)`, en: (a: string, t: string) => `${a} - ${t} (by its sound)` },
  sinNombre: { es: (id: number) => `tema sin nombre (${id})`, en: (id: number) => `track with no name (${id})` },
  escuchando: { es: (id: number) => `escuchando un tema sin nombre (${id})`, en: (id: number) => `listening to a track with no name (${id})` },
})

/** Las claves que hay (las del usuario o las que vienen con PAILA). */
export interface OnlineKeys { discogs?: DiscogsKey | null; /** la de aplicación, sola o con la personal (online/acoustid.ts) */ acoustid?: ClaveAcoustid | null; /** solo si el usuario prendió AudD */ audd?: string | null }
export interface SearchOpts {
  ua: string; keys: () => OnlineKeys; useDeezer?: () => boolean; fetchFn?: FetchFn; gapMs?: Partial<Record<Source, number>>
  /** Los 15 s de audio de un tema, para AudD (core/online/audd.ts, audioClip). */
  clip?: (id: number, duration: number | null) => Promise<Uint8Array | null>
  /** Qué fuentes se preguntan, dicho de afuera (el hilo del Inicio, que no tiene las claves): gana sobre `keys` y `useDeezer`. */
  activas?: FuentesActivas
}
/** Las fuentes que se preguntan hoy, según las claves que hay y lo que prendiste (MusicBrainz, siempre): de eso depende qué falta buscar. */
export interface FuentesActivas { deezer: boolean; discogs: boolean; acoustid: boolean; audd: boolean }
export const fuentesActivas = (k: OnlineKeys, deezer: boolean): FuentesActivas => ({ deezer, discogs: !!k.discogs, acoustid: !!k.acoustid, audd: !!k.audd })
/** Sin saber qué claves hay (tests, y el Inicio hasta que las recibe): las fuentes que no piden clave. */
export const SIN_CLAVES: FuentesActivas = { deezer: true, discogs: false, acoustid: false, audd: false }
/** `found`: temas distintos con algo encontrado en alguna fuente (no búsquedas: un tema se busca en varias). */
export interface SearchProgress { done: number; total: number; current: string; found: number; bySource: Partial<Record<Source, { done: number; total: number; stopped?: string; /** Se cortó porque el servicio no aceptó la clave. */ clave?: boolean; /** De lo que falta, cuánto se calcula que no va a hacer falta preguntar (core/official-mb.ts). */ sobran?: number }>> }

/** Los temas de la Música con artista y título como los deja el asistente con estas reglas (sin "oficial", que es lo que se busca). */
export function cleanedRows(db: Db, rules: Iterable<TidyRule> = rulesOf('oficial')): NameRow[] {
  const base = [...rules].filter((r) => r !== 'oficial')
  const rows = db.prepare(
    // la huella acústica (2–3 KB) solo de los temas sin artista o sin título: son los únicos que se reconocen por el sonido
    `SELECT f.id, f.rel_path AS rel, f.duration, f.artist, f.title,
       CASE WHEN coalesce(trim(f.artist), '') = '' OR coalesce(trim(f.title), '') = '' THEN a.chromaprint END AS chromaprint, a.chromaprint IS NOT NULL AS hasPrint
     FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica' ORDER BY f.rel_path`,
  ).all() as unknown as (NameRow & { rel: string })[]
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (const c of tidy(db, ['mojibake', 'filename', 'junk', 'style'], undefined, base).changes) {
    const r = byId.get(c.id)
    if (r && (c.field === 'artist' || c.field === 'title')) r[c.field] = c.to
  }
  return rows.filter((r) => !setReason(r.rel, r.duration, r)).map(({ id, rel, artist, title, duration, chromaprint, hasPrint }) => ({ id, artist, title, duration, chromaprint, hasPrint: !!hasPrint, file: rel.split('/').pop() }))
}

/**
 * Segundos por búsqueda de cada fuente, medidos el 11/12/2026 (docs/pruebas/2026-12-11-nombres-oficiales.md): 124 temas de 46
 * artistas en 3,4 min. MusicBrainz: un artista por pedido (un pedido por segundo, y rechaza entre uno de cada tres y la mitad);
 * los temas van de a varios y más de la mitad no hace falta preguntarlos, así que por tema pendiente sale 1 segundo o menos.
 */
const SEG = { mbArtist: 2, mbRec: 1, deezer: 0.8, discogs: 1.2, acoustid: 0.45 }
type Lane = Carril
type Work = { tracks: NameRow[]; artists: string[]; prints: NameRow[]; unnamed: NameRow[]; byKey: Map<string, NameRow[]> }

export class OfficialSearch {
  readonly cache: OnlineCache
  constructor(private db: Db, private opts: SearchOpts) { this.cache = new OnlineCache(db) }

  /**
   * Qué falta preguntar a cada fuente (para la pantalla, sin internet). `seconds`: cuánto va a tardar, aproximado: las fuentes
   * trabajan a la vez, así que es lo de la más lenta (`SEG`).
   */
  todo(rows: NameRow[]): Record<Source, number> & { tracks: number; artists: number; unnamed: number; seconds: number } {
    const f = this.activas()
    const w = this.work(rows)
    const left = (s: Source, keys: string[]) => keys.filter((k) => !this.cache.get(s, k)).length
    const recs = w.tracks.map((t) => recKey(t.artist!, t.title!))
    const mbArtists = left('musicbrainz', w.artists.map(artistKey)), mbRecs = recs.filter((k) => this.mbLeft(k, w)).length
    const n = {
      musicbrainz: mbArtists + mbRecs,
      deezer: f.deezer ? left('deezer', recs) : 0,
      discogs: f.discogs ? left('discogs', recs) : 0,
      acoustid: f.acoustid ? left('acoustid', [...w.prints.map((p) => printKey(p.chromaprint!)), ...this.namedPrints(w.prints).map((p) => p.key)]) : 0,
      audd: f.audd ? left('audd', w.unnamed.filter((r) => this.unknown(r)).map(auddKey)) : 0,
    }
    const seconds = Math.max(mbArtists * SEG.mbArtist + mbRecs * SEG.mbRec, n.deezer * SEG.deezer, n.discogs * SEG.discogs, n.acoustid * SEG.acoustid)
    return { tracks: w.tracks.length, artists: w.artists.length, unnamed: w.prints.length, ...n, seconds }
  }
  private activas(): FuentesActivas { return this.opts.activas ?? fuentesActivas(this.opts.keys(), this.opts.useDeezer?.() !== false) }

  /**
   * Los temas a los que todavía les falta alguna búsqueda: la cuenta de `todo`, por tema, para el Inicio. Las dos salen de lo mismo
   * (qué fuentes están activas y qué hay guardado): si acá no queda ninguno, `todo` da cero en todas las fuentes, y al revés. Antes
   * el Inicio daba un tema por buscado con que lo hubiera contestado una sola fuente, y decía «todo buscado» con 152 búsquedas por hacer.
   */
  porBuscar(rows: NameRow[]): Set<number> {
    const f = this.activas(), w = this.work(rows), ids = new Set<number>()
    const rec: Source[] = [...(f.deezer ? ['deezer' as const] : []), ...(f.discogs ? ['discogs' as const] : [])]
    for (const s of [...rec, 'musicbrainz', 'acoustid', 'audd'] as const) this.cache.known(s)
    const falta = (s: Source, k: string) => !this.cache.get(s, k)
    const visto = new Map<string, boolean>()
    for (const r of rows) {
      if (!r.artist?.trim() || !r.title?.trim()) continue
      const k = recKey(r.artist, r.title), a = artistKey(mainArtist(r.artist))
      let p = visto.get(`${k}\n${a}`)
      if (p === undefined) visto.set(`${k}\n${a}`, p = rec.some((s) => falta(s, k)) || this.mbLeft(k, w) || falta('musicbrainz', a))
      if (p) ids.add(r.id)
    }
    if (f.acoustid) {
      for (const p of w.prints) if (falta('acoustid', printKey(p.chromaprint!))) ids.add(p.id)
      for (const p of this.namedPrints(w.prints)) if (falta('acoustid', p.key)) ids.add(p.id)
    }
    if (f.audd) for (const r of w.unnamed) if (this.unknown(r) && falta('audd', auddKey(r))) ids.add(r.id)
    return ids
  }

  private work(rows: NameRow[]): Work {
    this.rowsMemo = rows
    this.printMemo = null
    const named = rows.filter((r) => r.artist?.trim() && r.title?.trim())
    // todos los archivos de cada tema: la clave no distingue mayúsculas ni acentos, así que un tema puede estar escrito de dos maneras
    const byKey = new Map<string, NameRow[]>()
    for (const r of named) { const k = recKey(r.artist!, r.title!), g = byKey.get(k); if (g) g.push(r); else byKey.set(k, [r]) }
    const tracks = [...byKey.values()].map((g) => g[0])
    const artists = [...new Map(named.map((r) => [artistKey(mainArtist(r.artist!)), mainArtist(r.artist!)])).values()]
    const pk = new Set<string>()
    const prints = rows.filter((r) => (!r.artist?.trim() || !r.title?.trim()) && r.chromaprint && r.duration && !pk.has(r.chromaprint) && pk.add(r.chromaprint))
    const unnamed = rows.filter((r) => (!r.artist?.trim() || !r.title?.trim()) && r.duration)
    return { tracks, artists, prints, unnamed, byKey }
  }

  /**
   * La clave de la huella acústica de cada tema con nombre que la tiene (id → clave). La huella se lee de a una y se guarda
   * solo su clave, así con 100.000 temas no quedan todas en memoria; se arma una vez por recorrida.
   */
  private printKeys(): Map<number, string> {
    if (this.printMemo) return this.printMemo
    const out = new Map<number, string>()
    const q = this.db.prepare('SELECT chromaprint FROM analysis WHERE file_id = ?')
    for (const r of this.rowsMemo ?? []) {
      if (!r.hasPrint || !r.duration || !r.artist?.trim() || !r.title?.trim()) continue
      const cp = (q.get(r.id) as { chromaprint: string | null } | undefined)?.chromaprint
      if (cp) out.set(r.id, printKey(cp))
    }
    return this.printMemo = out
  }
  private printMemo: Map<number, string> | null = null

  /** Los temas con nombre que tienen huella acústica (sin repetir huellas). `skip`: las de los temas sin nombre, que ya se preguntan. */
  private namedPrints(skip: NameRow[]): { key: string; id: number; label: string; duration: number; rec: string }[] {
    const seen = new Set(skip.map((r) => printKey(r.chromaprint!)))
    const keys = this.printKeys()
    const out: { key: string; id: number; label: string; duration: number; rec: string }[] = []
    for (const r of this.rowsMemo ?? []) {
      const key = keys.get(r.id)
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push({ key, id: r.id, label: T.porSonido(r.artist!, r.title!), duration: r.duration!, rec: recKey(r.artist!, r.title!) })
    }
    return out
  }
  private rowsMemo: NameRow[] | null = null

  /**
   * ¿Falta preguntarle este tema a MusicBrainz? No, si ya se preguntó, o si se resuelve sin preguntar (`free`). Lo usan igual
   * la cuenta de la pantalla, el Inicio y la búsqueda: las tres dicen lo mismo.
   */
  private mbLeft(key: string, w: Work): boolean {
    const group = w.byKey.get(key) ?? []
    return !mbDone(this.cache, key, group) && !this.free(key, group)
  }

  private free(key: string, group: NameRow[]) { return mbFree(this.cache, key, group, () => this.printKeys(), this.activas().deezer) }

  /** ¿Nada identificó este tema sin nombre? (AcoustID no lo reconoció o no se pudo preguntar). Solo esos van a AudD. */
  private unknown(r: NameRow): boolean {
    if (!r.chromaprint) return true
    const c = this.cache.get<AcoustHit[]>('acoustid', printKey(r.chromaprint))
    return !(c?.status === 'ok' && c.data && decideByPrint(r, c.data).length)
  }

  /**
   * Pregunta lo que falta. Cada fuente trabaja aparte, en su fila del motor común (online/motor.ts): hasta 2 pedidos en camino
   * (el ritmo de salida lo cuida `Polite`), y para sola si la clave no anda o si falla 5 veces seguidas (sin internet).
   * MusicBrainz va distinto (`musicbrainz`, abajo): es el único que tiene que ir a un pedido por segundo, así que solo se le
   * pregunta lo que las demás no resolvieron, y de a varios temas por pedido.
   */
  async run(rows: NameRow[], onProgress: (p: SearchProgress) => void, isCancelled: () => boolean): Promise<SearchProgress> {
    const { ua, fetchFn, gapMs = {} } = this.opts
    const keys = this.opts.keys()
    const w = this.work(rows)
    const p: SearchProgress = { done: 0, total: 0, current: '', found: 0, bySource: {} }
    const report = () => onProgress({ ...p, bySource: { ...p.bySource } })
    // un tema encontrado en tres fuentes cuenta uno (`item` de cada búsqueda: el tema; los artistas no cuentan como encontrados)
    const foundItems = new Set<string>()
    const found = (item: string) => { if (!foundItems.has(item)) { foundItems.add(item); p.found = foundItems.size } }
    // las fuentes se avisan entre ellas: MusicBrainz espera, tema por tema, lo que digan AcoustID y Deezer
    let wake: (() => void)[] = []
    const changed = () => { const ws = wake; wake = []; for (const f of ws) f() }
    const over = new Set<Source>()
    /** Lo que cada fuente todavía le debe a cada tema (su búsqueda no volvió): mientras, MusicBrainz no lo pregunta. */
    const owed = new Map<Source, Map<string, number>>()
    const owe = (s: Source, item: string, n: number) => { const m = owed.get(s) ?? new Map<string, number>(); owed.set(s, m); m.set(item, (m.get(item) ?? 0) + n) }
    // Cancelar corta también el pedido que está en camino y las esperas (online/ritmo.ts)
    const v = vigia(isCancelled)
    const con = <S extends { http: Polite }>(src: S): S => { src.http.corte = v.signal; return src }
    /** La fila de una fuente (online/motor.ts): guarda cada respuesta, cuenta y corta a las 5 fallas seguidas o si la clave no anda. */
    const fila = (source: Source, st: Lane) => new Fila(st, {
      cache: this.cache, tablero: p, avisar: report, vivo: () => !isCancelled(), hallado: found,
      hecho: (j) => { if (j.item && owed.has(source)) owe(source, j.item, -1); changed() },
    })
    // cada fuente, en etapas; `after`: empieza cuando termina otra (AudD, después de AcoustID: solo lo que no reconoció)
    const lanes: { source: Source; stages: (() => Pedido[])[]; after?: Source }[] = []
    const recJobs = (area: Source, ask: (t: NameRow) => Promise<unknown>) => () => w.tracks.map((t): Pedido => { const key = recKey(t.artist!, t.title!); return { area, key, item: key, label: `${t.artist} - ${t.title}`, ask: () => ask(t) } })
    if (this.opts.useDeezer?.() !== false) { const dz = con(new Deezer(fetchFn, gapMs.deezer, ua)); lanes.push({ source: 'deezer', stages: [recJobs('deezer', (t) => dz.recordings(mainArtist(t.artist!), t.title!))] }) }
    if (keys.discogs) { const dg = con(new Discogs(keys.discogs, ua, fetchFn, gapMs.discogs)); lanes.push({ source: 'discogs', stages: [recJobs('discogs', (t) => dg.recordings(mainArtist(t.artist!), t.title!))] }) }
    if (keys.acoustid) {
      const ac = con(new AcoustId(keys.acoustid, ua, fetchFn, gapMs.acoustid))
      const printOf = (id: number) => (this.db.prepare('SELECT chromaprint FROM analysis WHERE file_id = ?').get(id) as { chromaprint: string }).chromaprint
      lanes.push({ source: 'acoustid', stages: [
        () => w.prints.map((r) => ({ area: 'acoustid', key: printKey(r.chromaprint!), item: `#${r.id}`, label: T.sinNombre(r.id), ask: () => ac.lookup(r.chromaprint!, r.duration!) })),
        // después, los que tienen nombre: no cambian el nombre, enseñan qué palabras sobran
        () => this.namedPrints(w.prints).map((p) => ({ area: 'acoustid', key: p.key, item: p.rec, label: p.label, ask: () => ac.lookup(printOf(p.id), p.duration) })),
      ] })
    }
    if (keys.audd && this.opts.clip) {
      const au = con(new AudD(keys.audd, ua, fetchFn, gapMs.audd))
      const clip = this.opts.clip
      lanes.push({ source: 'audd', after: 'acoustid', stages: [() => w.unnamed.filter((r) => this.unknown(r)).map((r) => ({ area: 'audd', key: auddKey(r), item: `#${r.id}`, label: T.escuchando(r.id), ask: async () => { const c = await clip(r.id, r.duration); return c ? au.recognize(c) : null } }))] })
    }
    const pending = (jobs: Pedido[]) => jobs.filter((j) => !this.cache.get(j.area, j.key))
    for (const l of lanes) {
      const n = l.stages.reduce((s, st) => s + pending(st()).length, 0)
      p.bySource[l.source] = { done: 0, total: n }; p.total += n
    }
    // lo que AcoustID y Deezer todavía tienen que decir de cada tema
    for (const l of lanes) if (l.source === 'deezer' || l.source === 'acoustid') {
      owed.set(l.source, new Map())
      for (const st of l.stages) for (const j of pending(st())) if (j.item) owe(l.source, j.item, 1)
    }
    // MusicBrainz: primero los artistas (sus temas se buscan entre los artistas ya encontrados: necesitan sus ids)
    const mb = con(new MusicBrainzNames(ua, fetchFn, gapMs.musicbrainz))
    const artistJobs = pending(w.artists.map((a): Pedido => ({ area: 'musicbrainz', key: artistKey(a), label: a, ask: () => mb.artists(a) })))
    const ready = (k: string) => [...owed].every(([s, m]) => over.has(s) || !((m.get(k) ?? 0) > 0))
    const settle = (k: string) => mbSettle(this.cache, k, this.free(k, w.byKey.get(k)!), found)
    // lo que ya se sabe desde antes (una búsqueda que se cortó con AcoustID y Deezer contestados) se guarda ya, sin contarlo
    const left = new Map<string, NameRow>()
    for (const t of w.tracks) {
      const k = recKey(t.artist!, t.title!)
      if (!mbDone(this.cache, k, w.byKey.get(k)!) && !(ready(k) && settle(k))) left.set(k, t)
    }
    p.bySource.musicbrainz = { done: 0, total: artistJobs.length + left.size }; p.total += artistJobs.length + left.size
    report()

    const running = new Map<Source, Promise<void>>()
    for (const l of lanes) running.set(l.source, (async () => {
      if (l.after) await running.get(l.after)
      const st = p.bySource[l.source]!, f = fila(l.source, st)
      for (const stage of l.stages) {
        const jobs = pending(stage())
        // AudD se cuenta de nuevo después de AcoustID (lo que ya se reconoció no se manda)
        if (l.after && l.stages.length === 1) { p.total += jobs.length - (st.total - st.done); st.total = st.done + jobs.length }
        await f.correr(jobs)
        if (!f.viva) break
      }
    })().finally(() => { over.add(l.source); changed() }))

    running.set('musicbrainz', (async () => {
      const st = p.bySource.musicbrainz!, f = fila('musicbrainz', st)
      const temas = mbTemas({
        mb, cache: this.cache, left, byKey: w.byKey, st, p, report, ready, settle, found, alive: () => f.viva, changed,
        fail: (e) => f.falla(e), ok: () => f.ok(), wait: () => new Promise<void>((r) => wake.push(r)), attempt: (j) => f.intentar({ area: 'musicbrainz', ...j }),
      })
      // primero los artistas; mientras, se va descontando lo que las otras fuentes resuelven
      await f.correr(artistJobs, () => temas.sweep())
      // y los temas, a medida que las otras fuentes van diciendo lo suyo de cada uno (antes esperaba a que AcoustID terminara todo)
      await temas.run()
    })().finally(() => { over.add('musicbrainz'); changed() }))
    try { await Promise.all(running.values()) } finally { v.soltar() }
    p.current = ''
    report()
    return p
  }

}

/**
 * El nombre oficial de cada tema según lo ya buscado en internet (solo la caché y solo lo de confianza alta). Lo usa la
 * Faltan o suenan mal: así "Bien Alto - La Renga" (título "Título - Artista") no sale al revés en el .csv. Se vuelve a
 * calcular solo si cambió la biblioteca, sus tags o la caché. Eso se mira como mucho una vez por segundo: la Lista lo pide
 * tema por tema, y cada mirada recorre toda la biblioteca (74 ms con 100.000 temas: con 40.000 temas para conseguir, la app
 * quedaba trabada casi una hora; prueba de usabilidad con 100.000 temas, 27/10/2026).
 */
export function officialNames(db: Db, cadaMs = 1000): (fileId: number) => { artist: string; title: string } | null {
  let stamp = ''
  let names = new Map<number, { artist: string; title: string }>()
  let vacia = true
  let mirado = -Infinity
  const state = db.prepare('SELECT (SELECT COUNT(*) FROM files) AS n, (SELECT MAX(probed_at) FROM files) AS p, (SELECT MAX(id) FROM journal) AS j, (SELECT COUNT(*) FROM online_cache) AS c, (SELECT MAX(looked_at) FROM online_cache) AS l')
  return (fileId) => {
    const ahora = Date.now()
    if (ahora - mirado < cadaMs) return vacia ? null : names.get(fileId) ?? null
    mirado = ahora
    const st = state.get() as { c: number }
    vacia = !st.c
    if (vacia) return null // nunca se buscó nada en internet
    const now = JSON.stringify(st)
    if (now !== stamp) {
      stamp = now
      names = new Map()
      const rows = cleanedRows(db)
      const found = officialFindings(db, rows)
      for (const r of rows) {
        const sure = (found.get(r.id) ?? []).filter((f) => f.conf === 'alta')
        if (!sure.length) continue
        const artist = sure.find((f) => f.field === 'artist')?.to ?? r.artist, title = sure.find((f) => f.field === 'title')?.to ?? r.title
        if (artist?.trim() && title?.trim()) names.set(r.id, { artist, title })
      }
    }
    return names.get(fileId) ?? null
  }
}
