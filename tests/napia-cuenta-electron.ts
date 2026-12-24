// Lo que comparten los tests de la cuenta de Soulseek que corren las piezas de verdad del proceso principal de NAPIA
// (tests/napia-cuenta-arranque.test.ts y tests/napia-cuenta-instalada.test.ts): un Electron de mentira (con «ready» que se puede
// hacer esperar, la carpeta de datos y si es la NAPIA instalada), ningún programa de verdad (lo que NAPIA lanza se anota, con sus
// argumentos y su ambiente) y el servidor de la conexión única con una API de mentira. Cada test los pone con `vi.mock`, que va
// arriba de todo en su archivo; el estado (`Datos`) lo arma cada uno con `vi.hoisted`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { vi } from 'vitest'

export interface Lanzado { command: string; args: string[]; env: NodeJS.ProcessEnv; pid: number }
export interface Datos {
  carpeta: string; userData: string | null; empaquetada: boolean; listo: Promise<void>
  canales: Map<string, (...a: unknown[]) => unknown>; lanzados: Lanzado[]; hijos: Map<number, { emit: (e: string, c: number) => boolean }>
  /** sockseek no contesta su versión cuando se la preguntan por detrás (la compu muy ocupada); parada, sí. */
  sinVersionEnFondo?: boolean
}

