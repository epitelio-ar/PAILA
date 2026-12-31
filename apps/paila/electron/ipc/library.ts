// IPC de la biblioteca: carpetas, escaneo, tabla de temas, análisis, reproductor.
import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, shell } from 'electron'
import { pedido } from '../pedidos'
import type { PedidoPagina } from '@paila/shared/discos'
import { TRACK_FIELDS, type AppState, type CollectionKind, type Intensity, type TrackExtras } from '@paila/shared/types'
import { BIG_LIBRARY, type TableQuery } from '@paila/shared/tableview'
import { DJ_TOOLS_OFFERED, DJ_TOOLS_SETTING, LEGACY_USE_PROFILE, USE_PROFILE_ASKED, djOfferReasons, resolveDjTools } from '@paila/shared/profile'
import { djSignals } from '@paila/core/djsignals'
import { collectionStats } from '@paila/core/colstats'
import { albumQueue, noSuenan } from '@paila/core/playerqueue'
import { sumaTemas } from '@paila/core/suma-temas'
import { recentAlbums } from '@paila/core/inicio'
import { analyzeFolder } from '@paila/core/collections'
import { dudasAlMirar } from '@paila/core/carpetas-recien'
import { vinylOf } from '@paila/core/tidy'
import { artistCountry, countryName } from '@paila/core/artistcountry'
import { OnlineCache } from '@paila/core/online/http'
import { labelOf, serialOf } from '@paila/core/volumes'
import { audioUrl, miniatura, spectrogram, waveform } from '../media'
import type { Ctx } from '../context'
import { fueraDeLaPrueba } from '@paila/core/prueba'
import { carpetaDe } from '@paila/shared/appdata'
import { fraseDe } from '@paila/core/causas'
import { textos } from '@paila/shared/idioma'

const T = textos({
  sinFfmpeg: { es: 'No se encontró ffmpeg/ffprobe. Reinstalá PAILA.', en: "Couldn't find ffmpeg/ffprobe. Reinstall PAILA." },
  noCrea: { es: (p: string, m: string) => `No se pudo crear la carpeta ${p}: ${m}. Elegí una carpeta con el botón de arriba.`, en: (p: string, m: string) => `Couldn't create the folder ${p}: ${m}. Choose a folder with the button above.` },
  elegiCarpeta: { es: 'Elegí la carpeta de tu música', en: 'Choose your music folder' },
  soloPrueba: { es: 'En la prueba se usa solo la música de la prueba: esa carpeta queda afuera.', en: 'In the test only the test music is used: that folder stays out.' },
  ocupada: { es: (what: string) => `No se puede escanear ahora: PAILA está ${what}. Esperá a que termine.`, en: (what: string) => `Can't scan right now: PAILA is ${what}. Wait for it to finish.` },
})

