// Proceso principal de PAILA: ventana, ciclo de vida de la app y análisis en segundo plano.
// Los pedidos de la interfaz (IPC) están en electron/ipc/, uno por área; los servicios en electron/context.ts.
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, powerMonitor, protocol, shell } from 'electron'
import { esEnlaceDeDeezer } from '@paila/shared/buscar'
import { pedido } from './pedidos'
import { Deezer } from '@paila/core/online/sources'
import { OnlineCache } from '@paila/core/online/http'
import { Library } from '@paila/core/library'
import { escanearAlAbrir, esperaCargador } from '@paila/core/escaneo-al-abrir'
import { pendingRoots } from '@paila/core/recovery'
import { registrarRecuperacion } from './recuperacion'
import { RootsWatch } from '@paila/core/rootswatch'
import { guardWith } from '@paila/core/ops/checks'
import { Jobs } from '@paila/core/jobs'
import { EscaneoPedido } from '@paila/core/escaneo-pedido'
import type { ListaDeTanda } from '@paila/core/inboxadd'
import { raizDe } from '@paila/core/llegada'
import { backupDaily } from '@paila/core/backup'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { WorkerPool } from '@paila/core/analysis/pool'
import { Slots } from '@paila/core/analysis/slots'
import { soloLectura } from '@paila/core/journal'
import { TB, baseMasNueva } from '@paila/core/db'
import { mostrarCuandoEste } from '@paila/core/ventana'
import { IntensityControl, utilitySpawner } from './intensity'
import { TableServer } from '@paila/core/tableserver'
import { createServices, type Ctx } from './context'
import { audioResponse, audioUrl } from './media'
import { abrirCarga } from './splash'
import { cargaPermitida } from '@paila/shared/carga'
import { leerIdioma } from './ipc/idioma'
import { pasarTextosAlIdioma } from '@paila/core/textosidioma'
import { idioma, ponerIdioma } from '@paila/shared/idioma'
import { T } from './main.textos'
import { coverResponse } from './ipc/albums'
import { separando } from './ipc/separar'
import { ponerLoTraido, restaurarVentana } from './ipc/mudanza'
import { respuestaBuscar } from './ipc/buscar'
import type { GridEngine } from './gridengine'
import { startErrorLog } from './diagnostic'
import { registrarPedidos } from './ipc/todos'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import { fijarAgente } from '@paila/core/online/agente'
import { limpiarLoDeInternet } from '@paila/core/online/limpiar'
import { pasarLoGuardadoPorDisco } from '@paila/core/discos-claves'
import { reintentarLoDelMomento } from '@paila/core/analisis-reintento'
import { vigilarAnalisisSolo, type VigiaSolo } from './analisis-solo'
import { vigilarFlacDeNoche } from './flac-noche'
import { preguntarAlCerrar } from './cerrar'
import { alSalir } from './salir'
import { conTodoSuelto } from './sueltos'
import { trasEscanear } from './tras-escanear'

