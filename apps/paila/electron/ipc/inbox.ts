// IPC de la Bandeja vigilada y «Mejorar calidad» por tema (hasta el 09/12, «Faltan o suenan mal»). La vigilancia corre acá, en el proceso principal: sigue
// con la ventana minimizada o en otra pantalla, y avisa con una notificación de Windows cuando llega algo para reemplazar.
import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow, Notification, app, dialog, shell } from 'electron'
import { pedido } from '../pedidos'
import { appDataDe, carpetaDe } from '@paila/shared/appdata'
import { describeCandidate } from '@paila/core/replace'
import { WorkerPool } from '@paila/core/analysis/pool'
import { InboxFlow, autoBatch } from '@paila/core/inboxflow'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { alMudarBandeja } from '@paila/core/llegada'
import { CLAVE_CRITERIOS, criteriosGuardados } from '@paila/core/por-mejorar'
import { notaDesde } from '@paila/core/nota-desde'
import { TidyNamesRunner } from '@paila/core/tidyserver'
import { HuellasHilo } from '@paila/core/huellas-hilo'
import { matchByPrint } from '@paila/core/printmatch'
import { bandejaCubre, bandejaTapaRaiz, crearBandeja, datosDeNapia, napiaFolder, napiaJsonCandidates } from '@paila/core/sockseek/paila'
import { abrirNapia } from '../abrirnapia'
import { listaParaMejorar } from '@paila/core/wanted-napia'
import { discosQueFaltan } from '@paila/core/faltan-grupos'
import { guardarLista } from '@paila/core/guardar-lista'
import { anotarLoQueFalta, sinLoQueYaNoFalta } from '@paila/core/lo-que-falta'
import { napiaCsv } from '@paila/core/listexport'
import { marcarLoQueNoVa } from '@paila/core/no-se-manda'
import { listFileName } from '@paila/core/sockseek/args'
import { SIGUE_NAPIA, carpetasDe, quedoDe, vigilarNapia } from '../enlacenapia'
import { registerSonido } from './sonido'
import { registerRastro } from './rastro'
import { registerMejorar } from './mejorar'
import { fueraDeLaPrueba } from '@paila/core/prueba'
import { reglasGuardadas } from '@paila/core/tidy-reglas'
import type { InboxAddPlan, InboxPlan, InboxWatchState, TidyRule, WantedCriteria, WantedQue } from '@paila/shared/types'
import type { Ctx } from '../context'
import type { NapiaList } from '@paila/shared/napia'
import { cant, idioma, textos } from '@paila/shared/idioma'

/**
 * Lo que se ve: la notificación de Windows, la ventana de elegir carpeta, la tarea de reemplazar. NO se traducen los nombres
 * de archivos y carpetas ("Mejorar calidad <día>", "PAILA - para conseguir.csv", «no-sirvió»).
 */
const T = textos({
  sinTema: { es: 'Falta el nombre del tema.', en: 'The track name is missing.' },
  soloPrueba: { es: 'En la prueba, la Bandeja va dentro de la carpeta de la prueba: esa queda afuera.', en: 'In the test, the Inbox goes inside the test folder: that one stays out.' },
  tapaMusica: {
    es: 'La Bandeja no se vigila: su carpeta es la de tu música (o la contiene), y revisaría todos tus temas como si fueran nuevos. Elegí la carpeta donde bajás los temas nuevos (por ejemplo, la de NAPIA) con «Cambiar carpeta vigilada».',
    en: "The Inbox isn't being watched: its folder is your music folder (or contains it), so it would check all your tracks as if they were new. Pick the folder where new tracks get downloaded (for example, NAPIA's) with \"Change watched folder\".",
  },
  eligeMusica: {
    es: 'Esa carpeta es la de tu música (o la contiene): la Bandeja revisaría todos tus temas como nuevos. Elegí la carpeta donde bajás los temas nuevos.',
    en: 'That folder is your music folder (or contains it): the Inbox would check all your tracks as new. Pick the folder where new tracks get downloaded.',
  },
  reemplazadosSolos: {
    es: (n: number) => `${n} reemplazado${n > 1 ? 's' : ''} solo${n > 1 ? 's' : ''}`,
    en: (n: number) => `${n} replaced on ${n > 1 ? 'their' : 'its'} own`,
  },
  listos: { es: (n: number) => `${n} listo${n > 1 ? 's' : ''} para reemplazar`, en: (n: number) => `${n} ready to replace` },
  faltaban: { es: (n: number) => `${n} que te faltaba${n > 1 ? 'n' : ''}`, en: (n: number) => `${n} you were missing` },
  titulo: { es: 'PAILA · Bandeja', en: 'PAILA · Inbox' },
  llegaron: { es: (p: string) => `Llegaron temas: ${p}. Miralos en la Bandeja.`, en: (p: string) => `Tracks arrived: ${p}. Have a look in the Inbox.` },
  elegiCarpeta: { es: 'Elegí la carpeta de descargas a vigilar', en: 'Choose the downloads folder to watch' },
  sinBandeja: { es: 'No hay carpeta de Bandeja', en: "There's no Inbox folder" },
  reemplazando: { es: 'Reemplazando con lo de la Bandeja', en: 'Replacing with what came into the Inbox' },
  hecho: {
    es: (rep: number, rej: number, fail: number) => `${cant(rep, 'reemplazado', 'reemplazados')}${rej ? `, ${rej} a «no-sirvió»` : ''}${fail ? `, ${cant(fail, 'no se pudo', 'no se pudieron')}` : ''}`,
    en: (rep: number, rej: number, fail: number) => `${cant(rep, 'replaced', 'replaced')}${rej ? `, ${rej} to «no-sirvió»` : ''}${fail ? `, ${fail} couldn't be done` : ''}`,
  },
})