export function registerLibrary(c: Ctx) {
  const { lib } = c
  const state = (): AppState => ({
    roots: lib.roots(),
    scan: lib.status,
    tools: { ffprobe: c.ffprobe, ffmpeg: c.ffmpeg, error: c.ffprobe && c.ffmpeg ? null : T.sinFfmpeg },
    trackCount: lib.trackCount(),
  })

  pedido('state', () => state())
  pedido('pickFolder', async () => {
    const r = await dialog.showOpenDialog(c.win()!, { title: T.elegiCarpeta, properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  // Música\PAILA y no Música entera: NAPIA baja en Música\NAPIA, y lo que llega no puede estar ya adentro de la biblioteca (la
  // Bandeja lo compararía consigo mismo). En la prueba con personas, adentro de la suya: la de verdad queda afuera.
  pedido('carpetaNueva', () => {
    const p = process.env.PAILA_PRUEBA ? path.join(process.env.PAILA_PRUEBA, 'Música') : path.join(carpetaDe(app, 'music'), 'PAILA')
    try { fs.mkdirSync(p, { recursive: true }) } catch (e) { throw new Error(T.noCrea(p, fraseDe(e)), { cause: e }) }
    return p
  })
  pedido('analyzeFolder', async (_e, p: string) => {
    const [res, label] = await Promise.all([analyzeFolder(p), labelOf(p)])
    const inside = (r: string) => { const x = path.relative(path.resolve(p), path.resolve(r)); return !!x && !x.startsWith('..') && !path.isAbsolute(x) }
    const joins = lib.roots().filter((r) => r.available && inside(r.path)).map((r) => r.path)
    return { path: p, volumeLabel: label, volumeSerial: serialOf(p), ...res, dudas: dudasAlMirar(lib, p, res.dudas), joins }
  })
  pedido('addRoot', (_e, p: string, rules: { rel: string; kind: CollectionKind }[]) => {
    if (fueraDeLaPrueba(process.env.PAILA_PRUEBA, p)) throw new Error(T.soloPrueba)
    return lib.addRoot(p, rules)
  })
  pedido('removeRoot', (_e, id: number) => lib.removeRoot(id))
  pedido('setRule', (_e, id: number, rel: string, kind: CollectionKind) => lib.setRule(id, rel, kind))
  // Biblioteca chica: todos los temas a la interfaz (filtra y ordena ella). Grande: los temas quedan en el hilo de la tabla
  // y la interfaz pide el orden y las filas que se ven (ver core/tableindex.ts).
  pedido('tracks', async () => {
    if (lib.tableCount() < BIG_LIBRARY) { void c.table.close(); return { fields: TRACK_FIELDS, rows: lib.tracks() } }
    return { fields: TRACK_FIELDS, rows: null, big: await c.table.load() }
  })
  pedido('table:query', (_e, q: TableQuery, from: number) => c.table.query(q, from))
  pedido('table:rows', (_e, ids: number[]) => c.table.rows(ids))
  pedido('temas:suma', (_e, ids: number[]) => sumaTemas(lib.db, ids))
  pedido('table:discos', () => c.table.discos())
  pedido('table:artistas', () => c.table.artistas())
  pedido('table:pagina', (_e, p: PedidoPagina) => c.table.pagina(p))

  pedido('scan:start', async () => {
    // antes de mirar los discos: si volvió uno con algo a medias, se termina primero (así el escaneo no lo ve a medio mover)
    await c.recoveryCheck()
    // si otra operación tiene el candado, se avisa en vez de no hacer nada
    if (lib.ops.busy) return T.ocupada(lib.ops.busy)
    void c.scanThenAnalyze({ solo: false }) // lo pidió la persona: analiza al ritmo elegido aunque el análisis solo esté apagado
    return null
  })
  pedido('scan:pause', () => lib.pause())
  pedido('scan:resume', () => lib.resume())
  pedido('scan:cancel', () => lib.stop())

  pedido('jobs:list', () => c.jobs.list())
  pedido('jobs:cancel', (_e, kind: string) => c.jobs.cancelRequest(kind))
  pedido('jobs:dismiss', (_e, kind: string) => c.jobs.dismiss(kind))
  pedido('reveal', (_e, id: number) => { const p = lib.trackPath(id); if (p) shell.showItemInFolder(p) })
  pedido('analysis', (_e, id: number) => lib.getAnalysis(id))
  pedido('track:extras', (_e, id: number): TrackExtras => {
    const side = vinylOf(lib.db, id)
    const artist = (lib.db.prepare('SELECT artist FROM files WHERE id = ?').get(id) as { artist: string | null } | undefined)?.artist
    const code = artist?.trim() ? artistCountry(new OnlineCache(lib.db), artist) : null
    return { vinyl: side === undefined ? null : { side }, country: code ? countryName(code) : null }
  })
  pedido('insights', () => lib.insights())
  // "Herramientas para DJ y producción": apagadas de fábrica; quien había elegido DJ o producción las tiene prendidas (se pasa una vez)
  const djToolsNow = () => resolveDjTools(c.setting(DJ_TOOLS_SETTING), c.setting(LEGACY_USE_PROFILE), c.setting(USE_PROFILE_ASKED))
  // la segunda pasada (confirmar BPM y tono) corre solo con las herramientas para DJ: a quien no pincha no le sirve (el autor, 05/12)
  lib.conPrecisa = djToolsNow
  pedido('profile:get', () => {
    const on = djToolsNow()
    if (c.setting(DJ_TOOLS_SETTING) == null) c.setSetting(DJ_TOOLS_SETTING, on ? '1' : '0')
    return on
  })
  pedido('profile:set', (_e, on: boolean) => {
    c.setSetting(DJ_TOOLS_SETTING, on ? '1' : '0')
    if (!c.setting(DJ_TOOLS_OFFERED)) c.setSetting(DJ_TOOLS_OFFERED, new Date().toISOString()) // si lo decidió a mano, no se le ofrece
    return on
  })
  // se ofrece una sola vez, si están apagadas y parece que pincha
  pedido('profile:offer', () => {
    if (c.setting(DJ_TOOLS_OFFERED) || djToolsNow()) return null
    const why = djOfferReasons(djSignals(lib.db))
    return why.length ? why : null
  })
  pedido('profile:offered', () => { c.setSetting(DJ_TOOLS_OFFERED, new Date().toISOString()) })
  pedido('player:tracks', (_e, ids: number[]) => ids.slice(0, 500).flatMap((id) => lib.tracks(id)))
  pedido('player:album', (_e, id: number) => albumQueue(lib.db, id))
  pedido('player:no-suenan', () => noSuenan(lib.db))
  pedido('stats:collection', () => collectionStats(lib.db))
  pedido('intensity:get', () => c.intensity.info())
  pedido('intensity:set', (_e, m: Intensity) => c.intensity.set(m))
  pedido('spectrogram', async (_e, id: number) => {
    const f = lib.trackFile(id)
    if (!f) return null
    const dur = (lib.db.prepare('SELECT duration FROM files WHERE id = ?').get(id) as { duration: number | null } | undefined)?.duration
    try { return await spectrogram(c.ffmpeg, path.join(c.userData, 'espectro'), id, f, false, dur) } catch { return null }
  })
  pedido('home:recentAlbums', (_e, limit: number) => recentAlbums(lib.db, limit))
  pedido('cover:thumb', async (_e, id: number, soloAdentro?: boolean) => {
    const f = lib.trackFile(id)
    if (!f) return null
    try { return await miniatura(c.ffmpeg, path.join(c.userData, 'tapas'), lib.db, id, f, soloAdentro) } catch { return undefined }
  })
  pedido('waveform', async (_e, id: number) => {
    const f = lib.trackFile(id)
    if (!f) return null
    try { return await waveform(c.ffmpeg, path.join(c.userData, 'onda'), id, f) } catch { return null }
  })
  pedido('audioUrl', (_e, id: number) => audioUrl(lib, id, c.candidates))
}