let win: BrowserWindow | null = null
/** Cierra la pantalla de carga (la ventanita con la oreja): se llama cuando la ventana principal ya se muestra. */
let cerrarCarga: () => void = () => {}
let lib: Library
let pool: WorkerPool | null = null
let intensity: IntensityControl
let table: TableServer | null = null
let gridEngine: GridEngine | null = null
let stopBitPerfect: (() => Promise<void>) | null = null
let rootsWatch: RootsWatch | null = null
let vigiaSolo: VigiaSolo | null = null // los temas nuevos se analizan solos, en segundo plano (electron/analisis-solo.ts)
const ffprobe = findFfprobe()
const ffmpeg = findFfmpeg()
// El reproductor pide el audio a paila://audio/<id> (con Range, para poder adelantar).
protocol.registerSchemesAsPrivileged([{ scheme: 'paila', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

// Para desarrollo: PAILA_USER_DATA usa otra carpeta de datos (PAILA_PRUEBA la pone sola: electron/prueba.ts); PAILA_SNAPSHOT=archivo.png abre la ventana oculta, guarda una captura, muestra los mensajes de la interfaz en consola y cierra.
if (process.env.PAILA_USER_DATA) app.setPath('userData', process.env.PAILA_USER_DATA)
if (process.env.PAILA_MUSICA) app.setPath('music', path.join(process.env.PAILA_MUSICA, 'Music')) // con música inventada: la carpeta Música y los discos de esa carpeta (ipc/primera.ts), nunca los de verdad
// Versión portable (PAILA-portable.exe): los datos van en una carpeta al lado del programa, así viajan con el SSD o el pendrive.
else if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'PAILA-datos'))
const snapshot = process.env.PAILA_SNAPSHOT
// PAILA_OCULTA=1: la ventana no aparece ni le roba el foco a nadie (las pruebas que manejan la app desde afuera,
// scripts/conducir.ts: se veían "dos PAILA abiertas"). Sigue andando entera, con capturas por el puerto de depuración.
const oculta = !!process.env.PAILA_OCULTA
// registro de errores (para Exportar diagnóstico) y cuánto tardó en abrir, por partes (ms desde que arrancó el proceso) hasta
// que la biblioteca se ve (`ui`). Con PAILA_ARRANQUE=1 lo escribe en la consola y se cierra (scripts/arranque.ts).
const errorLog = startErrorLog(app.getPath('userData'))
const arranque: Record<string, number> = { main: Math.round(performance.now()) }
const marca = (k: string) => { arranque[k] ??= Math.round(performance.now()) }
/** Lo que puede esperar a que la biblioteca se vea (un segundo después, o a los 20 s si la ventana nunca avisa). */
const despuesDeAbrir: (() => void)[] = []
const hacerLoDeDespues = () => { for (const fn of despuesDeAbrir.splice(0)) try { fn() } catch (e) { console.error(e) } }
ipcMain.once('ui:lista', (_e, deLaInterfaz: Record<string, number>) => {
  for (const [k, v] of Object.entries(deLaInterfaz ?? {})) arranque[k] = Math.round(v - performance.timeOrigin)
  marca('ui')
  if (process.env.PAILA_ARRANQUE) { console.log(`[arranque] ${JSON.stringify(arranque)}`); app.quit(); return }
  setTimeout(hacerLoDeDespues, 1000)
})
/** Un aviso a la interfaz. Al cerrar, el análisis todavía avisa un rato y la ventana ya no existe: entonces no se manda. */
const sendUi = (channel: string, payload: unknown) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload) }
// Una sola PAILA por carpeta de datos (la misma base): si ya hay una abierta, la segunda la trae al frente y se cierra sin
// tocar la base (21/10/2026 se pudieron abrir dos sobre la misma). Electron arma el candado con la carpeta de datos, así que
// PAILA_USER_DATA (una copia de prueba) y NAPIA (la suya) pueden estar abiertas al mismo tiempo.
const first = app.requestSingleInstanceLock()
if (!first) app.quit()
/** "Ver en PAILA" desde NAPIA: `--bandeja=<carpeta>` abre la Bandeja con lo que llegó ahí; `--buscar=<texto>`, tu copia de un tema (va como "?texto"); `--rastro=<lista>`, dónde quedó lo bajado (Sonido, va como "#lista"); `--parte=suenan`, «Algunos suenan mal» (va como "!suenan"). */
const bandejaArg = (argv: string[]) => { const a = [...argv].reverse().find((x) => /^--(bandeja|buscar|rastro|parte)=/i.test(x)); return a ? (/^--buscar=/i.test(a) ? '?' : /^--rastro=/i.test(a) ? '#' : /^--parte=/i.test(a) ? '!' : '') + a.replace(/^--\w+=/, '').replace(/^"|"$/g, '') || null : null }
let bandejaPedida = bandejaArg(process.argv)
pedido('inbox:pedida', () => { const b = bandejaPedida; bandejaPedida = null; return b })
/** `--rekordbox=<rekordbox.xml>`: abre Rekordbox y cabina con la vista previa de "Traer tus playlists" de ese archivo (también para las capturas). */
let rekordboxPedido = (() => { const a = [...process.argv].reverse().find((x) => x.toLowerCase().startsWith('--rekordbox=')); return a ? a.slice('--rekordbox='.length).replace(/^"|"$/g, '') || null : null })()
pedido('traer:pedido', () => { const x = rekordboxPedido; rekordboxPedido = null; return x })
app.on('second-instance', (_e, argv) => {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.setAlwaysOnTop(true); win.focus(); win.setAlwaysOnTop(false) // Windows no deja pasar al frente a un programa de atrás (había que hacer Alt+Tab)
  const b = bandejaArg(argv)
  if (b) sendUi('inbox:ir', b)
})

