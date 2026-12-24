// IPC de la pantalla Discos: discos completos (lista de temas oficial), tapas para todo y volumen parejo (ReplayGain).
// Lo que cambia archivos solo se arma en Cambios pendientes: se aplica y se deshace desde ahí.
import { app } from 'electron'
import { pedido } from '../pedidos'
import { guardarPorMarcaLuego } from '@paila/core/marca-base'
import { breather } from '@paila/core/ops/run'
import { AlbumSources } from '@paila/core/albumsources'
import { AlbumCheck } from '@paila/core/albumrun'
import { Covers } from '@paila/core/covers'
import { tapasAlDia, tapasGuardadas } from '@paila/core/covers-guardadas'
import { gainChanges, gainPlan } from '@paila/core/replaygain'
import { replacedSince } from '@paila/core/replace'
import type { GainPlan, ModoTapa } from '@paila/shared/types'
import type { Ctx } from '../context'
import { aPanel } from '@paila/core/online/avance'
import { enFila, type Busqueda } from '@paila/core/online/servicios'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { cant, num, plural, textos } from '@paila/shared/idioma'
import { anotarAlOrdenar, discosAlOrdenar, informesAlOrdenar } from '@paila/core/ordenar-discos'
import { porAnotar } from '@paila/core/lo-que-falta'
import { discosConLoQueFalta } from '@paila/core/faltan-grupos'
import { agente } from '@paila/core/online/agente'

// los nombres de las tareas, cómo terminaron y los avisos
const T = textos({
  names: { es: 'Buscar nombres oficiales', en: 'Search for official names' },
  mb: { es: 'Completar álbum, año y género', en: 'Fill in album, year and genre' },
  albums: { es: 'Buscar discos completos', en: 'Search for complete albums' },
  covers: { es: 'Buscar tapas', en: 'Search for covers' },
  buscandoListas: { es: 'Buscando la lista de temas de cada disco', en: 'Searching for the track list of each album' },
  revisados: {
    es: (looked: number, found: number, errors: number) => `${plural(looked, 'Se revisó', 'Se revisaron')} ${cant(looked, 'disco', 'discos')}; ${num(found)} con su lista oficial${errors ? ` (${errors} con error: reintentá más tarde)` : ''}`,
    en: (looked: number, found: number, errors: number) => `${cant(looked, 'album was', 'albums were')} checked; ${num(found)} with their official list${errors ? ` (${num(errors)} with an error: try again later)` : ''}`,
  },
  buscandoTapas: { es: 'Buscando tapas', en: 'Searching for covers' },
  tapasNuevas: { es: (n: number, total: number) => `Tapas nuevas para ${cant(n, 'disco', 'discos')} (de ${num(total)})`, en: (n: number, total: number) => `New covers for ${cant(n, 'album', 'albums')} (out of ${num(total)})` },
  primeroTapas: { es: 'Primero buscá las tapas', en: 'Search for the covers first' },
  calculando: { es: 'Calculando el volumen parejo', en: 'Working out the even volume' },
  listos: { es: (n: number) => `${cant(n, 'tema listo', 'temas listos')} para el volumen parejo`, en: (n: number) => `${cant(n, 'track', 'tracks')} ready for even volume` },
  primeroVolumen: { es: 'Primero calculá el volumen parejo', en: 'Work out the even volume first' },
  sinTapa: { es: 'No se encontró la tapa', en: 'The cover was not found' },
})

/**
 * Las búsquedas que usan MusicBrainz (permite un pedido por segundo en total) y Discogs (60 por minuto): la que llega segunda
 * se pone en fila sola (core/jobs.ts) y lo dice en su panel. Qué usa cada una sale de core/online/servicios.ts.
 */
export const servicios = (b: Busqueda, c: Pick<Ctx, 'onlineKeys' | 'useDeezer'>) => {
  const k = c.onlineKeys?.() ?? {}
  return enFila(b, { discogs: !!k.discogs, acoustid: !!k.acoustid, audd: !!k.audd, deezer: c.useDeezer?.() ?? true })
}

