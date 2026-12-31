// Proceso principal de NAPIA (el panel de control para sockseek): ventana propia, nombre, ícono y carpeta de datos propios.
// Se arranca solo (`electron apps/napia`) o con el motor de PAILA y `--napia` (el acceso directo del instalador; ver
// apps/paila/electron/arranque.ts). Los pedidos de la pantalla están en ipc.ts.
// Para desarrollo: NAPIA_USER_DATA usa otra carpeta de datos; NAPIA_SNAPSHOT=archivo.png abre oculta, captura y cierra
// (NAPIA_SNAPSHOT_JS corre algo antes de capturar).
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { esEnlaceDeDeezer } from '@paila/shared/buscar'
import { appDataDe, asegurarAppData } from '@paila/shared/appdata'
import { menuNapia } from './menu'
import { textos } from '@paila/shared/idioma'
import { registerNapia } from './ipc'
import { registrarCreditos } from './creditos'
import { registrarPortada } from './portada'
import { esquemaNapia, registerBuscar, servirImagenes } from './buscar'
import { abrirCarga } from './splash'
import { cargaPermitida } from '@paila/shared/carga'
import { readListFile } from './ajustes'
import { RegistroPrueba } from '@paila/core/prueba'
import { mirarVentana } from '@paila/core/prueba-espia'
import { mostrarCuandoEste } from '@paila/core/ventana'
import { fijarAgente } from '@paila/core/online/agente'
import { prepararSegundoPlano } from './segundo-plano'
import { atenderElDock, ponerMenuDock } from './abrir-paila'
import { cuentaNoAbrio } from './cuenta'
import { registrarActualizaciones } from './actualizar'

// El aviso al cerrar mientras baja (el idioma lo pone ajustes.ts al arrancar).
const T = textos({
  acercaDe: { es: 'Acerca de NAPIA', en: 'About NAPIA' },
  cortarYCerrar: { es: 'Parar y cerrar', en: 'Stop and close' },
  seguirBajando: { es: 'Seguir bajando', en: 'Keep downloading' },
  todaviaBaja: { es: 'sockseek todavía está bajando.', en: 'sockseek is still downloading.' },
  panel: { es: 'Baja la música que te falta, de a una lista', en: "Downloads the music you're missing, one list at a time" },
  acercaDetalle: {
    es: 'Le da tus listas a sockseek, que busca y baja de Soulseek, y te muestra cómo va. Es parte de PAILA y es de código abierto (licencia AGPL-3.0).',
    en: 'It gives your lists to sockseek, which searches and downloads from Soulseek, and shows you how it is going. It is part of PAILA and it is open source (AGPL-3.0 license).',
  },
  version: { es: (v: string) => `Versión ${v}`, en: (v: string) => `Version ${v}` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  siCerras: {
    es: 'Si cerrás, la bajada se para. La próxima vez que abras NAPIA sigue sola donde quedó, con las listas que esperaban en la tanda.',
    en: 'If you close, it stops. The next time you open NAPIA it picks up on its own where it left off, with the lists that were waiting in the batch.',
  },
})

app.setName('NAPIA')
// lo primero: si Windows no da la carpeta de datos de los programas, una de respaldo en vez de caerse (@paila/shared/appdata)
asegurarAppData(app)
if (process.env.NAPIA_USER_DATA) app.setPath('userData', process.env.NAPIA_USER_DATA)
// En la portable, los datos van al lado del programa (como los de PAILA en PAILA-datos).
else if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'NAPIA-datos'))
else app.setPath('userData', path.join(appDataDe(app), 'NAPIA'))
// Su propio botón en la barra de tareas (no se agrupa con PAILA aunque sea el mismo motor).
app.setAppUserModelId('ar.paila.napia')

const snapshot = process.env.NAPIA_SNAPSHOT
// NAPIA_OCULTA=1: la ventana no aparece ni le roba el foco a nadie (scripts/conducir.ts y las capturas de todas las pantallas)
const oculta = !!process.env.NAPIA_OCULTA
let win: BrowserWindow | null = null

/** Un archivo de lista que vino al abrir NAPIA (por ejemplo "Abrir con NAPIA" desde PAILA o el Explorador). */
const listArg = (argv: string[]) => [...argv].reverse().find((a) => /\.(csv|tsv|txt|m3u8?)$/i.test(a) && fs.existsSync(a)) ?? null
/**
 * `--bajar` (desde Sonido de PAILA, MASTERPLAN-5 etapa 5): la lista entra a la tanda y NAPIA empieza a bajar sola, minimizada y sin
 * robar el foco: el avance se ve en PAILA. Solo si le falta algo para bajar (sockseek, la cuenta, la carpeta) se muestra adelante.
 * Al terminar queda minimizada: NAPIA nunca se trae adelante sola (el autor, 13/11; lo cuida tests/sonido-13-11.test.ts).
 */
