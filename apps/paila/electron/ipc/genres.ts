// IPC de "Géneros desde internet" (MASTERPLAN-3, punto 4): estado y búsqueda en Discogs (proceso largo
// "genres"), las propuestas y mandarlas a Cambios pendientes. Las claves las conoce electron/ipc/online.ts (c.onlineKeys).
import { app } from 'electron'
import { guardarPorMarcaLuego, type GuardadoLuego } from '@paila/core/marca-base'
import { pedido } from '../pedidos'
import type { GenreLevel, GenresStatus } from '@paila/shared/types'
import path from 'node:path'
import { Hilo } from '@paila/core/hilo'
import type { FilasNombresJob } from '@paila/core/tidyserver'
import type { NameRow } from '@paila/core/official-findings'
import { cleanedRows } from '@paila/core/official-run'
import { GenreSearch } from '@paila/core/genres-run'
import { conOtrosGeneros, genreReport } from '@paila/core/genres-find'
import { aPanel } from '@paila/core/online/avance'
import { servicios } from './albums'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import { reglasGuardadas } from '@paila/core/tidy-reglas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import type { Ctx } from '../context'
import { avisarClaves } from '../chequeo'
import { cant, idioma, plural, textos } from '@paila/shared/idioma'
import { agente } from '@paila/core/online/agente'

// los avisos, el nombre de la tarea y cómo terminó (los géneros mismos no se traducen)
const T = textos({
  faltaClave: { es: 'Hace falta la clave de Discogs (Configuración → Servicios de internet)', en: 'You need the Discogs key (Settings → Internet services)' },
  buscando: { es: 'Buscando géneros', en: 'Searching for genres' },
  aviso: { es: 'aviso', en: 'warning' },
  hechas: {
    es: (n: number, found: number) => `${plural(n, 'Se hizo', 'Se hicieron')} ${cant(n, 'búsqueda', 'búsquedas')}; ${cant(found, 'tema', 'temas')} con resultados. Las propuestas están abajo, para revisarlas`,
    en: (n: number, found: number) => `${cant(n, 'search was', 'searches were')} made; ${cant(found, 'track', 'tracks')} with results. The suggestions are below, for you to review`,
  },
})

export function registerGenres(c: Ctx) {
  const ua = agente('PAILA', app.getVersion())
  const keys = () => { const k = c.onlineKeys?.(); return { discogs: k?.discogs ?? null } }
  const search = new GenreSearch(c.lib.db, { ua, keys })
  // los temas como los deja el asistente (las mismas búsquedas que "nombres oficiales": lo de Discogs no se pide dos veces)
  const savedRules = (): TidyRule[] => reglasGuardadas((k) => c.setting(k)) // las que eligió (sin elegir, las de fábrica)
  // armar los temas son ~2,4 s: van en el hilo de Arreglar nombres (como en nombres oficiales) y se guardan mientras la base no cambie
  // (core/marca-base.ts): la pantalla los pedía a cada rato y cada vez trababa la ventana hasta 2 s (14/12)
  const hiloFilas = new Hilo<FilasNombresJob, NameRow[]>(path.join(__dirname, 'tidy-worker.js'), false)
  const rowsG = guardarPorMarcaLuego(c.lib.db, async () => {
    const rules = savedRules()
    let r: NameRow[] | null = null
    try { r = await hiloFilas.correr({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), filasNombres: true, rules }) } catch { /* acá, como antes */ }
    return r ?? cleanedRows(c.lib.db, rules)
  }, { vigencia: 60_000, extra: () => JSON.stringify(savedRules()) })
  const rows = () => rowsG()
  const statusG = guardarPorMarcaLuego(c.lib.db, async (): Promise<GenresStatus> => {
    const t = search.todo(await rows()), k = keys()
    // Discogs: 60 pedidos por minuto
    return { tracks: t.tracks, left: { discogs: t.discogs }, keys: { discogs: !!k.discogs }, minutes: Math.ceil((t.discogs * 1.1) / 60) }
  }, { vigencia: 60_000, extra: () => `${!!keys().discogs}|${JSON.stringify(savedRules())}` })
  const reportG = new Map<GenreLevel, GuardadoLuego<ReturnType<typeof genreReport>>>()
  const report = (level: GenreLevel) => {
    let g = reportG.get(level)
    if (!g) { g = guardarPorMarcaLuego(c.lib.db, async () => genreReport(c.lib.db, await rows(), level), { vigencia: 60_000, extra: () => JSON.stringify(savedRules()) }); reportG.set(level, g) }
    return g()
  }

  pedido('genres:status', (): Promise<GenresStatus> => statusG())
  pedido('genres:run', (_e, retry: boolean) => {
    if (!keys().discogs) throw new Error(T.faltaClave)
    return c.jobs.run('genres', T.buscando, async (h) => {
      if (retry) search.forgetErrors()
      rowsG.olvidar(); statusG.olvidar(); reportG.clear()
      const r = await search.run(await rows(), (p) => h.update(aPanel(p)), h.cancelled)
      const stopped = Object.values(r.bySource).filter((v) => v?.stopped).map((v) => v!.stopped!)
      if (stopped.length) h.update({ problems: stopped.map((m) => ({ name: T.aviso, error: m })) })
      avisarClaves(c, r.bySource)
      return r
    // Discogs permite 60 pedidos por minuto: con otra búsqueda que lo usa (nombres, discos), espera en fila
    }, (r) => T.hechas(r.done, r.found), servicios('genres', c))
  })
  pedido('genres:report', (_e, level: GenreLevel) => report(level))
  // `otros`: por tema, los otros géneros que trajo internet y se suman al propuesto (varios géneros por tema, decisión del 13/11)
  pedido('genres:stage', async (_e, ids: number[], level: GenreLevel, spelling: string[], otros: Record<number, string[]> = {}) => {
    // se recalcula acá (no se confía en lo que manda la pantalla) y solo se proponen los temas pedidos
    const rep = genreReport(c.lib.db, await rows(), level)
    const want = new Set(ids), from = new Set(spelling)
    const items = [
      ...rep.proposals.filter((p) => want.has(p.fileId)).map((p) => ({ id: p.fileId, field: 'genre' as const, value: conOtrosGeneros(p, otros[p.fileId]), source: 'generos' as const })),
      // unificar cómo se escribe un género es una regla automática (core/confianza.ts)
      ...rep.spelling.filter((s) => from.has(s.from)).flatMap((s) => s.ids.map((id) => ({ id, field: 'genre' as const, value: s.to, source: 'reglas' as const }))),
    ]
    const r = c.changes.stageMany(items)
    sumadoAMano(c.lib.db, { cambios: c.changes.armados }) // solo lo que entró: lo retenido «para mirar a mano» no es lo que elegiste
    return { staged: r.staged, held: r.held }
  })
}