const CRITERIA_SETTING = CLAVE_CRITERIOS
const AUTO_SETTING = 'inbox.auto'
/** El worker de análisis de la Bandeja se cierra solo si no se usa en este tiempo. */
const POOL_IDLE_MS = 60_000

export function registerInbox(c: Ctx) {
  const { lib, inbox, wanted, replacer } = c
  // comparar por la huella, en un hilo aparte (core/huellas-hilo.ts); si el hilo falla, acá como antes
  const huellas = new HuellasHilo(path.join(__dirname, 'huellas-worker.js'), path.join(c.userData, 'paila.db'))
  inbox.porHuella = (p, o) => huellas.buscar(p, o).catch(() => matchByPrint(lib.db, p, o))
  const rules = (): TidyRule[] => reglasGuardadas((k) => c.setting(k))
  // las casillas guardadas, con desde qué nota cuenta como mala: esa es una sola para toda la app (core/nota-desde.ts)
  const conNota = (x: WantedCriteria): WantedCriteria => ({ ...x, desde: notaDesde(lib.db) })
  const criteria = (): WantedCriteria => criteriosGuardados(lib.db) // las mismas que cuenta el estado (core/por-mejorar.ts)
  const raices = () => lib.roots().map((r) => r.path)
  // El único lugar que cambia la Bandeja (elegida a mano, la de NAPIA, la que sigue a NAPIA): se guarda en core/llegada.ts, la
  // anterior queda entre las carpetas de llegada conocidas y, si estaba adentro de tu música, se escanea: lo que esperaba ahí ya
  // no lo vigila nadie, y sin eso quedaba sin verse hasta el próximo escaneo. `sigueNapia`: la aceptó de NAPIA o la sigue; elegida
  // a mano deja de seguirla (lo que elige la persona manda: antes volvía sola a la de NAPIA a los segundos)
  const cambiar = (d: string, sigueNapia = false) => { const era = c.setting('inbox_dir'); if (inbox.llegadas.elegir(d, lib.roots())) c.pedirEscaneo(undefined, era); c.setSetting(SIGUE_NAPIA, sigueNapia ? '1' : '0'); restart() }
  /** La Bandeja abarca una carpeta de la biblioteca: no se vigila (se recalcula en restart, al elegir otra carpeta o al abrir). */
  let tapada = false
  const folder = () => { const d = c.setting('inbox_dir'); return d && !tapada && fs.existsSync(d) ? d : null }
  const auto = () => c.setting(AUTO_SETTING) === '1'

  // un worker para analizar la calidad de lo que llega (se cierra solo cuando no hay nada que revisar)
  let pool: WorkerPool | null = null
  let poolTimer: ReturnType<typeof setTimeout> | null = null
  const describe = async (file: string) => {
    if (poolTimer) clearTimeout(poolTimer)
    pool ??= new WorkerPool(path.join(__dirname, 'analysis-worker.js'), 1)
    try { return await describeCandidate(pool, c.ffprobe, c.ffmpeg, file) } finally {
      poolTimer = setTimeout(() => { void pool?.close(); pool = null }, POOL_IDLE_MS)
    }
  }
  const flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe: c.ffprobe, describe, inRekordbox: (ids) => [...c.rekordbox.exportedIds(ids)] })

  let processed = 0
  /** Cuántos reemplazó solo el modo automático desde que se abrió PAILA. */
  let autoHechos = 0
  const state = (): InboxWatchState => ({
    folder: c.setting('inbox_dir'), watching: watcher.watching, queue: watcher.enEspera, current: watcher.current, lastFullScan: watcher.lastFullScan, auto: auto(), error: tapada ? T.tapaMusica : watcher.error, dejado: !tapada && watcher.dejado, processed, autoHechos,
    porRevisar: watcher.porRevisar().filter((p) => { try { return !inbox.ignored(p) } catch { return false } }) }) // sin lo ignorado
  let pushTimer: ReturnType<typeof setTimeout> | null = null
  const push = () => { if (!pushTimer) pushTimer = setTimeout(() => { pushTimer = null; c.send('inbox:update', state()) }, 300) }

  // notificación de Windows si la ventana no está a la vista (se juntan las de unos segundos)
  const news = { done: 0, ready: 0, missing: 0 }
  let notifyTimer: ReturnType<typeof setTimeout> | null = null
  const notify = (what: keyof typeof news) => {
    const w = c.win()
    if (!Notification.isSupported() || (w && w.isVisible() && w.isFocused() && !w.isMinimized())) return
    news[what]++
    notifyTimer ??= setTimeout(() => {
      notifyTimer = null
      const { done, ready, missing } = news
      news.done = news.ready = news.missing = 0
      const parts = [done ? T.reemplazadosSolos(done) : '', ready ? T.listos(ready) : '', missing ? T.faltaban(missing) : ''].filter(Boolean)
      const n = new Notification({ title: T.titulo, body: T.llegaron(parts.join(', ')) })
      n.on('click', () => { const win = c.win() ?? BrowserWindow.getAllWindows()[0]; win?.show(); win?.focus() })
      n.show()
    }, 5000)
  }

  const handle = async (file: string) => {
    // un tema de tu música que está en la carpeta vigilada (NAPIA adentro de tu música) no es una llegada: se saltea sin avisar
    const r = await flow.revisar(file)
    if (!r) { push(); return }
    processed++
    const dir = folder()
    // modo automático (apagado de fábrica): solo con confianza (core/inboxflow.ts, autoItem); lo del día, una tanda del Historial
    const item = auto() && dir ? flow.autoItem(dir, file) : null
    if (item) {
      try {
        const done = await c.withPaused(() => flow.apply(dir!, { replace: [item], reject: [], rekordbox: 0 }, {}, autoBatch()))
        if (done.replaced) { autoHechos += done.replaced; notify('done'); push(); return }
      } catch { /* el candado estaba tomado: queda para "Reemplazar todos" (o para la próxima revisión) */ }
    }
    if (r.decision === 'reemplazar') notify('ready')
    if (r.decision === 'falta') notify('missing')
    push()
  }
  const watcher = new InboxWatcher({ handle, list: (p) => inbox.expand(p), canWork: () => !lib.ops.busy, onState: push })
  const restart = () => {
    // primero al día: si el disco de tu música cambió de letra, la Bandeja que está adentro lo sigue
    try { tapada = bandejaTapaRaiz(inbox.llegadas.alDia(lib.roots()), raices()) } catch { tapada = false }
    const d = folder(); if (d) watcher.start(d); else watcher.stop(); push()
  }
  restart()
  alMudarBandeja(lib.db, () => setImmediate(restart)) // el escaneo notó que el disco cambió de letra: se vigila la carpeta de ahora, no la vieja

  // ---- bandeja ----
  pedido('inbox:pick', async () => {
    const r = await dialog.showOpenDialog(c.win()!, { title: T.elegiCarpeta, properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    if (fueraDeLaPrueba(process.env.PAILA_PRUEBA, r.filePaths[0])) throw new Error(T.soloPrueba)
    if (bandejaTapaRaiz(r.filePaths[0], raices())) throw new Error(T.eligeMusica)
    cambiar(r.filePaths[0])
    return r.filePaths[0]
  })
  const jsonDeNapia = () => napiaJsonCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, datosDeNapia(process.env)) // una PAILA de prueba mira a la NAPIA que ella abre (abrirnapia.ts), no a la de verdad
  // la carpeta de NAPIA, para ofrecerla como Bandeja (solo si la Bandeja todavía no la cubre)
  const napia = () => napiaFolder(jsonDeNapia())
  pedido('inbox:napia', () => { const n = napia(); return n && !bandejaTapaRaiz(n, raices()) && (tapada || !bandejaCubre(c.setting('inbox_dir'), n)) ? n : null })
  pedido('inbox:useNapia', () => {
    const n = napia()
    if (!n || bandejaTapaRaiz(n, raices()) || !crearBandeja(process.env, n)) return null
    cambiar(n, true)
    return n
  })
  // Sonido, una sola historia (ipc/sonido.ts): el estado de NAPIA arriba, mandarle lo que falta y lo que llega al Aplicar único
  const discosFaltan = async () => discosQueFaltan(lib.db, await c.discosSegunInternetLuego?.())
  const resultados = () => { const d = folder(); return d ? c.inboxAdd.siguenAhi(flow.results(d).filter((r) => { try { return !inbox.ignored(r.path) } catch { return false } })) : [] }
  const quedo = quedoDe({ db: lib.db, vista: () => inbox.llegadas.conCarpetas(), setting: (k) => c.setting(k), escaneo: c.escaneo })
  const sonido = registerSonido(c, { quedo, dondeBaja: () => { const n = napia(); return n ? inbox.llegadas.destino(n) : null }, flow, carpeta: folder, bandeja: state, resultados, pasan: (rs) => c.inboxAdd.plan(rs, folder()).items.length, discosFaltan, wanted: () => wanted.list(criteria(), rules()),
    lista: async (que) => { const l = await listaParaNapia(false, null, que === 'calidadAfuera' ? 'calidad' : que, que === 'calidadAfuera' ? 'mejorar calidad (a mano)' : undefined, que === 'calidadAfuera'); return l && { path: l.path, count: l.count, bandeja: l.bandeja } } })
  // el enlace con NAPIA: su bajada en la barra de trabajos, la Bandeja que sigue su carpeta y lo que no consiguió (enlacenapia.ts)
  const dejar = vigilarNapia({ jobs: c.jobs, db: lib.db, carpetasNapia: () => carpetasDe(jsonDeNapia()),
    setting: (k) => c.setting(k), setSetting: (k, v) => c.setSetting(k, v), raices: () => lib.roots().map((r) => r.path), alMirar: (e) => sonido.enlace(e),
    cambiarBandeja: (d) => { if (crearBandeja(process.env, d)) cambiar(d, true) }, cambioLista: () => c.send('want:limpios', false),
    quedo, conocer: (d) => inbox.llegadas.conocer(d, lib.roots()), pedirEscaneo: (d) => c.pedirEscaneo(undefined, d),
    ir: (pantalla) => c.send('inbox:ir', pantalla) })
  app.once('will-quit', dejar)
  // «¿Dónde quedó cada tema?» (Sonido) y lo que volvió a faltar (ipc/rastro.ts)
  const datosNapia = () => carpetasDe(jsonDeNapia())
  registerRastro(c, { carpetasNapia: datosNapia, cambioLista: () => c.send('want:limpios', false),
    bandejas: () => [c.setting('inbox_dir'), napia()].filter((x): x is string => !!x) })
  // `vigilar`: va a bajar música para esta biblioteca (el Inicio sin temas): si no, lo bajado queda en NAPIA y acá no aparece nada
  pedido('napia:traer', (_e, vigilar?: boolean) => { if (vigilar) vigilarNapiaSiHaceFalta(); return abrirNapia() })
  // "Buscar mejor copia con NAPIA" desde un tema o una selección: esos temas, con la copia que ya tenés, como una lista aparte
  pedido('napia:mejorar', async (_e, ids: number[]) => {
    const text = listaParaMejorar(lib.db, ids)
    if (!text.trim()) return 0
    await abrirNapia([archivoParaNapia('mejorar estos temas', text)])
    return text.trim().split(/\r?\n/).length - 1
  })
  pedido('inbox:state', () => state())
  pedido('inbox:results', () => resultados())
  pedido('inbox:rescan', async () => { inbox.probarZipsDeNuevo(); await watcher.rescan(); return state() })
  pedido('inbox:recheck', async (_e, p: string) => { const r = await flow.revisar(p, { force: true }); push(); return r }) // null: es un tema de tu música, no una falla
  // al prenderlo, lo que ya estaba esperando también se mira (sin esperar la revisión de cada 3 minutos)
  pedido('inbox:auto', (_e, on: boolean) => { c.setSetting(AUTO_SETTING, on ? '1' : '0'); if (on) void watcher.rescan(); push(); return on })
  pedido('inbox:plan', () => { const d = folder(); return d ? flow.plan(d) : { replace: [], reject: [], rekordbox: 0 } })
  pedido('inbox:apply', (_e, plan: InboxPlan) => {
    const d = folder()
    if (!d) throw new Error(T.sinBandeja)
    return c.jobs.run('inbox', T.reemplazando,
      (h) => c.withPaused(() => flow.apply(d, plan, { progress: (done, total, current) => h.update({ done, total, current }), cancelled: h.cancelled }), h),
      (r) => T.hecho(r.replaced, r.rejected, r.failed.length))
      .finally(push)
  })
  // "Pasar a tu Música": lo que llegó y no tenías (core/inboxadd.ts). Mueve archivos: candado y análisis en pausa; después
  // escanea (así aparecen en la biblioteca) y analiza. El escaneo se pide: con un análisis corriendo no arrancaba y se perdía.
  pedido('inbox:addPlan', (_e, solo?: string[]) => { return c.inboxAdd.plan(resultados(), folder(), solo) })
  pedido('inbox:addApply', async (_e, plan: InboxAddPlan, chosen: string[], lista?: string) => { // lista: la playlist de lo que pasó
    // con la Bandeja elegida, también saca los ZIP que quedaron sin temas (core/inboxflow.ts, addToMusic)
    const r = await c.withPaused(() => { const d = folder(); return d ? flow.addToMusic(d, c.inboxAdd, plan, chosen) : c.inboxAdd.apply(plan, chosen) })
    push()
    if (r.added) c.pedirEscaneo(lista?.trim() ? { tanda: r.batch, lista } : undefined, r.folder) // la playlist se arma con ese escaneo entero (main.ts)
    return r
  })
  pedido('inbox:reveal', (_e, p: string) => shell.showItemInFolder(p))
  pedido('inbox:inspect', (_e, paths: string[]) => { inbox.probarZipsDeNuevo(); return inbox.inspect(paths, { includeIgnored: true }) })
  pedido('inbox:ignore', (_e, p: string) => inbox.ignore(p))

  // ---- mejorar calidad (por tema) ----
  // los nombres limpios ("Arreglar nombres", una pasada por toda la Música) en un hilo aparte: la lista sale enseguida con los
  // nombres de los tags y la pantalla la vuelve a pedir cuando llega el aviso (usabilidad, 2.ª tanda, P1)
  const nombres = new TidyNamesRunner(path.join(__dirname, 'tidy-worker.js'))
  wanted.limpios.enHilo((r) => nombres.run({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), rules: r, nombres: true }), (l) => c.send('want:limpios', l))
  pedido('want:criteria', () => criteria())
  registerMejorar(c, { criteria, rules }) // la nota mala, el estado de cada tema y exportar (ipc/mejorar.ts)
  // los nombres oficiales, en el hilo: armarlos acá trababa 2,6 s al entrar a Mejorar calidad (14/12)
  pedido('want:list', async (_e, crit?: WantedCriteria, playlistId?: number | null) => {
    await wanted.official?.alDia?.()
    if (crit) {
      const { desde: _, ...casillas } = crit, nuevas = JSON.stringify(casillas)
      // cambian lo que cuenta el estado (el botón del Inicio): que la ventana lo pida de nuevo
      if (nuevas !== c.setting(CRITERIA_SETTING)) { c.setSetting(CRITERIA_SETTING, nuevas); c.send('estado:cambio', null) }
    }
    return marcarLoQueNoVa(lib.db, sinLoQueYaNoFalta(wanted.list(crit ? conNota(crit) : criteria(), rules(), playlistId), await discosFaltan()))
  })
  // "Bajar con NAPIA": la misma lista para sockseek, en los datos de PAILA, y NAPIA abierta con ella (si ya estaba abierta,
  // la recibe y la carga). Siempre el mismo archivo: NAPIA guarda en "Música\NAPIA\PAILA - para conseguir" y, la próxima
  // vez, lo que ya bajó lo saltea. Lleva la nota de cada copia que tenés: NAPIA se queda solo con una claramente mejor.
  // Sonido (ipc/sonido.ts) manda la misma lista, pero NAPIA la baja sola (--bajar)
  // `nombre`: lo que le falta a una lista traída ("de Fiesta te faltan 8", en «Lista»): en NAPIA es la lista "PAILA - Fiesta"
  pedido('want:napia', async (_e, onlyNew: boolean, playlistId?: number | null, que: WantedQue = 'todo', nombre?: string) => {
    const l = await listaParaNapia(onlyNew, playlistId, que, nombre)
    if (l) await abrirNapia([l.path])
    return l
  })
  // lo que le falta a un disco que pediste completar ("de Signos te faltan 3 temas", en «Lista»): la lista "PAILA - Soda Stereo - Signos"
  pedido('faltan:discoANapia', async (_e, clave: string) => {
    const g = (await discosFaltan()).find((x) => x.clave === clave)
    if (!g?.temas.length) return null
    const file = archivoParaNapia(`${g.artista ? `${g.artista} - ` : ''}${g.nombre}`, napiaCsv(g.temas))
    const bandeja = vigilarNapiaSiHaceFalta()
    await abrirNapia([file])
    return { count: g.temas.length, bandeja }
  })
  // la caja de «Lista»: "Bajar con NAPIA" un tema (el mejor resultado o lo escrito tal cual), con su artista y título (PAILA no baja)
  pedido('buscar:temaConNapia', async (_e, x: { artist: string; title: string }) => {
    const artist = String(x.artist ?? '').trim(), title = String(x.title ?? '').trim()
    if (!title) throw new Error(T.sinTema)
    const file = archivoParaNapia(artist ? `${artist} - ${title}` : title, napiaCsv([{ artist, title, album: null, duration: null }]))
    const bandeja = vigilarNapiaSiHaceFalta()
    await abrirNapia([file])
    return { bandeja }
  })
  // artista entero, por discos (la caja de «Lista»): lo que falta de cada disco elegido, en una lista con el disco de cada tema
  pedido('buscar:discosConNapia', async (_e, artista: string, listas: NapiaList[]) => {
    const temas = (Array.isArray(listas) ? listas : []).flatMap((l) => l.tracks ?? []).filter((t) => t?.title)
    if (!temas.length) throw new Error(T.sinTema)
    const file = archivoParaNapia(`${String(artista).trim()} (discos)`, napiaCsv(temas.map((t) => ({ artist: t.artist, title: t.title, album: t.album, duration: t.duration }))))
    const bandeja = vigilarNapiaSiHaceFalta()
    await abrirNapia([file])
    return { count: temas.length, bandeja }
  })
  /** La lista para NAPIA, en los datos de PAILA: "PAILA - <nombre>.csv" (el nombre de su carpeta en NAPIA). */
  function archivoParaNapia(nombre: string, texto: string) {
    const file = path.join(app.getPath('userData'), 'napia', `PAILA - ${listFileName(nombre)}.csv`)
    guardarLista(file, texto, { carpeta: true })
    return file
  }
  // si la Bandeja todavía no vigila ninguna carpeta, vigila la de NAPIA: si no, lo bajado se queda ahí y nunca llega a la
  // Música (prueba con personas, 31/10). Solo mira: lo que llega igual pasa por "Pasar a tu Música" o, si es mejor, por Sonido.
  function vigilarNapiaSiHaceFalta(): string | null {
    const deNapia = napia()
    if (folder() || (deNapia && bandejaTapaRaiz(deNapia, raices()))) return null
    const bandeja = deNapia ?? (process.env.PAILA_PRUEBA ? path.join(process.env.PAILA_PRUEBA, 'Descargas NAPIA') : path.join(carpetaDe(app, 'music'), 'NAPIA'))
    if (!crearBandeja(process.env, bandeja)) return null
    cambiar(bandeja, true)
    return bandeja
  }
  async function listaParaNapia(onlyNew: boolean, playlistId: number | null | undefined, que: WantedQue, nombre?: string, aMano = false) {
    await wanted.limpios.limpiar(rules())
    // todo lo que te falta: lo mismo que dice el botón de Sonido (core/lo-que-falta.ts), con lo que los discos piden y no estaba anotado
    const claves = que === 'faltan' && playlistId == null ? anotarLoQueFalta(wanted, await discosFaltan()) : undefined
    // cada parte con su nombre: en NAPIA es otra lista (y otra carpeta), y se puede bajar una antes que la otra
    const lista = nombre?.trim() || (que === 'calidad' ? 'mejorar calidad' : que === 'faltan' ? 'lo que falta' : 'para conseguir')
    let file = ''
    const out = wanted.export('napia-csv', criteria(), { onlyNew, rules: rules(), playlistId, que, claves, guardar: (texto, n) => { if (n) file = archivoParaNapia(lista, texto) }, ...(aMano ? { afuera: 'solo' as const } : {}) })
    if (!out.count) return null
    return { path: file, count: out.count, marked: out.marked, bandeja: vigilarNapiaSiHaceFalta() }
  }
}