function createWindow() {
  win = new BrowserWindow({
    // se muestra recién cuando la pantalla ya se dibujó (ready-to-show): si no, a veces se veía un instante en blanco al abrir
    show: false,
    // PAILA_SNAPSHOT_SIZE=1600x1000: tamaño de la captura (para comparar con los bocetos)
    width: Number(process.env.PAILA_SNAPSHOT_SIZE?.split('x')[0]) || 1400,
    height: Number(process.env.PAILA_SNAPSHOT_SIZE?.split('x')[1]) || 880,
    minWidth: 900,
    minHeight: 560,
    title: 'PAILA',
    // en Windows, el .ico: trae cada medida dibujada aparte y Windows elige la justa para la barra y el título (el .png lo achica a su manera)
    icon: path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#15171a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      sandbox: false,
      // oculta, Chromium frena los relojes de la ventana: la interfaz tiene que seguir al día igual
      backgroundThrottling: !oculta,
    },
  })
  // el reproductor de Deezer de la caja de búsqueda (su widget) puede querer abrir su página: al navegador, nunca otra ventana
  win.webContents.setWindowOpenHandler(({ url }) => { if (esEnlaceDeDeezer(url)) void shell.openExternal(url); return { action: 'deny' } })
  // la ventana oculta de la placa de video (Beat This!) no tiene que dejar abierto el programa
  win.on('closed', () => gridEngine?.close())
  // al dibujarse la pantalla, o igual a los pocos segundos si no llega el aviso (core/ventana.ts)
  if (!snapshot && !oculta) { const w = win; mostrarCuandoEste(w, () => { w.maximize(); w.show(); cerrarCarga() }) }
  win.webContents.once('did-finish-load', () => marca('cargada'))
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))

  if (snapshot) {
    const w = win
    w.webContents.on('console-message', (e) => console.log(`[interfaz] ${(e as unknown as { message: string }).message}`))
    w.webContents.on('did-finish-load', () => setTimeout(async () => {
      if (process.env.PAILA_SNAPSHOT_JS) await w.webContents.executeJavaScript(process.env.PAILA_SNAPSHOT_JS)
      setTimeout(async () => {
        fs.writeFileSync(snapshot, (await w.webContents.capturePage()).toPNG())
        app.quit()
      }, 800)
    }, 2500))
  }
}

/**
 * Analiza lo pendiente en segundo plano, con workers en procesos aparte de prioridad baja (igual que su ffmpeg) para no
 * trabar la app. Cuántos a la vez lo decide la intensidad elegida, y cambia en el momento (electron/intensity.ts).
 * `solo` (salvo Escanear o «Analizar»): sin que nadie lo pida, va de a poco y no arranca si se apagó (core/analisis-solo.ts).
 */
async function analyze({ solo = true }: { solo?: boolean } = {}) {
  if (solo && vigiaSolo && !vigiaSolo.prendido()) { vigiaSolo.mirar(); return }
  // mientras se analiza la grilla o se separa una voz el análisis espera (lo vuelve a pedir ipc/dj.ts al terminar); abierta solo para mirar
  // (PAILA_SOLO_LECTURA, capturas y pruebas con una copia de la base) no se pone a escuchar la Música de nadie
  // `pool` armado = ya hay un análisis corriendo o esperando a que PAILA termine de cambiar archivos (Library.analyze)
  if (!ffmpeg || lib.status.running || gridEngine?.active || separando.activo || soloLectura() || pool) return
  const slots = new Slots(intensity.workers())
  pool ??= new WorkerPool(utilitySpawner(path.join(__dirname, 'analysis-worker.js')), slots.size)
  const mine = pool
  lib.onAbort = () => { slots.close(); mine.abort() }
  intensity.attach(slots, mine, solo)
  try { await lib.analyze(mine, ffmpeg, slots, solo) } finally { intensity.detach(); lib.onAbort = null; await pool?.close(); pool = null; vigiaSolo?.termino(lib.status.outcome) }
}

