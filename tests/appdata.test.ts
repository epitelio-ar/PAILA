// Sin la carpeta de datos de los programas (%APPDATA%), PAILA y NAPIA no se caen al abrir (@paila/shared/appdata). Pasó el
// 08/12: NAPIA abierta con otra carpeta de usuario mostró "Failed to get 'appData' path" en estiloPaila → registerAjustes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appDataDe, appDataDeRespaldo, asegurarAppData, carpetaDe, type RutasApp } from '@paila/shared/appdata'

/** Un `app` como el de Electron cuando Windows no le da la carpeta: tira error hasta que alguien la pone con setPath. */
function appSinAppData(nombre = 'NAPIA') {
  const puestas = new Map<string, string>()
  const app: RutasApp & { once: () => void; isPackaged: boolean } = {
    getPath: (n) => { const p = puestas.get(n); if (!p) throw new Error(`Failed to get '${n}' path`); return p },
    setPath: (n, p) => { puestas.set(n, p) },
    getName: () => nombre,
    once: () => {},
    isPackaged: false,
  }
  return { app, puestas }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-appdata-'))

describe('la carpeta de datos de los programas, sin caerse', () => {
  it('los lugares de respaldo de cada sistema, y siempre uno temporal al final', () => {
    expect(appDataDeRespaldo({ platform: 'win32', env: { APPDATA: 'C:\\Users\\x\\AppData\\Roaming' }, home: 'C:\\Users\\x', tmp: 'C:\\Temp' }))
      .toEqual(['C:\\Users\\x\\AppData\\Roaming', 'C:\\Temp\\PAILA-appdata'])
    // sin %APPDATA%: la de la carpeta del usuario
    expect(appDataDeRespaldo({ platform: 'win32', env: {}, home: 'C:\\Users\\x', tmp: 'C:\\Temp' })[0]).toBe('C:\\Users\\x\\AppData\\Roaming')
    expect(appDataDeRespaldo({ platform: 'darwin', env: {}, home: '/Users/x', tmp: '/tmp' })[0]).toBe('/Users/x/Library/Application Support')
    expect(appDataDeRespaldo({ platform: 'linux', env: { XDG_CONFIG_HOME: '/c' }, home: '/home/x', tmp: '/tmp' }).slice(0, 2)).toEqual(['/c', '/home/x/.config'])
    // sin nada: la temporal (nunca una ruta relativa)
    expect(appDataDeRespaldo({ platform: 'win32', env: { APPDATA: 'relativa' }, home: '', tmp: 'C:\\Temp' })).toEqual(['C:\\Temp\\PAILA-appdata'])
    expect(appDataDeRespaldo({ platform: 'darwin', env: {}, home: '', tmp: '/tmp' })).toEqual(['/tmp/PAILA-appdata'])
  })
  it('si Electron no la da, pone una de respaldo y arma la carpeta de datos propia adentro', () => {
    const { app, puestas } = appSinAppData('PAILA')
    // en Windows sale de %APPDATA%; en el resto, de XDG_CONFIG_HOME (en la Mac sería la carpeta del usuario, que acá no sirve)
    const r = asegurarAppData(app, { platform: process.platform === 'win32' ? 'win32' : 'linux', env: { APPDATA: tmp, XDG_CONFIG_HOME: tmp }, home: path.join(tmp, 'casa'), tmp })
    expect(r).toEqual({ appData: tmp, arreglada: true })
    expect(puestas.get('appData')).toBe(tmp)
    expect(puestas.get('userData')).toBe(path.join(tmp, 'PAILA'))
    // después ya anda igual que siempre
    expect(appDataDe(app)).toBe(tmp)
  })
  it('si Electron la da, no toca nada', () => {
    const setPath = vi.fn()
    const app: RutasApp = { getPath: () => 'C:\\real', setPath, getName: () => 'PAILA' }
    expect(asegurarAppData(app)).toEqual({ appData: 'C:\\real', arreglada: false })
    expect(setPath).not.toHaveBeenCalled()
  })
})

describe('Música, Documentos y Escritorio, sin caerse', () => {
  it('si Windows no la da, la de la carpeta del usuario', () => {
    const app = { getPath: (): string => { throw new Error("Failed to get 'music' path") } }
    expect(carpetaDe(app, 'music', { platform: 'win32', env: {}, home: 'C:\\Users\\x', tmp: 'C:\\Temp' })).toBe(path.join('C:\\Users\\x', 'Music'))
    expect(carpetaDe({ getPath: () => 'D:\\Música' }, 'music')).toBe('D:\\Música')
  })
})

describe('nadie pide la carpeta a Electron directo', () => {
  it("en PAILA y NAPIA se usa appDataDe(app), nunca app.getPath('appData') (tira error si Windows no la da)", () => {
    const archivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? archivos(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : [])
    const todos = ['apps/paila/electron', 'apps/napia/electron'].flatMap(archivos)
    expect(todos.filter((f) => fs.readFileSync(f, 'utf8').includes("getPath('appData')"))).toEqual([])
    // lo mismo con Música, Documentos y Escritorio: carpetaDe(app, …). Pendiente: el "Guardar lo que no se encontró" de NAPIA
    // (apps/napia/electron/ipc.ts), que otra sesión está cambiando; ahí un error queda en ese botón, no cierra el programa.
    const pendientes = [path.join('apps', 'napia', 'electron', 'ipc.ts')]
    expect(todos.filter((f) => !pendientes.includes(f) && /getPath\('(music|documents|desktop)'\)/.test(fs.readFileSync(f, 'utf8')))).toEqual([])
  })
})

describe('NAPIA abre sin %APPDATA%', () => {
  const antes = process.env.APPDATA
  afterEach(() => { if (antes === undefined) delete process.env.APPDATA; else process.env.APPDATA = antes; vi.doUnmock('electron'); vi.resetModules(); vi.useRealTimers() })
  it('sus ajustes se registran (el estilo y el idioma de PAILA leen la carpeta) sin tirar error', async () => {
    delete process.env.APPDATA
    vi.useFakeTimers()
    const { app } = appSinAppData()
    app.setPath('userData', path.join(tmp, 'napia-datos'))
    vi.doMock('electron', () => ({
      // «ready» no llega nunca en esta prueba: lo que espera a «ready» para abrir el cofre (huellas.ts, cuenta.ts; E153) no corre
      app: { ...app, getPreferredSystemLanguages: () => ['es-AR'], getPath: (n: 'appData' | 'userData') => app.getPath(n), whenReady: () => new Promise<void>(() => {}) },
      BrowserWindow: class {}, dialog: {}, shell: {}, ipcMain: { handle: () => {}, on: () => {} },
    }))
    const { registerAjustes } = await import('../apps/napia/electron/ajustes')
    expect(() => registerAjustes({ win: () => null, initialList: null })).not.toThrow()
  })
})
