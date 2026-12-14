// La parte de Discogs de "Buscar nombres oficiales" (core/official-run.ts). Discogs deja 60 pedidos por minuto y lo que contesta
// vence a las 6 horas (online/vence.ts): preguntarle por toda la biblioteca llevaba una hora cada vez (el autor, 14/12: 3.008 temas,
// la búsqueda estimaba una hora y era todo Discogs). Discogs confirma qué artista es, pero no cómo se escribe ni el título
// (core/official.ts): a un tema que MusicBrainz o Deezer ya confirman tal cual (mismo artista, mismo título, misma duración) no le
// agrega nada. Así que se le pregunta solo por lo que MusicBrainz, Deezer y AcoustID (sus reconocimientos quedan como respuesta de
// MusicBrainz, core/official-mb.ts) no dejaron resuelto, y cada tema espera a que esas tres digan lo suyo, sin frenar a los demás.
// Medido con la base del autor (14/12, sin internet, con lo guardado): de 2.821 temas por preguntar a Discogs quedan 1.176 como
// mucho (lo que Deezer resuelva al contestar sale de ahí), y ninguna de las 798 propuestas cambia.
import type { OnlineCache } from './online/http'
import type { ArtistHit, RecHit } from './online/hits'
import type { Carril, Pedido, Tablero } from './online/motor'
import { artistKey, mainArtist, type NameRow } from './official-findings'
import { settled } from './official-mb'

/**
 * ¿MusicBrainz o Deezer ya dejaron resuelto este tema (`group`: todos sus archivos), sin Discogs? Sí, si cada archivo tiene en una
 * de las dos una grabación que no se puede mejorar (`settled`: mismo artista, mismo título, misma duración, no es un vivo). Lo que
 * AcoustID reconoce con el mismo artista, título y duración queda guardado como respuesta de MusicBrainz, así que cuenta igual;
 * `cover`: eso mismo cuando todavía no se guardó (lo que trae `mbFree`, antes de la búsqueda).
 */
export function resueltoSinDiscogs(cache: OnlineCache, key: string, group: NameRow[], cover: RecHit[] = []): boolean {
  return resuelto(cache, key, group, [...cache.lista<RecHit>('musicbrainz', key), ...cover], cache.lista<RecHit>('deezer', key))
}

/**
 * ¿MusicBrainz ya deja resuelto este tema (con lo que AcoustID reconoció, `cover`)? Entonces a Deezer no hace falta preguntarle:
 * lo suyo vence a las 24 horas (online/vence.ts, D212) y se le volvía a preguntar toda la biblioteca cada día (el autor, 14/12:
 * 36 min). Medido con su base: de 2.737 temas para Deezer quedan 1.182 (unos 16 min) y las 13 propuestas no cambian; de los
 * nombres de carpeta (core/organizer-names.ts), 2 de 1.307 quedan como los escribe MusicBrainz (no hay un Deezer que lo contradiga).
 */
export function resueltoPorMb(cache: OnlineCache, key: string, group: NameRow[], cover: RecHit[] = []): boolean {
  return resuelto(cache, key, group, [...cache.lista<RecHit>('musicbrainz', key), ...cover])
}

/** Cada archivo del tema tiene, en alguna de esas listas, una grabación que no se puede mejorar (`settled`). */
function resuelto(cache: OnlineCache, key: string, group: NameRow[], ...listas: RecHit[][]): boolean {
  if (!group.length || listas.every((l) => !l.length)) return false
  const artists = cache.lista<ArtistHit>('musicbrainz', artistKey(mainArtist(group[0].artist!)))
  return group.every((g) => {
    const t = { id: g.id, artist: g.artist!, title: g.title!, duration: g.duration }
    return listas.some((l) => settled(t, l, artists))
  })
}

/**
 * Saca de los pedidos de una fuente lo que no hace falta preguntar (`sobra`), de a 200 y dejando pasar a la ventana entre pedazo
 * y pedazo (al arrancar son miles de temas): sale de la cuenta y deja de estar debido (`deber`: MusicBrainz espera lo debido).
 */
