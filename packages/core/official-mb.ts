// La parte de MusicBrainz de "Buscar nombres oficiales" (core/official-run.ts). Es la fuente más lenta: pide un solo pedido
// por segundo y, cuando le pregunta mucha gente, rechaza entre uno de cada tres y la mitad. Por eso acá se decide qué temas no
// hace falta preguntarle (los que AcoustID reconoció por el sonido y los que Deezer tiene escritos igual) y cómo se le
// preguntan los demás: de a varios por pedido, a medida que las otras fuentes contestan. Medido el 11/12/2026 con las 546
// búsquedas del autor: de 10,3 a 3,4 minutos, con las mismas propuestas (docs/pruebas/2026-12-11-nombres-oficiales.md).
import { OnlineCache } from './online/http'
import type { MusicBrainzNames, AcoustHit } from './online/sources'
import { bareTitle, plainPunct, type ArtistHit, type RecHit } from './online/hits'
import { artistKey, mainArtist, recKey, type NameRow } from './official-findings'
import { bestRec, leads, relate, titleMatch, type OfficialTrack } from './official'
import { textos } from '@paila/shared/idioma'

// lo que se ve mientras se busca, cuando un pedido lleva varios temas
const T = textos({
  yOtros: { es: (tema: string, n: number) => `${tema} (y ${n} más, en un solo pedido)`, en: (tema: string, n: number) => `${tema} (and ${n} more, in a single request)` },
})

/** Cuántos temas van en un pedido (core/online/sources.ts, `recordingsMany`): con más, los 100 resultados no alcanzan para todos. */
const MB_BATCH = 10

/** Cómo publica Deezer un tema que en la biblioteca ya está escrito igual: el título y los nombres con que acredita al artista. */
export interface Verbatim { title: string; artists: string[] }

/**
 * ¿Deezer tiene este tema escrito igual que en la biblioteca? Todas las grabaciones de Deezer que son este tema (el título
 * coincide, la duración es la misma ±7 s y el artista es el mismo) lo escriben letra por letra como está: mismo título y mismo
 * artista, con sus mayúsculas, acentos y signos. Entonces a MusicBrainz no hace falta preguntarle por el tema: lo único que
 * podría agregar son sus mayúsculas, que no se proponen (`keepCase`, core/tidy-official.ts). Con una sola que difiera, null:
 * se pregunta. Medido con la base del autor (11/12): 1.336 de 2.968 temas quedan así y no cambia ninguna de las 93
 * propuestas; con la de la prueba de la persona 2 (1/11, biblioteca desordenada): 82 de 249 y las mismas 54 propuestas.
 */
export function verbatim(t: { artist: string; title: string; duration: number | null }, deezer: RecHit[]): Verbatim | null {
  if (t.duration == null) return null
  const ls = leads(t.artist), mine = plainPunct(t.title)
  const same = deezer.filter((h) => titleMatch(t.title, h.title) && h.length != null && Math.abs(t.duration! - h.length) <= 7 && h.credit.some((c) => ls.some((l) => relate(l, c.name))))
  if (!same.length) return null
  const artists = new Set<string>()
  for (const h of same) {
    const who = h.credit.map((c) => plainPunct(c.name)).filter((n) => ls.some((l) => plainPunct(l) === n))
    if (plainPunct(bareTitle(h.title)) !== mine || !who.length) return null
    for (const n of who) artists.add(n)
  }
  return { title: mine, artists: [...artists] }
}

/** ¿Este tema sigue escrito como lo publica Deezer (`v`, lo que devolvió `verbatim` para otro archivo del mismo tema o antes de un cambio)? */
export function stillVerbatim(t: { artist: string; title: string }, v: Verbatim | null | undefined): boolean {
  return !!v && Array.isArray(v.artists) && plainPunct(t.title) === v.title && leads(t.artist).some((l) => v.artists.includes(plainPunct(l)))
}

/**
 * ¿Lo que trajo MusicBrainz de un tema en un pedido de a varios (core/online/sources.ts, `recordingsMany`) ya lo deja
 * resuelto? Sí cuando hay una grabación que no se puede mejorar: mismo artista, mismo título, misma duración y no es un vivo ni
 * un karaoke. Preguntando el tema solo saldría elegida la misma. Si no, se pregunta solo (trae también lo escrito parecido).
 */
