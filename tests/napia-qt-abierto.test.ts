// NAPIA no se queda parada por mirar si SoulseekQt está abierto (apps/napia/electron/ajustes.ts, `info()`; core/sockseek/run.ts):
// si Windows o el antivirus traban tasklist, `info()` vuelve enseguida con lo último que se supo (null si nunca se pudo mirar: no
// «cerrado»), y la pantalla, que espera la mirada, sigue avisando. Con las piezas de verdad y Electron y tasklist de mentira.
import type { ExecFileException } from 'node:child_process'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SockseekInfo } from '@paila/shared/napia'
import { escenario, type Datos } from './napia-cuenta-electron'

type Contesta = (e: ExecFileException | null, out: string) => void
const datos = vi.hoisted((): Datos => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }))
/** Las miradas en camino (cada una contesta cuando el test quiere) y lo que se corrió esperando parado. */
const m = vi.hoisted(() => ({ miradas: [] as Contesta[], parados: [] as { cmd: string; timeout?: number }[], trabado: false }))
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
vi.mock('node:child_process', async (original) => {
  const p = (await import('./napia-cuenta-electron')).procesos(datos, await original())
  const execFile = (f: string, args: string[], o: unknown, cb: Contesta) => { if (f === 'tasklist') m.miradas.push(cb); else p.execFile(f, args, o, cb) }
  const spawnSync = (f: string, args: string[], o?: { timeout?: number }) => {
    m.parados.push({ cmd: f, timeout: o?.timeout })
    return m.trabado ? { ...p.spawnSync(f, args), status: null, error: new Error('ETIMEDOUT') } : p.spawnSync(f, args)
  }
  return { ...p, default: { ...p.default, execFile, spawnSync }, execFile, spawnSync }
})

const e = escenario(datos), ABIERTO = '"SoulseekQt.exe","4321","Console","1","90.000 KB"\r\n', CERRADO = 'INFO: No tasks are running\r\n'
const noContesto = Object.assign(new Error('se cortó por tiempo'), { killed: true }) as ExecFileException
beforeEach(() => { e.empezar(); m.miradas.length = 0; m.parados.length = 0; m.trabado = false })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); e.terminar() })
afterAll(e.limpiar)

const abrir = async () => {
  vi.resetModules(); datos.canales.clear()
  const { registerAjustes } = await import('../apps/napia/electron/ajustes')
  const { info } = registerAjustes({ win: () => null, initialList: null })
  return { info, pantalla: () => datos.canales.get('napia:info')!(null) as Promise<SockseekInfo> }
}
const contestar = async (out: string, error: ExecFileException | null = null) => { await vi.waitFor(() => expect(m.miradas.length).toBeGreaterThan(0)); m.miradas.shift()!(error, out); await new Promise((r) => setTimeout(r, 0)) }

describe.runIf(process.platform === 'win32')('SoulseekQt abierto, sin parar a NAPIA', () => {
  it('con tasklist trabado, `info()` vuelve enseguida: «no se sabe», no «cerrado», y una sola mirada en camino', async () => {
    const n = await abrir()
    expect(n.info().soulseekQtOpen).toBeNull()
    expect(n.info().soulseekQtOpen).toBeNull()
    expect(m.miradas).toHaveLength(1)
    expect(m.parados.filter((x) => x.cmd === 'tasklist')).toEqual([]) // nunca parado
    await contestar(ABIERTO)
    expect(n.info().soulseekQtOpen).toBe(true)
  })

  it('la pantalla espera la mirada: avisa si está abierto y deja de avisar cuando se cierra', async () => {
    const n = await abrir()
    let llego = false
    const primera = n.pantalla().then((i) => { llego = true; return i })
    await new Promise((r) => setTimeout(r, 50))
    expect(llego).toBe(false)
    await contestar(ABIERTO)
    expect((await primera).soulseekQtOpen).toBe(true)
    const segunda = n.pantalla()
    await contestar(CERRADO)
    expect((await segunda).soulseekQtOpen).toBe(false)
  })

  it('lo viejo se sigue diciendo mientras se mira de nuevo por detrás; si esa mirada no contesta, no se da por cerrado', async () => {
    const n = await abrir(), hora = Date.now()
    n.info(); await contestar(ABIERTO)
    const reloj = vi.spyOn(Date, 'now').mockReturnValue(hora + 60_000)
    expect(n.info().soulseekQtOpen).toBe(true)
    await contestar('', noContesto)
    expect(n.info().soulseekQtOpen).toBe(true)
    await contestar(CERRADO)
    expect(n.info().soulseekQtOpen).toBe(false)
    reloj.mockRestore()
  })

  it('la mirada termina siempre, aunque tasklist no conteste ni se deje cortar', async () => {
    const { programaAbierto } = await import('@paila/core/sockseek/run')
    vi.useFakeTimers()
    const p = programaAbierto('SoulseekQt.exe')
    await vi.advanceTimersByTimeAsync(16_000)
    expect(await p).toBeNull()
  })

  it('lo que sí se espera parado (cortar sockseek, ver si PAILA está abierta) tiene tope; si taskkill se traba, corta igual', async () => {
    const { killTree, isWindowOpen } = await import('@paila/core/sockseek/run')
    const matar = vi.spyOn(process, 'kill').mockReturnValue(true)
    killTree(4_000_000_001); isWindowOpen('PAILA')
    expect(m.parados).toEqual([{ cmd: 'taskkill', timeout: 5_000 }, { cmd: 'tasklist', timeout: 5_000 }])
    expect(matar).not.toHaveBeenCalled()
    m.trabado = true
    killTree(4_000_000_001)
    expect(matar).toHaveBeenCalledWith(4_000_000_001)
  })
})
