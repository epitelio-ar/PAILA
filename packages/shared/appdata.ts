// La carpeta de datos de los programas del sistema (%APPDATA% en Windows) sin que el programa se caiga si no se puede leer.
// Electron la pide a Windows y, si falla (sin %APPDATA%, una carpeta de usuario rara, un usuario con permisos recortados, una
// portable en otra compu), `app.getPath('appData')` tira un error: NAPIA se caía al abrir con la ventana de "A JavaScript error
// occurred in the main process" (08/12). PAILA y NAPIA llaman a `asegurarAppData(app)` lo primero de todo: si Electron no la
// encuentra, se elige una de respaldo y se le avisa a Electron (`setPath`), así todo lo demás (la carpeta de datos propia
// incluida) sigue andando. `appDataDe(app)` es lo mismo, para usar en vez de `app.getPath('appData')`, y `carpetaDe` hace lo
// mismo con Música, Documentos y Escritorio.
// Puro: recibe el `app` de Electron (o uno de prueba) y no importa Electron.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Lo que se usa del `app` de Electron. */
export interface RutasApp {
  getPath(nombre: 'appData' | 'userData'): string
  setPath(nombre: 'appData' | 'userData', ruta: string): void
  getName(): string
}

export interface Entorno {
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  home: string
  tmp: string
}

const entornoReal = (): Entorno => ({ platform: process.platform, env: process.env, home: (() => { try { return os.homedir() } catch { return '' } })(), tmp: os.tmpdir() })

/** Dónde puede estar la carpeta de datos de los programas, en orden, si Electron no la encuentra. La última (temporal) siempre sirve. */
export function appDataDeRespaldo({ platform, env, home, tmp }: Entorno): string[] {
  const c: (string | undefined | false)[] = platform === 'win32'
    ? [env.APPDATA, env.USERPROFILE && path.win32.join(env.USERPROFILE, 'AppData', 'Roaming'), home && path.win32.join(home, 'AppData', 'Roaming')]
    : platform === 'darwin'
      ? [home && path.posix.join(home, 'Library', 'Application Support')]
      : [env.XDG_CONFIG_HOME, home && path.posix.join(home, '.config')]
  // las reglas de rutas del sistema pedido, no del que corre (así se prueba la Mac desde Windows: tests/mac-simulada.test.ts)
  const p = platform === 'win32' ? path.win32 : path.posix
  return [...new Set([...c.filter((x): x is string => !!x && p.isAbsolute(x)), p.join(tmp, 'PAILA-appdata')])]
}

const usable = (dir: string) => { try { fs.mkdirSync(dir, { recursive: true }); return fs.statSync(dir).isDirectory() } catch { return false } }

/**
 * Si Electron no encuentra la carpeta de datos de los programas, pone una de respaldo (la primera que se pueda usar) y, si la
 * carpeta de datos propia tampoco salía, la arma adentro con el nombre del programa. Devuelve cuál quedó y si hubo que arreglarla.
 */
export function asegurarAppData(app: RutasApp, entorno: Entorno = entornoReal()): { appData: string; arreglada: boolean } {
  try { return { appData: app.getPath('appData'), arreglada: false } } catch { /* sigue abajo */ }
  const cands = appDataDeRespaldo(entorno)
  const elegida = cands.find(usable) ?? cands[cands.length - 1]
  try { app.setPath('appData', elegida) } catch { /* igual se devuelve: quien la pidió la usa directo */ }
  try { app.getPath('userData') } catch { try { app.setPath('userData', path.join(elegida, app.getName())) } catch { /* sin arreglo */ } }
  return { appData: elegida, arreglada: true }
}

/** Para usar en vez de `app.getPath('appData')`: nunca tira error. */
export const appDataDe = (app: RutasApp) => asegurarAppData(app).appData

/** Las carpetas del usuario que a veces Windows tampoco da (mismo problema): su nombre de respaldo dentro de la carpeta del usuario. */
const DE_USUARIO = { music: 'Music', documents: 'Documents', desktop: 'Desktop' } as const
export type CarpetaUsuario = keyof typeof DE_USUARIO

/** Para usar en vez de `app.getPath('music' | 'documents' | 'desktop')`: si Windows no la da, la de la carpeta del usuario. */
export function carpetaDe(app: { getPath(nombre: CarpetaUsuario): string }, nombre: CarpetaUsuario, entorno: Entorno = entornoReal()): string {
  try { return app.getPath(nombre) } catch { return path.join(entorno.home || entorno.tmp, DE_USUARIO[nombre]) }
}
