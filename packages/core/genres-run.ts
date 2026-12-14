// "Buscar géneros": pregunta a Discogs (los estilos de los discos donde está cada tema) por los temas sin género, y guarda
// las respuestas en `online_cache`. core/genres-find.ts decide después, sin internet, sumando lo de MusicBrainz. Lo de
// Discogs se comparte con "Buscar nombres oficiales" (misma clave de caché): no se pide dos veces. Se puede cancelar y
// retomar. (Last.fm salió de PAILA el 14/12/2026, D213.)
import { visible, type Db } from './db'
import { OnlineCache, type FetchFn } from './online/http'
import { Fila, type Carril, type Pedido } from './online/motor'
import { vigia } from './online/ritmo'
import { Discogs, type DiscogsKey } from './online/sources'
import { mainArtist, recKey, type NameRow } from './official-findings'
import { isJunkGenre } from './genrewords'

export interface GenreKeys { discogs?: DiscogsKey | null }
export interface GenreSearchOpts { ua: string; keys: () => GenreKeys; fetchFn?: FetchFn; gapMs?: { discogs?: number } }
export type GenreLane = 'discogs'
export interface GenreSearchProgress { done: number; total: number; current: string; found: number; bySource: Partial<Record<GenreLane, Carril>> }
const FUENTES = ['discogs'] as const

type Job = Pedido

export class GenreSearch {
  readonly cache: OnlineCache
  constructor(private db: Db, private opts: GenreSearchOpts) { this.cache = new OnlineCache(db) }

  /** Los temas que hay que buscar: con artista y título, y sin género (o con uno que no dice nada). */
  targets(rows: NameRow[]): NameRow[] {
    const junk = new Set((this.db.prepare(`SELECT id, genre FROM files WHERE ${visible()} AND kind = 'musica'`).all() as { id: number; genre: string | null }[]).filter((f) => isJunkGenre(f.genre)).map((f) => f.id))
    const seen = new Set<string>()
    return rows.filter((r) => {
      if (!junk.has(r.id) || !r.artist?.trim() || !r.title?.trim()) return false
      const k = recKey(r.artist, r.title)
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }

  /** Los pedidos que faltan, por fuente. `corte`: la señal de Cancelar de la búsqueda que los va a hacer. */
  private jobs(rows: NameRow[], corte?: AbortSignal): Record<GenreLane, Job[]> {
    const { ua, fetchFn, gapMs = {} } = this.opts
    const k = this.opts.keys()
    const t = this.targets(rows)
    const out: Record<GenreLane, Job[]> = { discogs: [] }
    if (k.discogs) {
      const dg = new Discogs(k.discogs, ua, fetchFn, gapMs.discogs)
      dg.http.corte = corte
      out.discogs = t.map((r) => ({ area: 'discogs', key: recKey(r.artist!, r.title!), item: recKey(r.artist!, r.title!), label: `${r.artist} - ${r.title}`, ask: () => dg.recordings(mainArtist(r.artist!), r.title!) }))
    }
    for (const l of FUENTES) out[l] = out[l].filter((j) => !this.cache.get(j.area, j.key))
    return out
  }

  /** Qué falta preguntar a cada fuente (para la pantalla, sin internet). */
  todo(rows: NameRow[]): { tracks: number } & Record<GenreLane, number> {
    const j = this.jobs(rows)
    return { tracks: this.targets(rows).length, discogs: j.discogs.length }
  }

  /**
   * Pregunta lo que falta; cada fuente en su fila del motor común (online/motor.ts), con dos pedidos en camino. Para sola si la
   * clave no anda o falla 5 veces seguidas.
   */
  async run(rows: NameRow[], onProgress: (p: GenreSearchProgress) => void, isCancelled: () => boolean): Promise<GenreSearchProgress> {
    const v = vigia(isCancelled)
    const lanes = this.jobs(rows, v.signal)
    const p: GenreSearchProgress = { done: 0, total: 0, current: '', found: 0, bySource: {} }
    // `found` cuenta temas, no búsquedas
    const foundItems = new Set<string>()
    const filas: Partial<Record<GenreLane, Fila>> = {}
    const report = () => onProgress({ ...p, bySource: { ...p.bySource } })
    for (const l of FUENTES) if (lanes[l].length) {
      const st = p.bySource[l] = { done: 0, total: lanes[l].length }
      p.total += st.total
      filas[l] = new Fila(st, {
        cache: this.cache, tablero: p, avisar: report, vivo: () => !isCancelled(),
        hallado: (item) => { foundItems.add(item); p.found = foundItems.size },
      })
    }
    report()
    try { await Promise.all(FUENTES.map((l) => filas[l]?.correr(lanes[l]))) } finally { v.soltar() }
    p.current = ''
    report()
    return p
  }

  /** Olvida los errores de Discogs de estos temas, para reintentarlos. */
  forgetErrors() { this.db.prepare("DELETE FROM online_cache WHERE status = 'error' AND source = 'discogs'").run() }
}