let afterScan: (() => void) | null = null // lo de después de cada escaneo (electron/tras-escanear.ts)
async function scanThenAnalyze(o: { solo?: boolean } = {}): Promise<boolean | 'cortado'> {
  const turno = escaneoPedido.empezo()
  let s: Awaited<ReturnType<typeof lib.scan>>
  try { s = await lib.scan() } catch { return false } finally { escaneos++ } // no llegó a escanear (había un análisis, o se movían archivos): el estado ya muestra el error
  try { afterScan?.() } catch (e) { console.error('No se pudieron revisar los pedidos:', e) }
  // solo lo cumple un escaneo que dejó entera la carpeta de música de ese pedido (y arma la playlist de lo que pasó de la Bandeja); uno frenado frena también lo pedido
  escaneoPedido.termino(turno, s.outcome === 'ok' ? { enteras: lib.enteras.raices, todas: lib.enteras.todas } : s.outcome === 'stopped' ? 'cortado' : null)
  if (s.outcome !== 'ok') return s.outcome === 'stopped' ? 'cortado' : false // detenido o con error: no sigue (se mira el dato, no el texto de la fase)
  try { await analyze(o) } catch { /* el escaneo ya está: el análisis muestra su error */ }
  return true
}
// el escaneo que se debe hasta que uno termina entero (NAPIA terminó una lista adentro de tu música, «Pasar a tu Música»): guardado en la base
let listaDeTanda: (t: ListaDeTanda) => void = () => {}, escaneos = 0
const escaneoPedido = new EscaneoPedido<ListaDeTanda>({ ocupado: () => lib.status.running || !!lib.ops.busy, escanear: () => scanThenAnalyze(), hacer: (t) => listaDeTanda(t),
  raiz: (id) => { const r = lib.roots().find((x) => x.id === id); return !r ? 'sacada' : r.available ? 'esta' : 'ausente' },
  leer: () => leerAjuste(lib.db, 'escaneo_pedido'), guardar: (v) => guardarAjuste(lib.db, 'escaneo_pedido', v) })