export function registerAlbums(c: Ctx) {
  const ua = agente('PAILA', app.getVersion())
  // la clave de Discogs (si hay) la conoce el área de internet (electron/ipc/online.ts); se pide en cada uso
  const check = () => new AlbumCheck(c.lib.db, new AlbumSources(c.lib.db, { ua, discogs: c.onlineKeys?.().discogs ?? null, deezer: c.useDeezer?.() ?? true }))
  let covers: Covers | null = null, coversAt = ''
  let plan: GainPlan | null = null, planAt = ''

  // ---- discos completos ----
  // el informe de los discos, uno solo para Discos completos, Sonido y NAPIA: se guarda mientras la base no cambie (banco del 14/12), y se arma
  // de a un disco, soltando el proceso entre uno y otro: de una vez eran 0,4–0,7 s con la ventana trabada (el autor, 14/12)
  const segunInternet = guardarPorMarcaLuego(c.lib.db, () => check().reportLuego(breather(30)), { vigencia: 60_000, extra: () => `${!!c.onlineKeys?.().discogs}|${c.useDeezer?.() ?? true}` })
  c.discosSegunInternetLuego = async () => (await segunInternet()).reports
  // lo que falta de verdad, de la misma cuenta que Sonido (core/faltan-grupos.ts), y cuánto de eso no anotaste
  const informe = async () => { const s = await segunInternet(), reports = discosConLoQueFalta(c.lib.db, s.reports); return { ...s, reports, porAnotar: porAnotar(c.lib.db, reports) } }
  pedido('albums:report', informe)
  pedido('albums:pending', () => check().pending())
  pedido('albums:run', (_e, retry: boolean) => {
    return c.jobs.run('albums', T.buscandoListas, async (h) => check().run((p) => h.update(aPanel(p)), h.cancelled, { retry }),
      (r) => T.revisados(r.looked, r.found, r.errors), servicios('albums', c))
  })
  pedido('albums:choose', (_e, key: string, choice: string | null) => { check().choose(key, choice); return informe() })
  pedido('albums:toWanted', async (_e, keys: string[]) => check().toWanted(c.wanted, keys, (await segunInternet()).reports)) // con todos: dos discos con la misma edición se reparten los temas
  // Ordenar: los discos que va a juntar y les faltan temas (V64; core/ordenar-discos.ts). Buscar es la misma tarea, solo con esos
  pedido('ordenar:discos', () => discosAlOrdenar(c.lib.db, check()))
  pedido('ordenar:discosBuscar', () => {
    const grupos = informesAlOrdenar(c.lib.db, check()).filter((x) => x.r.status === 'sin_buscar').map((x) => x.grupo)
    return c.jobs.run('albums', T.buscandoListas, async (h) => check().run((p) => h.update(aPanel(p)), h.cancelled, { grupos }),
      (r) => T.revisados(r.looked, r.found, r.errors), servicios('albums', c))
  })
  pedido('ordenar:discosAnotar', (_e, keys?: string[]) => anotarAlOrdenar(c.lib.db, check(), c.wanted, Array.isArray(keys) ? keys : undefined))
  pedido('ordenar:discoNo', (_e, key: string) => { check().choose(String(key), 'ignorar') })

  // ---- tapas ----
  const nuevas = () => new Covers(c.lib.db, c.changes, (id) => c.lib.trackPath(id), check(), { ua, ffmpeg: c.ffmpeg })
  // lo encontrado la última vez sale de la base (core/covers-guardadas.ts): salís, volvés o cerrás PAILA, y sigue ahí, al día
  pedido('covers:last', () => {
    if (!covers) { const g = tapasGuardadas(c.lib.db); if (!g) return null; covers = nuevas(); covers.last = g.props; covers.sides = g.sides; coversAt = g.at }
    return tapasAlDia(c.lib.db, covers.last, coversAt, c.changes.covers)
  })
  const buscarTapas = () => {
    const cv = nuevas(), desde = new Date().toISOString()
    // lee los archivos un rato: lo que mueve archivos espera a que termine (core/oplock.ts, choques del 27/10: C7)
    return c.jobs.run('covers', T.buscandoTapas, (h) => c.lib.ops.read(T.buscandoTapas, async () => { const r = await cv.scan((p) => h.update(aPanel(p)), h.cancelled); covers = cv; coversAt = desde; return r }, h),
      (r) => T.tapasNuevas(r.filter((p) => p.proposed).length, r.length), servicios('covers', c))
  }
  pedido('covers:scan', () => buscarTapas())
  // Ordenar, con el OK de internet: busca y suma las tapas nuevas (las que esta pantalla trae tildadas)
  c.internet = { ...c.internet, tapas: async () => { const r = await buscarTapas(); return r && covers ? covers.stage(r.filter((p) => p.proposed && !p.staged && !p.puesta).map((p) => p.key)) : null } }
  pedido('covers:stage', (_e, keys: string[], modos?: Record<string, ModoTapa>) => {
    if (!covers) { const g = tapasGuardadas(c.lib.db); if (!g) throw new Error(T.primeroTapas); covers = nuevas(); covers.last = g.props; covers.sides = g.sides; coversAt = g.at }
    const r = covers.stage(keys, modos)
    sumadoAMano(c.lib.db, { cambios: covers.armados }) // las elegiste en Discos y tapas: no son de las que Ordenar suma sola
    return r
  })

  // ---- volumen parejo ----
  pedido('gain:last', () => plan)
  pedido('gain:plan', () => c.jobs.run('gain', T.calculando, (h) => c.lib.ops.read(T.calculando, async () => {
    planAt = new Date().toISOString()
    plan = await gainPlan(c.lib.db, (id) => c.lib.trackPath(id), { readCurrent: true, onProgress: (p) => h.update(p), isCancelled: h.cancelled })
    return plan
  }, h), (p) => T.listos(p.ready)))
  pedido('gain:stage', (_e, onlyWrong?: boolean) => {
    if (!plan) throw new Error(T.primeroVolumen)
    const wrong = new Set(plan.albums.flatMap((a) => a.tracks).filter((t) => t.wrong != null).map((t) => t.id))
    // lo reemplazado (o convertido) después de calcular ya es otro audio: su volumen no vale (choques del 27/10, C6)
    const gone = replacedSince(c.lib.db, planAt)
    const items = gainChanges(plan).filter((c) => (!onlyWrong || wrong.has(c.id)) && !gone.has(c.id))
    c.changes.stageMany(items)
    sumadoAMano(c.lib.db, { cambios: c.changes.armados }) // lo pediste vos en Volumen parejo: va en la barra de arriba
    return items.length
  })
}

/** Respuesta del protocolo paila://tapa/<huella>: una tapa guardada por PAILA (nunca una ruta de afuera). */
export function coverResponse(req: Request, c: Pick<Ctx, 'changes'>): Response {
  const sha = new URL(req.url).pathname.replace(/^\//, '')
  const bytes = c.changes.covers.get(sha)
  if (!bytes) return new Response(T.sinTapa, { status: 404 })
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': bytes[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Cache-Control': 'max-age=31536000' } })
}
