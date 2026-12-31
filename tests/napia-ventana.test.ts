// «Parar y cerrar» con una lista bajando (apps/napia/electron/main.ts entero, con Electron de mentira y sin abrir nada): si se comparte,
// NAPIA queda al lado del reloj y la bajada se pausa (al reabrir la ventana sigue y las listas se siguen guardando); si no, sale del todo.
// Elegir mal ese renglón apagaba el guardado de las listas (23/12). Lo que hace cada camino está en tests/napia-cierre.test.ts.
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ hecho: [] as string[], app: new Map<string, (...a: never[]) => unknown>(), ventanas: [] as { al: Map<string, (...a: unknown[]) => unknown> }[], comparte: true, contesta: 0 }))
vi.mock('electron', () => {
  class BrowserWindow {
    al = new Map<string, (...a: unknown[]) => unknown>()
    webContents = { once: () => {}, on: () => {}, send: () => {}, setWindowOpenHandler: () => {} }
    constructor() { m.ventanas.push(this) }
    on(e: string, f: (...a: unknown[]) => unknown) { this.al.set(e, f); return this }
    once() { return this } isMinimized() { return false } show() {} focus() {} loadFile() {} loadURL() {}
  }
  return {
    BrowserWindow, shell: {}, Menu: { setApplicationMenu: () => {}, buildFromTemplate: () => ({}) }, dialog: { showMessageBoxSync: () => m.contesta },
    app: { setName: () => {}, setPath: () => {}, getPath: () => process.env.TEMP ?? '.', setAppUserModelId: () => {}, getVersion: () => '0.0.0', isPackaged: false, requestSingleInstanceLock: () => true, quit: () => { m.hecho.push('quit') }, whenReady: () => Promise.resolve(), on: (e: string, f: (...a: never[]) => unknown) => { m.app.set(e, f) } },
  }
})
vi.mock('@paila/shared/appdata', () => ({ asegurarAppData: () => {}, appDataDe: () => '.' }))
vi.mock('@paila/core/ventana', () => ({ mostrarCuandoEste: () => {} }))
vi.mock('../apps/napia/electron/ipc', () => ({ registerNapia: () => ({ running: () => true, pausar: async () => { m.hecho.push('pausar') }, cancel: async () => { m.hecho.push('cancel') }, killNow: () => {}, alAbrirVentana: () => { m.hecho.push('alAbrirVentana') }, desdePaila: () => null, ajustes: {} }) }))
vi.mock('../apps/napia/electron/segundo-plano', () => ({ prepararSegundoPlano: () => ({ get seQueda() { return m.comparte }, alAbrirVentana: () => {}, alCerrarVentana: () => (m.comparte ? 'bandeja' : 'salir'), alArrancarOculta: () => 'bandeja', icono: () => {} }) }))
vi.mock('../apps/napia/electron/portada', () => ({ registrarPortada: () => {} }))
vi.mock('../apps/napia/electron/buscar', () => ({ esquemaNapia: () => {}, registerBuscar: () => {}, servirImagenes: () => {} }))
vi.mock('../apps/napia/electron/creditos', () => ({ registrarCreditos: () => {} }))
vi.mock('../apps/napia/electron/splash', () => ({ abrirCarga: () => ({ cerrar: () => {}, lista: Promise.resolve() }) }))
vi.mock('../apps/napia/electron/ajustes', () => ({ readListFile: () => null }))
vi.mock('../apps/napia/electron/cuenta', () => ({ cuentaNoAbrio: async () => false }))
vi.mock('../apps/napia/electron/actualizar', () => ({ registrarActualizaciones: () => ({ alAbrirVentana: () => {} }) }))

/** NAPIA abierta y bajando; se cierra la ventana y se contesta el cartel. Devuelve si la ventana se dejó cerrar. */
async function cerrarLaVentana(): Promise<boolean> {
  await import('../apps/napia/electron/main')
  await vi.waitFor(() => expect(m.ventanas).toHaveLength(1))
  m.hecho.length = 0
  let frenado = false
  m.ventanas[0].al.get('close')!({ preventDefault: () => { frenado = true } })
  if (!frenado) { m.ventanas[0].al.get('closed')!(); m.app.get('window-all-closed')!() }
  await new Promise((r) => setTimeout(r, 0))
  return !frenado
}
beforeEach(() => { vi.resetModules(); vi.stubEnv('NAPIA_SNAPSHOT', ''); Object.assign(m, { ventanas: [], comparte: true, contesta: 0 }); m.hecho.length = 0; m.app.clear() })

it('compartiendo: se pausa y queda al lado del reloj, no sale; al abrirla de nuevo, sigue', async () => {
  expect(await cerrarLaVentana()).toBe(true)
  expect(m.hecho).toEqual(['pausar'])
  m.app.get('second-instance')!({} as never, [] as never)
  expect([m.ventanas.length, m.hecho]).toEqual([2, ['pausar', 'alAbrirVentana']])
})
it('sin compartir: sale del todo', async () => {
  m.comparte = false
  expect(await cerrarLaVentana()).toBe(true)
  expect(m.hecho).not.toContain('pausar')
  expect(m.hecho[0]).toBe('cancel')
  expect(m.hecho).toContain('quit')
})
it('«Seguir bajando»: ni se pausa ni se cierra', async () => {
  m.contesta = 1
  expect(await cerrarLaVentana()).toBe(false)
  expect(m.hecho).toEqual([])
})