app.whenReady().then(async () => {
  fijarAgente('PAILA', app.getVersion()) // cómo se presenta ante los servicios de internet (core/online/agente.ts)
  if (!first) return // la segunda: no abre la base ni la ventana
  if (cargaPermitida(process.env)) { const c = abrirCarga(); cerrarCarga = c.cerrar; await c.lista } // lo primero: la ventanita se ve antes de abrir la base (que traba un rato)
  marca('lista')
  // el idioma antes que nada: los nombres de lo que hace PAILA ("revisando…") y los avisos salen en el elegido
  ponerIdioma(leerIdioma())
  // los procesos aparte (análisis, grilla) arrancan en este idioma: ver core/analysis/worker.ts
  process.env.PAILA_IDIOMA_PROCESO = idioma()
  const userData = app.getPath('userData')
  fs.mkdirSync(userData, { recursive: true })
  ponerLoTraido(userData) // lo traído de otra compu (Configuración → Pasar a otra compu) va a su lugar antes de abrir la base
  lib = new Library(path.join(userData, 'paila.db'), ffprobe, (s) => sendUi('scan:status', s), path.join(userData, 'respaldos')) // de una versión anterior: antes de ponerla al día, una copia
  // una base de una PAILA más nueva: abierta solo para leer (core/db.ts); no se toca ningún archivo ni se escanea, y se avisa (M3)
  const masNueva = baseMasNueva(lib.db)
  if (masNueva) { process.env.PAILA_SOLO_LECTURA = '1'; void dialog.showMessageBox({ type: 'warning', title: 'PAILA', message: TB.masNueva(masNueva.version, masNueva.conoce), noLink: true }) } // idioma-ok: el nombre de la app
  // la nota y los errores guardados, en el idioma elegido (si se cambió desde la última vez: core/textosidioma.ts)
  try { pasarTextosAlIdioma(lib.db, idioma()) } catch (e) { console.error('[idioma] no se pudieron pasar los textos', e) }
  // el motor de operaciones exige el candado: nada que escriba archivos corre sin tomarlo (core/ops/checks.ts)
  guardWith(lib.db, lib.ops)
  marca('base')
  // Respaldo diario de la base (playlists, análisis, historial) en userData/respaldos. Si falla, la app sigue igual. Copiar la
  // base frena un rato: va cuando la biblioteca ya se ve, salvo que haya quedado algo a medias de la vez anterior (ahí, antes
  // de resolverlo, como siempre).
  const respaldar = () => { try { backupDaily(lib.db, path.join(userData, 'respaldos')) } catch (e) { console.error('No se pudo respaldar la base:', e) } }
  const aMedias = pendingRoots(lib.db)
  if (aMedias.roots.length || aMedias.outside) respaldar()
  else { despuesDeAbrir.push(respaldar); setTimeout(hacerLoDeDespues, 20_000) }

  const jobs = new Jobs((list) => { sendUi('jobs:update', list); vigiaSolo?.trabajos(list) })
  vigiaSolo = vigilarAnalisisSolo({ lib, analyze, ocupada: () => !!lib.ops.busy || lib.held || !!gridEngine?.active || separando.activo, puede: () => !!ffmpeg && !soloLectura(), avisar: (e) => sendUi('analisisSolo', e) })
  // los FLAC, revisados por dentro de noche con la compu quieta (V24e): arranca junto con el análisis solo
  const flacNoche = vigilarFlacDeNoche({ lib, jobs, ffmpeg: ffmpeg ?? null, ocupada: () => !!lib.ops.busy || lib.held || !!gridEngine?.active || separando.activo, puede: () => !soloLectura() })
  const candidates = new Map<number, string>()
  let candidateSeq = 0
  const services = createServices({ lib, ffprobe: ffprobe!, ffmpeg: ffmpeg!, userData, version: app.getVersion() })
  // Pasada precisa: Deezer como segunda opinión del BPM, solo si está prendido (Configuración → Deezer)
  const dz = new Deezer()
  const dzCache = new OnlineCache(lib.db)
  despuesDeAbrir.push(() => limpiarLoDeInternet(lib.db, services.changes.covers)) // lo vencido y las tapas de Deezer e iTunes (core/online/limpiar.ts)
  despuesDeAbrir.push(() => { pasarLoGuardadoPorDisco(lib.db) }) // lo guardado por disco con la cuenta de antes (core/discos-claves.ts)
  lib.secondOpinion = () => (leerAjuste(lib.db, 'online.deezer') === '0' ? null : { dz, cache: dzCache })
  // lo que el análisis no pudo escuchar por algo del momento (sin memoria) vuelve a la cola una vez por versión (core/analisis-reintento.ts)
  if (!soloLectura()) despuesDeAbrir.push(() => { reintentarLoDelMomento(lib.db, app.getVersion()) })
  // antes de escanear, analizar o tocar cualquier archivo: ¿quedó algo a medias de la vez anterior? (electron/recuperacion.ts)
  const { recovering, watch: recoveryWatch } = registrarRecuperacion({ lib, rootPath: services.rootPath, ffmpeg: ffmpeg!, userData, send: sendUi, revisando: T.revisando })
  // El puntito de cada disco en la barra lateral, en el momento en que se desconecta o vuelve (core/rootswatch.ts). Si
  // vuelve uno: se termina lo que quedó a medias ahí y, si había análisis pendiente, sigue solo.
  rootsWatch = new RootsWatch(() => lib.roots(), (roots, back) => {
    win?.webContents.send('roots:update', roots)
    // las copias de un disco que no está no se proponen ni cuentan (core/la-que-queda.ts): los números y lo que vas a aplicar se releen
    for (const aviso of ['estado:cambio', 'ordenar:listo']) win?.webContents.send(aviso, null)
    if (!back.length) return
    void recoveryWatch.check()
    void recovering.then(() => { if (!lib.status.running && (lib.pendingAnalysis() || lib.pendingPrints() || lib.pendingQuality() || lib.pendingSilence() || lib.pendingStyle() || lib.pendingPrecise())) analyze() })
  })
  rootsWatch.start()
  const setting = (k: string) => leerAjuste(lib.db, k), setSetting = (k: string, v: string) => guardarAjuste(lib.db, k, v)
  table = new TableServer(path.join(__dirname, 'table-worker.js'), path.join(userData, 'paila.db'))
  intensity = new IntensityControl(lib, setting, setSetting, (i) => sendUi('intensity', i))
  const ctx: Ctx = {
    win: () => win,
    send: sendUi,
    userData, ffprobe: ffprobe!, ffmpeg: ffmpeg!, lib,
    ...services,
    jobs,
    // Todo lo que mueve o escribe archivos pasa por acá: toma el candado de operaciones (nunca dos a la vez, ni durante
    // un escaneo) y pausa el análisis mientras dura.
    recoveryCheck: () => recoveryWatch.check(),
    // lo que hace alrededor de cada operación (pausar el análisis, que mpv y el ffmpeg del scratch suelten los temas): sueltos.ts
    withPaused: (fn, wait) => lib.ops.run(T.cambiando, () => conTodoSuelto(ctx, { hold: () => lib.hold(T.cambiando), idle: () => lib.idle() }, fn), { wait }),
    setting,
    setSetting,
    analyze, scanThenAnalyze, pedirEscaneo: (t, carpeta) => escaneoPedido.pedir(t, raizDe(lib.roots(), carpeta)),
    escaneo: () => ({ activo: escaneoPedido.activo, corriendo: lib.status.running && lib.status.job === 'scan', enteroDesde: (h) => escaneoPedido.enteroDesde(h), vez: escaneos }), intensity, table,
    candidates,
    urlCandidato: (p) => { const id = -(++candidateSeq); candidates.set(id, p); return audioUrl(lib, id, candidates) },
  }

  // todos los pedidos de la ventana, un `register…` por área (ipc/todos.ts)
  const registrado = registrarPedidos(ctx, { errorLog, arranqueUi: () => arranque.ui ?? null, dir: __dirname })
  gridEngine = registrado.gridEngine
  stopBitPerfect = registrado.stopBitPerfect
  afterScan = trasEscanear(lib, services, sendUi)
  listaDeTanda = (t) => { if (services.inboxAdd.listaDeTanda(t.tanda, t.lista, services.playlists)) sendUi('playlists:changed', null) }
  if (!soloLectura()) despuesDeAbrir.push(() => escaneoPedido.retomar()) // lo que quedó debido al cerrar PAILA
  // paila://tapa/<huella> = una tapa guardada (pantalla Discos); lo demás, paila://audio/<id>
  // paila://modelo/… = la página y el modelo de Beat This! para la placa de video (electron/beatgpu.ts)
  protocol.handle('paila', (req) => { const u = new URL(req.url); return u.host === 'tapa' ? coverResponse(req, ctx) : u.host === 'img' || u.host === 'escucha' ? respuestaBuscar(req) : u.host === 'modelo' ? gridEngine!.gpu.serve(u) : audioResponse(req, lib, ffmpeg, path.join(userData, 'cache'), candidates, (id) => sendUi('audio:cambio', id)) })
  marca('servicios')
  createWindow()
  // con PAILA cambiando archivos, pregunta (electron/cerrar.ts); con PAILA_SNAPSHOT no: la ventana está oculta y la pregunta la dejaba
  // abierta para siempre (tests/una-instancia.test.ts, 15/12)
  if (win) { if (!snapshot) preguntarAlCerrar(win, lib, jobs); restaurarVentana(win, userData) }
  let arrancado = false; const arrancar = () => { vigiaSolo?.empezar(); flacNoche.empezar(); if (arrancado) return; let bat = false; try { bat = powerMonitor.isOnBatteryPower() } catch { /* sin dato */ } if (esperaCargador(bat)) { powerMonitor.once('on-ac', arrancar); return } arrancado = true; void recovering.then(() => { if (!masNueva && escanearAlAbrir({ carpetas: lib.roots().length, ocupada: lib.status.running || !!lib.ops.busy, snapshot: !!snapshot })) void scanThenAnalyze(); else if (!lib.status.running && (lib.pendingAnalysis() || lib.pendingPrints() || lib.pendingQuality() || lib.pendingSilence() || lib.pendingStyle() || lib.pendingPrecise())) analyze() }) }
  if (snapshot) setTimeout(arrancar, 600_000); else { despuesDeAbrir.push(() => setTimeout(arrancar, 2000)); setTimeout(arrancar, 20_000) } // al abrir: escanea solo (core/escaneo-al-abrir.ts) o sigue el análisis pendiente, con la biblioteca ya a la vista; a batería espera al cargador (04/12)
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

if (first) alSalir(app, () => {
  rootsWatch?.stop()
  gridEngine?.close()
  void stopBitPerfect?.()
  lib?.stop()
  pool?.close()
  void table?.close()
  lib?.close()
})