const bajarSola = (argv: string[]) => argv.includes('--bajar')
/** `--bandeja` (el arranque con Windows de «Compartir también al prender la compu»): sin ventana, solo el ícono de la bandeja si se comparte. */
const enBandeja = (argv: string[]) => argv.includes('--bandeja')

if (!snapshot && !app.requestSingleInstanceLock()) app.quit()
else {
  esquemaNapia() // napia://img y napia://escucha: las imágenes y la muestra de la caja, por este proceso
  registerBuscar() // la caja de búsqueda (Deezer)
  registrarCreditos()
  const napia = registerNapia({ win: () => win, initialList: bajarSola(process.argv) ? null : listArg(process.argv) })
  registrarPortada(napia.ajustes.opciones)
  // avisa de una versión nueva de PAILA y NAPIA (el mismo instalador) y se cierra si PAILA instala: actualizar.ts
  const actualizaciones = registrarActualizaciones({ win: () => win, ocupada: () => napia.running(), cerrar: () => { void napia.cancel().finally(() => app.quit()) } })
  /** Una lista de PAILA para bajar sola: true si NAPIA tiene que mostrarse (le falta algo para bajar). */
  const desdePaila = (f: string) => { try { return !!napia.desdePaila(readListFile(f)) } catch { return true } }
  // sin ventana y compartiendo (segundo-plano.ts): abrir NAPIA de nuevo la abre acá, con la misma conexión a Soulseek (nunca dos)
  const segundo = prepararSegundoPlano({ abrir: () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus() } else crearVentana() }, ...napia.ajustes })
  app.on('second-instance', (_e, argv) => {
    if (enBandeja(argv)) return // el arranque con Windows con NAPIA ya andando: no hay nada que hacer
    if (!win) {
      const f = listArg(argv)
      if (f && bajarSola(argv) && !desdePaila(f)) return // bajando sola, sin ventana: sigue en la bandeja
      crearVentana()
      const nueva = win as BrowserWindow | null
      if (f && !bajarSola(argv)) nueva?.webContents.once('did-finish-load', () => nueva.webContents.send('napia:list', f))
      return
    }
    const f0 = listArg(argv)
    if (f0 && bajarSola(argv) && !desdePaila(f0)) return // ya está bajando: ni se trae adelante
    if (win.isMinimized()) win.restore()
    win.focus()
    const f = listArg(argv)
    if (f && !bajarSola(argv)) win.webContents.send('napia:list', f)
  })

  /** Abre la ventana (al arrancar, o desde la bandeja / otra vez NAPIA): usa la misma conexión a Soulseek que ya esté prendida. */
  const crearVentana = (cerrarCarga?: () => void) => {
    segundo.alAbrirVentana(); napia.alAbrirVentana() // si al cerrar la ventana paró una lista, sigue
    // busca versiones nuevas solo con la ventana a la vista de la persona: ni oculta, ni bajando sola desde PAILA, ni en pruebas
    if (!snapshot && !oculta && !bajarSola(process.argv)) actualizaciones.alAbrirVentana()
    win = new BrowserWindow({
      show: !snapshot && !oculta && !bajarSola(process.argv) && !cerrarCarga, width: Number(process.env.PAILA_SNAPSHOT_SIZE?.split('x')[0]) || 1120, height: Number(process.env.PAILA_SNAPSHOT_SIZE?.split('x')[1]) || 860, minWidth: 760, minHeight: 560,
      title: 'NAPIA', icon: path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'), // en Windows, el .ico (cada medida dibujada aparte)
      // el menú de arriba se ve siempre (antes este renglón quedaba dentro del comentario de arriba y salía el de Electron, en inglés)
      backgroundColor: '#0e1013',
      // oculta, Chromium frena la ventana y no dibuja: las capturas por el puerto de depuración se quedarían esperando
      webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: !oculta },
    })
    // el reproductor de Deezer de la caja de búsqueda (su widget) puede querer abrir su página: al navegador, nunca otra ventana
    win.webContents.setWindowOpenHandler(({ url }) => { if (esEnlaceDeDeezer(url)) void shell.openExternal(url); return { action: 'deny' } })
    // al dibujarse la pantalla, o igual a los pocos segundos si no llega el aviso (core/ventana.ts)
    if (cerrarCarga) { const w = win; mostrarCuandoEste(w, () => { w.show(); cerrarCarga() }) }
    const inicial = bajarSola(process.argv) ? listArg(process.argv) : null
    if (inicial) win.webContents.once('did-finish-load', () => { const w = win; if (!w || oculta) { if (w) desdePaila(inicial); return } if (desdePaila(inicial)) w.show(); else { w.showInactive(); w.minimize() } })
    if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else win.loadFile(path.join(__dirname, '../renderer/index.html'))
    // Mientras sockseek baja, cerrar pregunta: si sigue, sockseek se corta (lo que estaba a medias se retoma la próxima vez).
    win.on('close', (e) => {
      if (!napia.running() || snapshot) return
      const r = dialog.showMessageBoxSync(win!, { type: 'question', buttons: [T.cortarYCerrar, T.seguirBajando], defaultId: 1, cancelId: 1, title: 'NAPIA', message: T.todaviaBaja, detail: T.siCerras })
      if (r === 1) e.preventDefault()
      else void (segundo.seQueda ? napia.pausar() : napia.cancel()) // en la bandeja sigue guardando la tanda: apagarlo es solo al salir del todo
    })
    win.on('closed', () => { win = null })
    // el ícono de la bandeja también con la ventana abierta, si se comparte (después de dibujar: preguntar la versión de sockseek no frena la ventana)
    if (!snapshot) win.webContents.once('did-finish-load', () => segundo.icono())
    // abierta desde una PAILA en prueba con personas: anota en el mismo registro, como pantalla "NAPIA" (antes no se veía qué
    // hacía acá: en la prueba de la persona 1 quedó como 4.301 s quieto en Configuración, 31/10)
    if (process.env.PAILA_PRUEBA_REGISTRO) {
      const reg = new RegistroPrueba(process.env.PAILA_PRUEBA_REGISTRO, undefined, Number(process.env.PAILA_PRUEBA_INICIO) || undefined)
      // bajando sola desde PAILA (minimizada), la persona no fue a NAPIA: recién cuenta si la trae adelante (Sonido: "ida y vuelta")
      const w = win, mirar = () => { mirarVentana(w.webContents, reg, 'NAPIA'); reg.cambio('NAPIA') }
      if (bajarSola(process.argv)) w.once('focus', mirar); else mirar()
      win.on('focus', () => reg.volvio())
    }
    if (snapshot) {
      const w = win
      w.webContents.on('console-message', (e) => console.log(`[interfaz] ${(e as unknown as { message: string }).message}`))
      w.webContents.on('did-finish-load', () => setTimeout(async () => {
        if (process.env.NAPIA_SNAPSHOT_JS) await w.webContents.executeJavaScript(process.env.NAPIA_SNAPSHOT_JS)
        setTimeout(async () => { fs.writeFileSync(snapshot, (await w.webContents.capturePage()).toPNG()); app.quit() }, Number(process.env.NAPIA_SNAPSHOT_WAIT ?? 800))
      }, 2000))
    }
  }

  app.whenReady().then(async () => {
    fijarAgente('NAPIA', app.getVersion()) // cómo se presenta ante los servicios de internet (core/online/agente.ts)
    // la ventanita de carga (la nariz) hasta que la ventana principal está dibujada; no en pruebas, ni bajando sola (esa ni se muestra)
    const carga = cargaPermitida(process.env, { sinVentana: bajarSola(process.argv) || enBandeja(process.argv) }) ? abrirCarga() : null
    const cerrarCarga = carga?.cerrar
    if (carga) await carga.lista
    fs.mkdirSync(app.getPath('userData'), { recursive: true })
    servirImagenes()
    // el menú de arriba (Archivo, Edición, Ver, Ayuda: menu.ts), en el idioma de PAILA (lo pone ajustes.ts al arrancar).
    // Lo que es de la pantalla (abrir una lista, Historial, la cuenta) se lo pasa a la ventana.
    ponerMenuDock()
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuNapia({
      mac: process.platform === 'darwin', desarrollo: !app.isPackaged,
      enviar: (a) => { if (!win) return; if (win.isMinimized()) win.restore(); win.webContents.send('napia:menu', a) },
      acercaDe: () => {
        const o = { type: 'info' as const, title: T.acercaDe, message: `NAPIA · ${T.panel}`, detail: `${T.version(app.getVersion())}\n\n${T.acercaDetalle}`, buttons: [T.cerrar], noLink: true }
        void (win ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o))
      },
    }) as never))
    // arrancó con Windows: sin ventana; si no hay nada que compartir, no queda nada que hacer
    if (enBandeja(process.argv) && !snapshot) {
      if (segundo.alArrancarOculta() === 'salir') { app.quit(); return }
      // compartir no entra a Soulseek si la cuenta guardada no abrió: la ventana lo dice (si el cofre tarda, se lo sigue esperando, sin ventana)
      void cuentaNoAbrio(() => napia.ajustes.info()).then((no) => { if (no && !win) crearVentana() })
      return
    }
    crearVentana(cerrarCarga)
  })

  atenderElDock(() => win) // en Mac: tocar PAILA con NAPIA abierta le llega a NAPIA

  // cerró la última ventana: si se comparte, NAPIA sigue en la bandeja (sin bajar nada); si no, se cierra todo como siempre
  app.on('window-all-closed', () => { if (!snapshot && segundo.alCerrarVentana() === 'bandeja') return; void napia.cancel().finally(() => app.quit()) })
  // app.quit() no pasa por window-all-closed: sockseek nunca queda corriendo solo
  app.on('will-quit', () => napia.killNow())
}