export const V = '3.1.0-napia.13'
export const CONF = '\uFEFF# mi config\r\nusername = pepita\r\npassword = Secreta1\r\n[flac]\r\npref-format = flac\r\n'
export const CUENTA = { SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1' }
export const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const deLaCuenta = (env: NodeJS.ProcessEnv) => Object.fromEntries(Object.entries(env).filter(([k]) => /^SOCKSEEK_(USERNAME|PASSWORD)$/.test(k)))

/** Electron: la carpeta de datos normal de la instalada es <datos de los programas>/NAPIA; `datos.userData` pone otra. */
export function electron(datos: Datos) {
  const dar = (t: string) => Buffer.from([...t].reverse().join(''), 'utf8')
  return {
    app: {
      getPath: (n: string) => (n === 'userData' ? datos.userData ?? `${datos.carpeta}/NAPIA` : datos.carpeta), setPath: () => {}, getName: () => 'NAPIA', on: () => {}, once: () => {},
      whenReady: () => datos.listo, get isPackaged() { return datos.empaquetada }, getPreferredSystemLanguages: () => ['es'], getVersion: () => '0.0.0', setLoginItemSettings: () => {},
    },
    safeStorage: { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async (t: string) => dar(t), decryptStringAsync: async (b: Buffer) => ({ result: dar(b.toString('utf8')).toString('utf8'), shouldReEncrypt: false }) },
    ipcMain: { handle: (c: string, fn: (...a: unknown[]) => unknown) => { datos.canales.set(c, fn) }, on: () => {} },
    BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {}, Menu: {}, nativeImage: {}, Tray: class {}, clipboard: {}, net: {}, protocol: {},
  }
}

/**
 * Ningún programa de verdad: lo que NAPIA lanza se anota. El servidor queda «prendido»; un trabajo termina solo; `--version`
 * contesta la del sockseek que recibe la cuenta por el ambiente. Los números de proceso son imposibles en Windows (impares), por
 * si algo quisiera cerrarlos de verdad.
 */
export function procesos(datos: Datos, real: typeof import('node:child_process')) {
  let pid = 4_000_000_001
  const spawn = (command: string, args: string[], o?: { env?: NodeJS.ProcessEnv }) => {
    const h = Object.assign(new EventEmitter(), { pid: (pid += 2), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true, unref: () => {} })
    datos.lanzados.push({ command, args, env: o?.env ?? {}, pid: h.pid })
    datos.hijos.set(h.pid, h)
    if (args[0] !== 'daemon') setImmediate(() => { h.stdout.end(); h.stderr.end(); h.emit('close', 0) })
    return h
  }
  const salida = (args: readonly string[]) => (args.includes('--version') ? `${V}\n` : '')
  const execFile = (_f: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
    const tarde = datos.sinVersionEnFondo && args.includes('--version')
    setImmediate(() => (tarde ? cb(Object.assign(new Error('no contestó a tiempo'), { killed: true }), '', '') : cb(null, salida(args), '')))
  }
  const spawnSync = (_f: string, args: string[]) => ({ stdout: salida(args), stderr: '', status: 0, error: undefined })
  return { ...real, default: { ...real, spawn, execFile, spawnSync }, spawn, execFile, spawnSync }
}

/** El servidor de la conexión única, el de verdad, con una API de mentira (contesta solo con la clave de la sesión) y sin cerrar nada del sistema. */
export function servidor(datos: Datos, real: typeof import('@paila/core/sockseek/servidor')) {
  class ServidorDePrueba extends real.ServidorSockseek {
    constructor(d: ConstructorParameters<typeof real.ServidorSockseek>[0]) {
      super({
        ...d, esperaArranque: 3000, esSockseek: () => false,
        matar: (p: number) => { setImmediate(() => datos.hijos.get(p)?.emit('close', 1)) },
        fetch: (async (_url: string, init?: { headers?: Record<string, string> }) => (init?.headers?.['X-Sockseek-Key'] === datos.lanzados.findLast((x) => x.args[0] === 'daemon')?.env.SOCKSEEK_DAEMON_API_KEY
          ? { ok: true, json: async () => ({}) } : { ok: false, status: 401, json: async () => ({}) })) as never,
      })
    }
  }
  return { ...real, ServidorSockseek: ServidorDePrueba }
}

const AMBIENTE = ['PORTABLE_EXECUTABLE_DIR', 'NAPIA_SOCKSEEK', 'NAPIA_SOCKSEEK_FALSO', 'NAPIA_SIN_SERVIDOR', 'NAPIA_USER_DATA', 'PAILA_USER_DATA', 'PAILA_PRUEBA', 'NAPIA_SIN_CUENTA_AUTO', 'NAPIA_EXTRA_ARGS',
  'NAPIA_COFRE_DE_PRUEBA', 'NAPIA_RED_GRABADA', 'NAPIA_RED_PRUEBA', 'PAILA_IDIOMA', 'APPDATA', 'USERPROFILE'] as const

/** Lo de cada test: una carpeta temporal propia, el ambiente limpio (y de vuelta al terminar) y NAPIA abierta las veces que haga falta. */
export function escenario(datos: Datos) {
  const antes = AMBIENTE.map((k) => [k, process.env[k]] as const), carpetas: string[] = []
  let auto = false
  const config = () => path.join(datos.carpeta, 'sockseek', 'sockseek.conf')
  const archivo = (nombre = 'cuenta-soulseek.json') => path.join(datos.userData ?? path.join(datos.carpeta, 'NAPIA'), nombre)
  return {
    config, archivo,
    /** Antes de cada test. La carpeta del usuario y la de los programas también son la temporal: nada mira las de verdad. */
    empezar: () => {
      datos.carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cuenta-arranque-')); carpetas.push(datos.carpeta)
      datos.userData = null; datos.empaquetada = true; datos.listo = Promise.resolve(); datos.canales.clear(); auto = false; datos.sinVersionEnFondo = false
      for (const k of AMBIENTE) delete process.env[k]
      process.env.APPDATA = datos.carpeta; process.env.USERPROFILE = datos.carpeta
    },
    terminar: () => { for (const [k, v] of antes) { if (v === undefined) delete process.env[k]; else process.env[k] = v } },
    limpiar: () => { for (const d of carpetas) fs.rmSync(d, { recursive: true, force: true }) },
    cuentaAuto: (v: boolean) => { auto = v },
    escribirConf: (texto = CONF) => { fs.mkdirSync(path.dirname(config()), { recursive: true }); fs.writeFileSync(config(), texto) },
    poner: (usuario: string, clave: string) => datos.canales.get('napia:ponerCuenta')!(null, usuario, clave),
    /** NAPIA abierta de nuevo sobre la misma carpeta (los módulos, desde cero). `espera`: «ready» no llega hasta `soltar()`. */
    sesion: async (espera = false) => {
      let soltar = () => {}
      datos.listo = espera ? new Promise<void>((r) => { soltar = r }) : Promise.resolve()
      datos.lanzados.length = 0
      vi.resetModules()
      const cuenta = await import('../apps/napia/electron/cuenta'), correr = await import('../apps/napia/electron/correr')
      const c = cuenta.registerCuenta({ config, version: () => V, auto: { leer: () => auto, poner: (v) => { auto = v } }, info: () => ({}) as never })
      return { ...cuenta, ...correr, c, soltar, estado: () => c.estado({ hasUser: false, hasPass: false }) }
    },
  }
}