export function settled(t: OfficialTrack, hits: RecHit[], artists: ArtistHit[]): boolean {
  const p = bestRec(t, hits, artists)
  return !!p && p.rel === 'same' && p.tm === 'same' && p.durOk === true && !p.hit.odd
}

/**
 * ¿Este tema ya está resuelto con MusicBrainz? Sí, si se preguntó (bien o con error) o si se salteó porque Deezer lo tiene
 * igual y sigue igual: si después aparece otro archivo del mismo tema escrito distinto, vuelve a hacer falta preguntar.
 */
export function mbDone(cache: OnlineCache, key: string, group: NameRow[]): boolean {
  const st = cache.estado('musicbrainz', key) // la respuesta se lee solo si hace falta (al arrancar se mira por todos los temas)
  if (!st) return false
  if (st !== 'skip') return true
  const c = cache.get<unknown>('musicbrainz', key)
  return !!c && group.every((g) => stillVerbatim({ artist: g.artist!, title: g.title! }, c.data as Verbatim | null))
}

/**
 * Lo que se sabe de un tema (`group`: todos sus archivos) sin preguntarle a MusicBrainz. Dos casos:
 * - `cover`: AcoustID ya lo reconoció por el sonido con el mismo artista, título y duración. Las grabaciones que trae AcoustID
 *   son las de MusicBrainz, así que se guardan como su respuesta. En la prueba con personas del 28/10, MusicBrainz se llevó 30
 *   de los 37 minutos con 300 temas; con esto, 164 de 271 temas sin preguntar y las mismas propuestas salvo 7 (4 nuevas y 3
 *   porque MusicBrainz escribe el mismo tema de dos maneras en discos distintos).
 * - `skip`: Deezer lo tiene escrito letra por letra igual, en todos los archivos del tema (`verbatim`), y el artista no lleva coma.
 * `printKeys`: la clave de la huella de cada archivo (id → clave); `deezer`: si Deezer está prendido.
 */
export function mbFree(cache: OnlineCache, key: string, group: NameRow[], printKeys: () => Map<number, string>, deezer: boolean): { cover: RecHit[] } | { skip: Verbatim } | null {
  if (cache.known('acoustid').size) {
    const keys = printKeys()
    for (const r of group) {
      const pk = keys.get(r.id)
      const c = pk ? cache.get<AcoustHit[]>('acoustid', pk) : null
      if (c?.status !== 'ok' || !c.data) continue
      const lead = mainArtist(r.artist!)
      const same = c.data.filter((h) => h.score >= 0.9).flatMap((h) => h.recordings).filter((x) => titleMatch(r.title!, x.title) === 'same'
        && x.length != null && Math.abs(x.length - r.duration!) <= 7 && x.credit.some((p) => relate(lead, p.name) === 'same'))
      if (same.length) return { cover: same.map((x): RecHit => ({ ...x, source: 'musicbrainz' })) }
    }
  }
  // un artista con coma se pregunta igual: de cómo lo acredita MusicBrainz en el tema sale que "Earth, Wind & Fire" es un solo
  // artista y su carpeta no se corta en la coma (core/organizer-names.ts, `wholeNames`; Deezer ahí no cuenta)
  if (!deezer || group.some((g) => g.artist!.includes(','))) return null
  const dz = cache.get<RecHit[]>('deezer', key)
  if (dz?.status !== 'ok' || !dz.data || !group.length) return null
  const artists = new Set<string>()
  let title: string | null = null
  for (const g of group) {
    const v = verbatim({ artist: g.artist!, title: g.title!, duration: g.duration }, dz.data)
    if (!v || (title != null && v.title !== title)) return null
    title = v.title
    for (const a of v.artists) artists.add(a)
  }
  return { skip: { title: title!, artists: [...artists] } }
}