export async function sacarLoQueSobra(jobs: Pedido[], sobra: (j: Pedido) => boolean, c: { st: Carril; p: Tablero; deber: (item: string) => void; avisar: () => void }): Promise<Pedido[]> {
  const quedan: Pedido[] = []
  let sacados = 0
  for (let i = 0; i < jobs.length; i++) {
    if (!sobra(jobs[i])) quedan.push(jobs[i])
    else { sacados++; if (jobs[i].item) c.deber(jobs[i].item!) }
    if (i % 200 === 199) await new Promise((r) => setImmediate(r))
  }
  if (sacados) { c.st.total -= sacados; c.p.total -= sacados; c.avisar() }
  return quedan
}

/** Lo que la fila de Discogs necesita de la búsqueda que la corre (core/official-run.ts). */
export interface DgLane {
  cache: OnlineCache
  /** Los temas sin respuesta de Discogs (clave → un archivo del tema) y todos los archivos de cada tema. */
  left: Map<string, NameRow>; byKey: Map<string, NameRow[]>
  /** La cuenta de Discogs y la de toda la búsqueda; `report` las manda a la pantalla. */
  st: Carril; p: Tablero; report: () => void
  /** ¿MusicBrainz, Deezer y AcoustID ya dijeron lo suyo de este tema (o terminaron)? */
  ready: (key: string) => boolean
  /** ¿Sigue la búsqueda? (no se canceló ni se cortó Discogs) · espera a que otra fuente avise. */
  alive: () => boolean; wait: () => Promise<void>
  /** Pregunta un tema a Discogs y guarda la respuesta (false: Discogs no sigue). */
  ask: (key: string, t: NameRow) => Promise<boolean>
}

/**
 * La fila de Discogs: al arrancar saca lo que ya está resuelto; `sweep` mira qué temas ya tienen lo de las otras fuentes; los resueltos salen de la cuenta (y de lo que falta
 * de toda la búsqueda) y los demás van a la fila, en el orden de la biblioteca. `run` los pregunta con hasta 2 pedidos en camino
 * (el ritmo lo cuida la fila del servicio, online/ritmo.ts) y, si no hay ninguno listo, espera a que otra fuente conteste.
 */
export function dgTemas(c: DgLane): { sweep: () => void; run: () => Promise<void> } {
  const { cache, left, byKey, st, p } = c
  const fila: [string, NameRow][] = []
  let libres = 0, preguntados = 0
  const sweep = () => {
    if (st.stopped) return
    let less = 0, unready = 0
    for (const [k, t] of left) {
      if (!c.ready(k)) { unready++; continue }
      left.delete(k)
      if (resueltoSinDiscogs(cache, k, byKey.get(k) ?? [t])) less++
      else { fila.push([k, t]); preguntados++ }
    }
    libres += less
    // de los que todavía esperan a las otras fuentes, se calcula que va a sobrar la misma parte que de los ya vistos (para el tiempo)
    const seen = libres + preguntados
    st.sobran = (seen >= 6 && Math.round((unready * libres) / seen)) || undefined
    if (less) { st.total -= less; p.total -= less; c.report() }
  }
  const worker = async () => {
    while (c.alive()) {
      sweep()
      const n = fila.shift()
      if (n) { if (!(await c.ask(n[0], n[1]))) return; continue }
      if (!left.size) return
      await c.wait()
    }
  }
  // al arrancar, lo que ya está resuelto con lo guardado sale de la cuenta enseguida (la franja decía «faltan 2.646» de Discogs y la
  // cuenta de arriba, 1.176), de a pedazos para no trabar la ventana; lo que falta lo dice Deezer al contestar (`sweep`)
  const primero = async () => {
    let less = 0, i = 0
    for (const [k, t] of [...left]) {
      if (resueltoSinDiscogs(cache, k, byKey.get(k) ?? [t])) { left.delete(k); less++ }
      if (++i % 200 === 0) await new Promise((r) => setImmediate(r))
    }
    if (less && !st.stopped) { st.total -= less; p.total -= less; c.report() }
  }
  return { sweep, run: async () => { await primero(); await Promise.all([worker(), worker()]) } }
}
