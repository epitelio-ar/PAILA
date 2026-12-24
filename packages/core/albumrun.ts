// "Discos completos": el proceso que busca la lista de temas oficial de cada disco (retomable: lo ya buscado queda en la
// caché), el informe para la pantalla (sin internet), la edición elegida a mano y mandar lo que falta a la lista «Faltan o suenan mal».
import type { Db } from './db'
import { albumGroups, type AlbumGroup } from './albums'
import { AlbumSources, type Edition, type Tracklist } from './albumsources'
import { decide, evaluate, pickCandidates } from './albumcheck'
import type { Wanted } from './wanted'
import { sinLoQueTenes } from './falta-del-disco'
import { leFaltanTemas, type AlbumReport, type AlbumsSummary } from '@paila/shared/types'
import { Cancelado, Seguidas, conCorte, motivoDeCorte } from './online/motor'
import type { Avance } from './online/avance'
import { tr } from '@paila/shared/idioma'

/** Para revisar si un disco está completo hacen falta por lo menos 3 temas juntos. */
export const MIN_CHECK = 3

const ORDEN: Record<AlbumReport['status'], number> = { elegir: 0, faltan: 1, no_encontrado: 2, sin_buscar: 3, completo: 4, ignorado: 5 }
const orden = (r: AlbumReport) => (leFaltanTemas(r) ? Math.min(ORDEN[r.status], ORDEN.faltan) : ORDEN[r.status])
/** Primero lo que pide algo de vos: elegir la edición y los que les faltan temas. */
export const porEstado = (a: AlbumReport, b: AlbumReport): number => orden(a) - orden(b) || a.artist.localeCompare(b.artist, 'es') || a.album.localeCompare(b.album, 'es')

export class AlbumCheck {
  constructor(private db: Db, readonly sources: AlbumSources) {}

  /** Los discos que se revisan (en su carpeta o en la de su artista; nunca sueltos, sets ni sample packs). */
  groups(): { check: AlbumGroup[]; skipped: number } {
    const all = albumGroups(this.db, MIN_CHECK)
    const check = all.filter((g) => g.checkable)
    return { check, skipped: all.length - check.length }
  }

  private choices(): Map<string, string> {
    return new Map((this.db.prepare('SELECT key, choice FROM album_choice').all() as { key: string; choice: string }[]).map((r) => [r.key, r.choice]))
  }

  /** Las listas guardadas de un disco: las candidatas de MusicBrainz, y las de Discogs si se buscaron. */
  private cachedLists(g: AlbumGroup, choice: string | null): { lists: Tracklist[]; searched: boolean } {
    const mb = this.sources.cachedEditions(g.artist, g.album)
    const dz = this.sources.hasDeezer ? this.sources.cachedDeezer(g.artist, g.album) : null
    const dg = this.sources.cachedDiscogs(g.artist, g.album)
    const eds = [...pickCandidates(mb ?? [], g), ...pickCandidates(dz ?? [], g, 2), ...pickCandidates(dg ?? [], g, 3)]
    if (choice && choice !== 'ignorar') {
      const [source, id] = choice.split(':') as [Edition['source'], string]
      if (!eds.some((e) => e.source === source && e.id === id)) eds.push({ source, id } as Edition)
    }
    const lists = eds.map((e) => this.sources.cachedTracklist(e)).filter((l): l is Tracklist => !!l)
    return { lists, searched: mb != null }
  }