/** Guarda lo que se sabe de un tema sin preguntar (`free`, de `mbFree`) y, si trae grabaciones, lo cuenta como encontrado. false: hay que preguntarlo. */
export function mbSettle(cache: OnlineCache, key: string, free: ReturnType<typeof mbFree>, found: (key: string) => void): boolean {
  if (!free) return false
  if ('cover' in free) { cache.put('musicbrainz', key, 'ok', free.cover); found(key) } else cache.put('musicbrainz', key, 'skip', free.skip)
  return true
}

/** Los artistas de MusicBrainz que pueden ser este nombre (por nombre, alias o parecido), para buscar sus temas. */
export function mbArids(cache: OnlineCache, name: string): string[] {
  const hits = cache.lista<ArtistHit>('musicbrainz', artistKey(name))
  return hits.filter((h) => h.score >= 80 && relate(name, h.name, h.aliases)).slice(0, 3).map((h) => h.id)
}

/** Una búsqueda, como las arma core/official-run.ts. `item`: el tema que se busca (para contar los encontrados). */
export interface MbJob { key: string; label: string; ask: () => Promise<unknown>; item?: string }
/** Lo que la fila de los temas necesita de la búsqueda que la corre (core/official-run.ts). */
export interface MbLane {
  mb: MusicBrainzNames; cache: OnlineCache
  /** Los temas que falta resolver (clave → un archivo del tema) y todos los archivos de cada tema. */
  left: Map<string, NameRow>; byKey: Map<string, NameRow[]>
  /** La cuenta de MusicBrainz y la de toda la búsqueda; `report` las manda a la pantalla. */
  st: { done: number; total: number; stopped?: string; sobran?: number }; p: { done: number; total: number; current: string }; report: () => void
  /** ¿Las otras fuentes ya dijeron lo suyo de este tema? · guarda lo que se sabe sin preguntar (false: hay que preguntarlo) · lo cuenta como encontrado. */
  ready: (key: string) => boolean; settle: (key: string) => boolean; found: (key: string) => void
  /** ¿Sigue la búsqueda? (no se canceló ni se cortó MusicBrainz) · avisa a las demás filas · espera a que otra avise. */
  alive: () => boolean; changed: () => void; wait: () => Promise<void>
  /** Un pedido de a varios salió bien / falló (a los 5 seguidos se corta la fuente) · hace una búsqueda de un tema solo y la guarda. */
  ok: () => void; fail: (e: unknown) => void; attempt: (j: MbJob) => Promise<unknown>
}

/**
 * La fila de los temas: `sweep` saca de la cuenta lo que las otras fuentes ya resolvieron, apenas se sabe (también mientras se
 * buscan los artistas: así el panel no dice "faltan 170, unos 6 minutos" cuando la mitad no hace falta preguntarla), y calcula
 * cuánto más va a sobrar de lo que todavía no se sabe; `run`
 * pregunta el resto con hasta 2 pedidos en camino, hasta que no queda nada.
 */
