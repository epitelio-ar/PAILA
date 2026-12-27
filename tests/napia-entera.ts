// NAPIA entera para los tests: el proceso principal (apps/napia/electron/ipc.ts) con el sockseek de mentira. Sin red ni ventanas:
// electron, el router, las notas y los ajustes van inventados. La usan napia-cierre.test.ts y napia-cierre-justo.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, vi } from 'vitest'
import type { EntradaHistorial, NapiaList, NapiaOptions, RunStatus, TandaEstado } from '@paila/shared/napia'

const deEntrada = vi.hoisted(() => ({ datos: '', fotoAlAvisar: '', env: {} as Record<string, string>, pedidos: new Map<string, (...a: unknown[]) => unknown>(), corridas: 0, romper: { tropiezos: false, limpiar: false }, revisar: null as null | ((f: string) => Promise<unknown>), fallas: [] as string[], ajustes: { leidos: true, cuando: [] as (() => void)[] } }))
/** Lo que cada test le dice al sockseek de mentira y a lo inventado, y lo que quedó anotado. */
export const guion = deEntrada
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => guion.datos, on: () => {} }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {}, ipcMain: { handle: () => {} }, utilityProcess: {} }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: (canal: string, fn: (...a: unknown[]) => unknown) => { guion.pedidos.set(canal, fn) } }))
vi.mock('../apps/napia/electron/notas', () => ({ registerNotas: () => {}, tropiezoNapia: () => {}, tropiezosDeLista: () => { if (guion.romper.tropiezos) throw new Error('no se pudo escribir') } }))
vi.mock('../apps/napia/electron/calidad', () => ({ revisorDeCalidad: () => ({ revisar: guion.revisar, cerrar: async () => {} }) }))
// los avisos a PAILA, con su archivo de verdad; `fotoAlAvisar`: cómo quedan los datos si la PC se apaga justo antes de avisar
vi.mock('../apps/napia/electron/enlace', async () => {
  const { faltaSuFin, finesGuardados } = await import('@paila/core/sockseek/fines')
  return { enlazarConPaila: () => {
    const g = finesGuardados(guion.datos)
    return { mirarDeNuevo: () => {}, sinAvisar: (e: EntradaHistorial | undefined) => faltaSuFin(g.leer(), e), termino: (f: object) => {
      if (guion.fotoAlAvisar) { fs.cpSync(guion.datos, guion.fotoAlAvisar, { recursive: true }); guion.fotoAlAvisar = '' }
      g.sumar([{ ...f, hora: Math.max(Date.now(), (g.leer().at(-1)?.hora ?? 0) + 1) } as never])
    } }
  } }
})
vi.mock('../apps/napia/electron/huellas', () => ({ huellaTuya: () => null, reconocer: async () => null }))
vi.mock('../apps/napia/electron/puerto', () => ({ routerInfo: () => null, puertoDe: () => ({ abrir: async () => ({ a: { ok: false, motivo: 'sinRouter', detalle: '-', router: null }, red: { gateway: null, ipLocal: null }, compartida: false }), afuera: () => {} }) }))
vi.mock('../apps/napia/electron/red', async () => { const { Presupuesto } = await import('@paila/core/sockseek/presupuesto'); return { miradoPara: () => null, registerRed: () => new Presupuesto() } })
vi.mock('@paila/core/sockseek/firewall-sistema', async (orig) => ({ ...await orig<object>(), leerFirewall: async () => null }))
vi.mock('@paila/core/sockseek/router', async (orig) => ({ ...await orig<object>(), hayConexion: async () => true, probarDesdeAfuera: async () => null }))
vi.mock('@paila/core/fallas', async (orig) => ({ ...await orig<object>(), anotarFalla: (donde: string) => { guion.fallas.push(donde) } }))
vi.mock('@paila/core/sockseek/carpetas', async (orig) => { const m = await orig<typeof import('@paila/core/sockseek/carpetas')>(); return { ...m, limpiarAMedias: (d: string[]) => { if (guion.romper.limpiar) throw Object.assign(new Error("EPERM: operation not permitted, unlink 'C:\\Users\\x'"), { code: 'EPERM' }); m.limpiarAMedias(d) } } })
vi.mock('../apps/napia/electron/ajustes', () => ({
  registerAjustes: () => {
    const info = () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: true, config: null, hasUser: true, hasPass: true, listenPort: 50_000 })
    const OPC = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false, otraVuelta: false } as unknown as NapiaOptions
    return { load: () => ({}), cambiar: () => {}, guardarOpciones: () => {}, leidos: (f: () => void) => { if (!guion.ajustes.leidos) guion.ajustes.cuando.push(f); return guion.ajustes.leidos }, datos: () => ({ datos: [], ajustes: 0 }), info, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), confirmado: true }), pailaLib: () => null, opciones: () => OPC }
  },
}))
vi.mock('../apps/napia/electron/correr', async () => {
  const { SockseekRun } = await import('@paila/core/sockseek/run'), { RegistroFlujo } = await import('@paila/core/sockseek/registro-flujo'), { LENTITUD } = await import('@paila/core/sockseek/lentitud')
  return {
    correr: (_exe: string, args: string[], filas: never[], avisar: () => void) => { guion.corridas++; return new SockseekRun({ command: process.execPath, args: [FALSO, ...args], env: { ...process.env, ...guion.env } }, filas, avisar) },
    extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined, muestrasDe: () => null, lentitud: () => LENTITUD, atasco: () => ({ espera: 60_000 }), servidorSockseek: () => ({ conexion: async () => 'sinServidor' }),
    registroDe: (lista: string) => new RegistroFlujo(path.join(guion.datos, 'registro-bajadas'), lista),
  }
})

afterEach(() => {
  if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true })
  Object.assign(guion, { datos: '', fotoAlAvisar: '', env: {}, corridas: 0, revisar: null, romper: { tropiezos: false, limpiar: false }, fallas: [], ajustes: { leidos: true, cuando: [] } })
})
export const lista = (name: string, ...titulos: string[]): NapiaList => ({ name, source: 'x', skipped: [], tracks: titulos.map((title) => ({ artist: 'Virus', title, album: null, duration: null })) }) as unknown as NapiaList
/** Abre NAPIA (otra vez, con lo que haya quedado en sus datos). */
export async function abrir() {
  guion.datos ||= fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cierre-'))
  vi.resetModules(); guion.pedidos.clear()
  const { registerNapia } = await import('../apps/napia/electron/ipc')
  const napia = registerNapia({ win: () => null, initialList: null })
  const pide = <R,>(canal: string, ...a: unknown[]) => guion.pedidos.get(`napia:${canal}`)!(null, ...a) as R
  return { napia, pide, tanda: () => pide<TandaEstado>('tanda'), estado: () => pide<RunStatus>('status'), historial: () => pide<EntradaHistorial[]>('historial'), como: () => pide<TandaEstado>('tanda').items.map((i) => `${i.list.name}: ${i.estado}`) }
}
export const hasta = (f: () => boolean, ms = 12_000) => vi.waitFor(() => { if (!f()) throw new Error('todavía no') }, { timeout: ms, interval: 40 })
export const bajados = (n: string) => { const d = path.join(guion.datos, 'NAPIA', n); return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(mp3|flac)$/.test(f)).sort() : [] }