  /** El informe para la pantalla, con lo guardado (no pide nada a internet). */
  report(): AlbumsSummary {
    const { check, skipped } = this.groups()
    const ch = this.choices()
    return this.armar(check.map((g) => this.informe(g, ch)), skipped)
  }
  /** Lo mismo que `report`, de a un disco y soltando el proceso entre uno y otro (`ceder`): con la Música entera son ~0,4 s seguidos que dejaban la ventana sin respuesta (banco del 14/12). */
  async reportLuego(ceder: () => Promise<void>): Promise<AlbumsSummary> {
    const { check, skipped } = this.groups()
    const ch = this.choices()
    const reports: AlbumReport[] = []
    for (const g of check) { await ceder(); reports.push(this.informe(g, ch)) }
    return this.armar(reports, skipped)
  }
  private informe(g: AlbumGroup, ch: Map<string, string>): AlbumReport { const c = ch.get(g.key) ?? null; const { lists, searched } = this.cachedLists(g, c); return decide(g, lists, c, searched) }
  private armar(reports: AlbumReport[], skipped: number): AlbumsSummary {
    reports.sort(porEstado)
    return { reports, skipped, discogs: this.sources.hasDiscogs, deezer: this.sources.hasDeezer }
  }

  /** El informe de un disco armado afuera (los temas que Ordenar va a juntar: core/ordenar-discos.ts), con lo guardado. */
  reportOf(g: AlbumGroup): AlbumReport {
    const c = this.choices().get(g.key) ?? null
    const { lists, searched } = this.cachedLists(g, c)
    return decide(g, lists, c, searched)
  }

  /** Cuántos discos faltan buscar (para decir cuánto va a tardar). */
  pending(): number { return this.groups().check.filter((g) => this.sources.cachedEditions(g.artist, g.album) == null).length }

  /** La edición de MusicBrainz ya decidida de cada disco (para buscar su tapa en Cover Art Archive). */
  mbReleases(): Map<string, { id: string; groupId: string | null }> {
    const out = new Map<string, { id: string; groupId: string | null }>()
    for (const r of this.report().reports) this.mbDe(r, out)
    return out
  }
  private mbDe(r: AlbumReport, out: Map<string, { id: string; groupId: string | null }>) {
    if (!r.edition || r.edition.source !== 'musicbrainz' || r.status === 'elegir' || r.status === 'ignorado') return
    const l = this.sources.cachedTracklist({ source: 'musicbrainz', id: r.edition.ref.slice('musicbrainz:'.length) })
    if (l) out.set(r.key, { id: l.id, groupId: l.groupId })
  }
  /** Lo mismo que `mbReleases`, pero de a un disco y soltando el proceso entre uno y otro (`ceder`): con la Música entera son ~0,4 s seguidos que dejaban la ventana sin respuesta. */
  async mbReleasesLuego(ceder: () => Promise<void>): Promise<Map<string, { id: string; groupId: string | null }>> {
    const out = new Map<string, { id: string; groupId: string | null }>()
    const { check } = this.groups()
    const ch = this.choices()
    for (const g of check) { await ceder(); this.mbDe(this.informe(g, ch), out) }
    return out
  }