export function mbTemas(c: MbLane): { sweep: () => void; run: () => Promise<void> } {
  const { mb, cache, left, byKey, st, p } = c
  const arids = (t: NameRow) => mbArids(cache, mainArtist(t.artist!))
  const label = (t: NameRow) => `${t.artist} - ${t.title}`
  /** Los temas que ya se sabe que hay que preguntar: las otras fuentes contestaron y no lo resolvieron. */
  const toAsk = new Set<string>()
  let libres = 0
  const sweep = () => {
    if (st.stopped) return
    let less = 0, unready = 0
    for (const k of left.keys()) {
      if (toAsk.has(k)) continue
      if (!c.ready(k)) { unready++; continue }
      if (c.settle(k)) { left.delete(k); less++ } else toAsk.add(k)
    }
    libres += less
    // de los temas de los que las otras fuentes todavía no dijeron nada, se calcula que va a sobrar la misma parte que de los
    // que ya se saben (`sobran`: solo para el tiempo que falta; con el total entero el panel decía "6 min" y eran 3)
    const seen = libres + toAsk.size
    st.sobran = (seen >= 6 && Math.round((unready * libres) / seen)) || undefined
    if (less) { st.total -= less; p.total -= less; c.report() }
  }
  // `singles`: los que van solos, a la manera de siempre (`recordings`); `alone`: los que se repiten solos con el pedido nuevo
  const taken = new Set<string>(), again = new Set<string>(), singles: NameRow[] = [], alone: NameRow[] = []
  let busy = 0
  /** Lo próximo para pedir: un tema solo, un grupo de temas, 'wait' (falta que otra fuente diga algo) o null (no queda nada). */
  const next = (): { one: NameRow } | { many: NameRow[] } | 'wait' | null => {
    sweep()
    const many: NameRow[] = []
    let blocked = false
    for (const [k, t] of left) {
      if (taken.has(k)) continue
      if (!toAsk.has(k)) { blocked = true; continue }
      // un artista que MusicBrainz no conoce se busca de a uno, por nombre parecido
      if (!arids(t).length) { taken.add(k); singles.push(t); continue }
      many.push(t)
      if (many.length === MB_BATCH) break // ya hay un grupo entero: lo demás se mira en la próxima vuelta
    }
    const take = () => { for (const t of many) taken.add(recKey(t.artist!, t.title!)); return { many } }
    if (alone.length) return { many: [alone.shift()!] }
    if (many.length === MB_BATCH) return take()
    if (singles.length) return { one: singles.shift()! }
    // un grupo incompleto espera a llenarse mientras las otras fuentes sigan contestando: son menos pedidos a MusicBrainz y
    // termina a la misma hora (junta 10 temas en lo que Deezer contesta 10, y los pide en un segundo)
    if (many.length && !blocked) return take()
    return blocked || busy ? 'wait' : null
  }
  const askMany = async (ts: NameRow[]) => {
    p.current = ts.length > 1 ? T.yOtros(label(ts[0]), ts.length - 1) : label(ts[0])
    let res: { hits: RecHit[]; complete: boolean }[]
    try {
      res = await mb.recordingsMany(ts.map((t) => ({
        artist: mainArtist(t.artist!), title: t.title!, arids: arids(t),
        durations: byKey.get(recKey(t.artist!, t.title!))!.map((g) => g.duration).filter((d): d is number => d != null),
      })))
      c.ok()
    } catch (e) {
      // el pedido de a varios falló: cada tema se pregunta solo (si MusicBrainz no anda, ahí se corta la fuente)
      c.fail(e)
      singles.push(...ts)
      return
    }
    ts.forEach((t, n) => {
      const k = recKey(t.artist!, t.title!), { hits, complete } = res[n]
      const artists = cache.lista<ArtistHit>('musicbrainz', artistKey(mainArtist(t.artist!)))
      const sure = byKey.get(k)!.every((g) => settled({ id: g.id, artist: g.artist!, title: g.title!, duration: g.duration }, hits, artists))
      // no entraron todas sus grabaciones en los 100 resultados y con las que llegaron no alcanza: se pide ese tema solo
      // (hasta 100 grabaciones suyas, y se guardan las de la duración del archivo)
      if (!sure && !complete && ts.length > 1 && !again.has(k)) { again.add(k); alone.push(t) }
      // resuelto, o se vieron sus grabaciones: de a uno, a la manera de siempre, no traería nada mejor
      else if (sure || hits.length) {
        cache.put('musicbrainz', k, 'ok', hits)
        c.found(k); left.delete(k); st.done++; p.done++
      // MusicBrainz no lo tiene con todas esas palabras: a la manera de siempre, que también trae lo escrito parecido
      } else singles.push(t)
    })
    c.report()
  }
  const worker = async () => {
    while (c.alive()) {
      const n = next()
      if (n === null) return
      if (n === 'wait') { await c.wait(); continue }
      busy++
      try {
        if ('one' in n) {
          const t = n.one, k = recKey(t.artist!, t.title!)
          await c.attempt({ key: k, item: k, label: label(t), ask: () => mb.recordings(mainArtist(t.artist!), t.title!, arids(t)) })
          left.delete(k)
        } else await askMany(n.many)
      } finally { busy--; c.changed() }
    }
  }
  return { sweep, run: async () => { await Promise.all([worker(), worker()]) } }
}
