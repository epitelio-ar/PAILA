// Todos los pedidos de la ventana de PAILA, registrados en orden: un `register…` por área (cada una en su archivo de esta
// carpeta). Lo llama main.ts cuando la base y los servicios ya están; salió de ahí para que main.ts no crezca.
import { BrowserWindow, Menu, dialog } from 'electron'
import { abrirNapiaLabel, configuracionLabel, macMenu } from '@paila/shared/menumac'
import { pasarTextosAlIdioma } from '@paila/core/textosidioma'
import type { ErrorLog } from '@paila/core/errorlog'
import { abrirNapia } from '../abrirnapia'
import type { Ctx } from '../context'
import type { GridEngine } from '../gridengine'
import { registerEstilo } from './estilo'
import { registerTags } from './tags'
import { registerPlaylists } from './playlists'
import { registerCleanup } from './cleanup'
import { registerDj } from './dj'
import { registerQuality } from './quality'
import { registerInbox } from './inbox'
import { registerHistory } from './history'
import { registerAdvanced } from './advanced'
import { registerOnline } from './online'
import { registerGenres } from './genres'
import { registerRequests } from './requests'
import { registerImports } from './imports'
import { registerLlevar } from './llevar'
import { registerBitPerfect } from '../bitperfect'
import { registerTabla } from './tabla'
import { registerCarry } from './carry'
import { registerSets } from './sets'
import { registerArchives } from './archives'
import { registerEnergia } from './energia'
import { registerRecortar } from './recortar'
import { registerRespaldos } from './respaldos'
import { registerUpdates } from '../updates'
import { registerChequeo } from '../chequeo'
import { registerNotas } from './notas'
import { registerLibrary } from './library'
import { registerPrimera } from './primera'
import { registerDiscos } from './discos'
import { registerIdioma } from './idioma'
import { registerAlbums } from './albums'
import { registerSeparar } from './separar'
import { registerPlaca } from './placa'
import { registerMudanza } from './mudanza'
import { registerDiagnostic } from '../diagnostic'
import { registerPrueba } from '../prueba'

export interface ParaRegistrar {
  errorLog: ErrorLog
  /** Cuánto tardó en verse la biblioteca (ms), para el diagnóstico. */
  arranqueUi: () => number | null
  /** La carpeta del programa armado: de ahí salen los procesos aparte (la grilla, separar pistas). */
  dir: string
}

/** Registra todos los pedidos. Devuelve lo que main.ts tiene que cerrar al salir. */
/** «Configuración…» del menú de Mac (Cmd+coma): trae la ventana y va a esa pantalla (la escucha `useIrA`, ui/src/atajos.ts). */
const irAConfiguracion = () => {
  const w = BrowserWindow.getAllWindows()[0]
  if (!w) return
  if (w.isMinimized()) w.restore()
  void w.webContents.executeJavaScript("window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: 'settings' })); 0").catch(() => { /* la ventana se está cerrando */ })
}

export function registrarPedidos(ctx: Ctx, o: ParaRegistrar): { gridEngine: GridEngine; stopBitPerfect: () => Promise<void> } {
  const lib = ctx.lib
  registerLibrary(ctx)
  registerPrimera(ctx)
  registerDiscos(ctx)
  registerEstilo()
  registerIdioma((i) => {
    try { pasarTextosAlIdioma(lib.db, i) } catch (e) { console.error('[idioma] no se pudieron pasar los textos', e) }
    lib.pasarIdioma(i)
  })
  // en Mac, el menú de arriba (Edición para copiar y pegar, Salir) con "Abrir NAPIA": no hay acceso directo como en Windows.
  // Va después de registerIdioma, para salir en el idioma elegido (si se cambia, se ve al volver a abrir PAILA)
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate(macMenu('PAILA', { label: abrirNapiaLabel(), click: () => { abrirNapia().catch((e: Error) => dialog.showErrorBox('NAPIA', e.message)) } }, { label: configuracionLabel(), click: irAConfiguracion }) as never))
  registerTags(ctx)
  registerPlaylists(ctx)
  registerCleanup(ctx)
  const gridEngine = registerDj(ctx, o.dir)
  registerQuality(ctx)
  registerInbox(ctx)
  registerHistory(ctx)
  registerAdvanced(ctx)
  registerOnline(ctx)
  registerGenres(ctx)
  registerAlbums(ctx)
  registerRequests(ctx)
  registerImports(ctx)
  registerLlevar(ctx)
  const stopBitPerfect = registerBitPerfect(ctx)
  registerTabla(ctx)
  registerCarry(ctx)
  registerSets(ctx)
  registerArchives(ctx)
  registerEnergia(ctx)
  registerRecortar(ctx)
  registerSeparar(ctx, o.dir)
  registerPlaca(ctx, o.dir)
  registerRespaldos(ctx)
  registerMudanza(ctx)
  registerUpdates(ctx)
  registerDiagnostic(ctx, o.errorLog, o.arranqueUi)
  registerChequeo(ctx, o.errorLog)
  registerNotas(ctx)
  registerPrueba(ctx)
  return { gridEngine, stopBitPerfect }
}