  /**
   * Busca la lista oficial de cada disco que todavía no se buscó: MusicBrainz (las ediciones que vale la pena comparar,
   * hasta 4), Deezer (hasta 2) y, si ninguna coincide y hay clave, Discogs. Lo que se corta queda guardado y se retoma.
   * Va disco por disco, y cada disco es una cadena de pedidos que dependen del anterior: no es una lista de pedidos del motor
   * común (online/motor.ts), pero usa su ritmo por servicio, su tiempo límite, su corte y su regla de fallas seguidas.
   */
  run(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retry?: boolean; /** solo estos discos (Ordenar: los que va a juntar) */ grupos?: AlbumGroup[] } = {}) {
    return conCorte(isCancelled, [this.sources], () => this.buscar(onProgress, isCancelled, opts))
  }
  private async buscar(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retry?: boolean; grupos?: AlbumGroup[] }) {
    const check = opts.grupos ?? this.groups().check
    const fits = (g: AlbumGroup, ls: Tracklist[]) => ls.some((l) => evaluate(g, l).matched >= Math.max(2, Math.ceil(g.tracks.length * 0.6)))
    const unfinished = (g: AlbumGroup) => {
      const mb = this.sources.cachedEditions(g.artist, g.album)
      if (mb == null || pickCandidates(mb, g).some((e) => !this.sources.cachedTracklist(e))) return true
      if (this.sources.hasDeezer) { const dz = this.sources.cachedDeezer(g.artist, g.album); if (dz == null || pickCandidates(dz, g, 2).some((e) => !this.sources.cachedTracklist(e))) return true }
      return this.sources.hasDiscogs && !fits(g, this.cachedLists(g, null).lists) && this.sources.cachedDiscogs(g.artist, g.album) == null
    }
    const todo = check.filter((g) => opts.retry || unfinished(g))
    let done = 0, found = 0, errors = 0
    const seguidas = new Seguidas()
    for (const g of todo) {
      if (isCancelled()) break
      onProgress({ done, total: todo.length, current: `${g.artist} - ${g.album}`, found, errors })
      try {
        const lists: Tracklist[] = []
        for (const e of pickCandidates(await this.sources.editions(g.artist, g.album), g)) {
          if (isCancelled()) break
          lists.push(await this.sources.tracklist(e.id))
        }
        // Deezer siempre (es rápido y tiene muchos discos digitales y EPs que MusicBrainz no)
        if (this.sources.hasDeezer) for (const e of pickCandidates(await this.sources.deezerEditions(g.artist, g.album), g, 2)) {
          if (isCancelled()) break
          lists.push(await this.sources.deezerTracklist(e.id))
        }
        if (!fits(g, lists) && this.sources.hasDiscogs) {
          for (const e of pickCandidates(await this.sources.discogsEditions(g.artist, g.album), g, 3)) {
            if (isCancelled()) break
            lists.push(await this.sources.discogsTracklist(e.id))
          }
        }
        if (fits(g, lists)) found++
        seguidas.ok()
      } catch (e) {
        if (e instanceof Cancelado) break
        errors++
        if (seguidas.falla(e)) throw new Error(motivoDeCorte(e)) // sin internet, o el servicio no responde
      }
      done++
    }
    onProgress({ done, total: todo.length, current: '', found, errors })
    return { looked: done, found, errors }
  }

  /** Elegir a mano la edición de un disco ("musicbrainz:<id>"), "ignorar" (no es un disco o no interesa), o null = que decida PAILA. */
  choose(key: string, choice: string | null) {
    if (choice == null) this.db.prepare('DELETE FROM album_choice WHERE key = ?').run(key)
    else {
      if (choice !== 'ignorar' && !/^(?:musicbrainz|deezer|discogs):[\w-]+$/.test(choice)) throw new Error(tr({ es: 'Edición desconocida', en: 'Unknown edition' }))
      this.db.prepare('INSERT INTO album_choice (key, choice, chosen_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET choice = excluded.choice, chosen_at = excluded.chosen_at')
        .run(key, choice, new Date().toISOString())
    }
  }

  /**
   * Manda los temas que faltan de esos discos a la lista «Faltan o suenan mal» (motivo "falta del disco"). Devuelve cuántos sumó.
   * `reports`: de dónde salen los discos (de fábrica, los de «Discos completos»; Ordenar pasa los que va a juntar).
   */
  /** El informe solo de esos discos (anotar unos pocos no arma el de toda la Música: 0,86 s con la del autor, 14/12). */
  reportDe(keys: Iterable<string>): AlbumReport[] {
    const want = new Set(keys)
    const ch = this.choices()
    return this.groups().check.filter((g) => want.has(g.key)).map((g) => this.informe(g, ch))
  }

  toWanted(wanted: Wanted, keys: string[], reports: AlbumReport[] = this.reportDe(keys)): number {
    const want = new Set(keys)
    const abiertos = () => (this.db.prepare("SELECT COUNT(*) AS n FROM wanted WHERE status IN ('pendiente', 'pedido')").get() as { n: number }).n
    const before = abiertos()
    for (const r of sinLoQueTenes(this.db, reports)) {
      if (!want.has(r.key) || r.status !== 'faltan') continue
      for (const m of r.missing) wanted.addMissing(m.artist || r.artist, m.title, null, r.album)
    }
    return abiertos() - before
  }
}
