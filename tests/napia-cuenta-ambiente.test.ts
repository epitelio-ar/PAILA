// La cuenta de Soulseek que guarda NAPIA le llega a sockseek por el ambiente (E153; cuenta.patch): al servidor de la conexión
// única y a la corrida suelta, sí; al cliente `--remote`, no; por los argumentos (que se ven en la lista de procesos, se anotan en
// el registro y salen en «Ver detalle»), nunca. Si cambia la cuenta, el servidor se rearma. Y una guarda sobre el código de `apps`
// y `packages`: nadie le pasa la cuenta a sockseek por argumentos ni la escribe en un archivo fuera de los lugares previstos.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { ServidorSockseek, argsMotor, sirve, type Motor } from '@paila/core/sockseek/servidor'
import type { CajaDelSistema } from '@paila/core/datos/cofre'

const carpetas: string[] = []
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cuenta-ambiente-')); carpetas.push(d); return d }
afterAll(() => { for (const d of carpetas) fs.rmSync(d, { recursive: true, force: true }) })
const CUENTA = { marca: 'marca-1', ambiente: { SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1' } }
const MOTOR: Motor = { exe: 'sockseek.exe', listenPort: 50000, cuenta: CUENTA }

/** Un servidor de mentira (como el de tests/napia-servidor.test.ts, lo justo): guarda con qué argumentos y ambiente se abrió cada uno. */
function mentira() {
  const hijos: { pid: number; args: string[]; env: NodeJS.ProcessEnv; emit: (e: string, c: number) => void }[] = []
  let pid = 2000
  const spawn = ((_exe: string, args: string[], opts: { env?: NodeJS.ProcessEnv }) => {
    const h = Object.assign(new EventEmitter(), { pid: ++pid, stdout: new PassThrough(), stderr: new PassThrough(), args, env: opts.env ?? {} })
    hijos.push(h as never)
    return h as unknown as ChildProcess
  }) as never
  const fetch = (async (_url: string, init?: { headers?: Record<string, string> }) =>
    (init?.headers?.['X-Sockseek-Key'] === hijos.at(-1)?.env.SOCKSEEK_DAEMON_API_KEY ? { ok: true, json: async () => ({}) } : { ok: false, status: 401, json: async () => ({}) })) as never
  const matar = (p: number) => { const h = hijos.find((x) => x.pid === p); if (h) setImmediate(() => h.emit('close', 1)) }
  return { hijos, deps: { spawn, fetch, matar, esSockseek: () => true, esperaArranque: 500 } }
}

describe('la cuenta en el servidor de la conexión única', () => {
  it('va en el ambiente del servidor, nunca en sus argumentos; el cliente --remote no la lleva', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const base = await s.url(MOTOR)
    expect(base).not.toBeNull()
    expect(m.hijos[0].env).toMatchObject({ SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1', SOCKSEEK_DAEMON_NO_ACTIONS: '1' })
    expect(m.hijos[0].args.join(' ')).not.toMatch(/pepita|Secreta1|marca-1/)
    expect(argsMotor(MOTOR).join(' ')).not.toMatch(/pepita|Secreta1|marca-1/)
    const t = s.trabajo(base!)
    expect(t.env.SOCKSEEK_REMOTE_API_KEY).toBeTruthy()
    expect(Object.keys(t.env)).not.toContain('SOCKSEEK_PASSWORD')
    expect(Object.keys(t.env)).not.toContain('SOCKSEEK_USERNAME')
    expect(JSON.stringify(t.args)).not.toMatch(/pepita|Secreta1/)
    t.terminado()
    await s.apagar()
  })

  it('sin cuenta guardada por NAPIA (la de la config), el ambiente no lleva nada de la cuenta', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    await s.url({ exe: 'sockseek.exe', cuenta: null })
    expect(Object.keys(m.hijos[0].env).filter((k) => /^SOCKSEEK_(USERNAME|PASSWORD)$/.test(k))).toEqual([])
    await s.apagar()
  })

  it('se rearma si cambia la marca de la cuenta, y no si es la misma', async () => {
    const m = mentira(), s = new ServidorSockseek({ carpeta: tmp(), ...m.deps })
    const a = await s.url(MOTOR)
    expect(await s.url({ ...MOTOR, cuenta: { ...CUENTA } })).toBe(a)
    expect(m.hijos).toHaveLength(1)
    await s.url({ ...MOTOR, cuenta: { marca: 'marca-2', ambiente: { SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Otra2' } } })
    expect(m.hijos).toHaveLength(2)
    expect(m.hijos[1].env.SOCKSEEK_PASSWORD).toBe('Otra2')
    // de la cuenta de NAPIA a la de la config (o al revés): también
    await s.url({ ...MOTOR, cuenta: null })
    expect(m.hijos).toHaveLength(3)
    expect(m.hijos[2].env.SOCKSEEK_PASSWORD).toBeUndefined()
    await s.apagar()
    expect(sirve(MOTOR, { ...MOTOR })).toBe(true)
    expect(sirve(MOTOR, { ...MOTOR, cuenta: { ...CUENTA, marca: 'x' } })).toBe(false)
    expect(sirve(MOTOR, { ...MOTOR, cuenta: undefined })).toBe(false)
    expect(sirve({ exe: 'sockseek.exe' }, { exe: 'sockseek.exe', cuenta: null })).toBe(true)
  })
})

// ---- la corrida suelta, con las piezas de verdad de NAPIA (electron/cuenta.ts y correr.ts) y Electron de mentira ----
const datos = vi.hoisted(() => ({ carpeta: '', canales: new Map<string, (...a: unknown[]) => unknown>() }))
vi.mock('electron', () => {
  const caja: CajaDelSistema = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (t) => Buffer.from([...t].reverse().join(''), 'utf8'),
    decryptStringAsync: async (b) => ({ result: [...b.toString('utf8')].reverse().join(''), shouldReEncrypt: false }),
  }
  return {
    // la carpeta de datos normal de la instalada: <datos de los programas>/NAPIA (con otra, sería una NAPIA de prueba)
    app: { getPath: (n: string) => (n === 'userData' ? `${datos.carpeta}/NAPIA` : datos.carpeta), setPath: () => {}, getName: () => 'NAPIA', on: () => {}, once: () => {}, whenReady: () => Promise.resolve(), isPackaged: true },
    safeStorage: caja, ipcMain: { handle: (c: string, fn: (...a: unknown[]) => unknown) => { datos.canales.set(c, fn) }, on: () => {} },
    BrowserWindow: { getAllWindows: () => [] }, dialog: {}, shell: {},
  }
})

/** Un «sockseek» que solo anota con qué argumentos y con qué cuenta en el ambiente lo abrieron. */
const ESPIA = "require('fs').writeFileSync(process.argv.at(-1), JSON.stringify({ args: process.argv.slice(2), usuario: process.env.SOCKSEEK_USERNAME ?? null, clave: process.env.SOCKSEEK_PASSWORD ?? null }))"

// el cofre es solo de Windows (en Mac la cuenta sigue en la config): estas pruebas corren donde corre
describe.runIf(process.platform === 'win32')('la cuenta en la corrida suelta (NAPIA instalada en Windows)', () => {
  it('la que se carga en las dos casillas no se escribe en la config: va al cofre y de ahí al ambiente de sockseek, nunca a sus argumentos', async () => {
    datos.carpeta = tmp()
    const espia = path.join(datos.carpeta, 'espia.cjs'), config = path.join(datos.carpeta, 'conf-de-prueba', 'sockseek.conf')
    fs.writeFileSync(espia, ESPIA)
    const AMBIENTE = ['PORTABLE_EXECUTABLE_DIR', 'NAPIA_SOCKSEEK_FALSO', 'NAPIA_USER_DATA', 'PAILA_PRUEBA'] as const
    const antes = AMBIENTE.map((k) => [k, process.env[k]] as const)
    for (const k of AMBIENTE) delete process.env[k]
    try {
      const { registerCuenta, cuentaDelMotor } = await import('../apps/napia/electron/cuenta')
      const { correr, motorDe } = await import('../apps/napia/electron/correr')
      let auto = true
      registerCuenta({ config: () => config, version: () => '3.1.0-napia.13', auto: { leer: () => auto, poner: (v) => { auto = v } }, info: () => ({}) as never })
      await datos.canales.get('napia:ponerCuenta')!(null, 'pepita', 'Secreta1')
      expect(auto).toBe(false)
      expect(fs.existsSync(config)).toBe(false)
      const guardado = fs.readFileSync(path.join(datos.carpeta, 'NAPIA', 'cuenta-soulseek.json'), 'utf8')
      expect(fs.existsSync(path.join(datos.carpeta, 'NAPIA', 'cuenta-soulseek.json.tmp'))).toBe(false)
      expect(JSON.parse(guardado)).toMatchObject({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/) })
      expect(guardado).not.toContain('Secreta1')

      // la corrida suelta, y la de mentira (NAPIA_SOCKSEEK_FALSO): las dos con la cuenta en el ambiente
      const salida = path.join(datos.carpeta, 'salida.json')
      await correr(process.execPath, [espia, '--algo', salida], [], () => {}).done
      expect(JSON.parse(fs.readFileSync(salida, 'utf8'))).toEqual({ args: ['--algo', salida], usuario: 'pepita', clave: 'Secreta1' })
      process.env.NAPIA_SOCKSEEK_FALSO = espia
      const salida2 = path.join(datos.carpeta, 'salida2.json')
      await correr('no-se-usa.exe', ['--algo', salida2], [], () => {}).done
      expect(JSON.parse(fs.readFileSync(salida2, 'utf8'))).toEqual({ args: ['--algo', salida2], usuario: 'pepita', clave: 'Secreta1' })

      // el servidor: la cuenta va aparte de los argumentos, con una marca que no la deja ver
      // (el motor sale sin cuenta: se la suma `urlServidor` recién con el cofre abierto: tests/napia-cuenta-arranque.test.ts)
      const motor = motorDe('sockseek.exe', null, { version: '3.1.0-napia.13' })
      expect(motor.cuenta).toBeUndefined()
      expect(cuentaDelMotor()?.ambiente).toEqual({ SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1' })
      expect(`${cuentaDelMotor()?.marca} ${JSON.stringify(argsMotor(motor))}`).not.toMatch(/pepita|Secreta1/)

      // una contraseña que no se puede escribir no llega a ningún lado
      await expect(datos.canales.get('napia:ponerCuenta')!(null, 'pepita', ' con espacio')).rejects.toThrow('cuenta')
    } finally {
      for (const [k, v] of antes) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
    }
  })
})

// ---- la guarda: recorre el código de apps y packages ----
const RAIZ = path.join(__dirname, '..')
const codigo = ['apps', 'packages'].flatMap((d) => fs.readdirSync(path.join(RAIZ, d), { recursive: true }).map(String)
  .filter((f) => /\.(ts|tsx|mjs|js|cjs)$/.test(f) && !/(^|[\\/])(node_modules|out|dist|recursos)([\\/]|$)/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/')))
const leer = (f: string) => fs.readFileSync(path.join(RAIZ, f), 'utf8')
const conTexto = (re: RegExp) => codigo.filter((f) => re.test(leer(f))).sort()

describe('guarda: la cuenta de Soulseek no va por argumentos ni queda escrita por cualquiera', () => {
  it('recorre el código de verdad', () => {
    expect(codigo.length).toBeGreaterThan(300)
    for (const f of ['apps/napia/electron/correr.ts', 'apps/napia/electron/red.ts', 'packages/core/sockseek/servidor.ts', 'packages/core/sockseek/args.ts']) expect(codigo).toContain(f)
  })

  it('nadie le pasa a sockseek --user, --pass ni --login (se verían en la lista de procesos)', () => {
    expect(conTexto(/--(user|username|pass|password|login)(?![\w-])/)).toEqual([])
  })

  it('las variables de la cuenta se nombran en un solo lugar, y de ahí salen solo para el sockseek que entra a Soulseek', () => {
    expect(conTexto(/['"]SOCKSEEK_(USERNAME|PASSWORD)['"]/)).toEqual(['packages/core/sockseek/cuenta.ts'])
    expect(conTexto(/\bVAR_(USUARIO|CLAVE)\b/)).toEqual(['packages/core/sockseek/cuenta.ts'])
    expect(conTexto(/\.paraMotor\(/)).toEqual(['apps/napia/electron/cuenta.ts'])
    expect(conTexto(/\b(ambienteConCuenta|cuentaDelMotor)\b/)).toEqual(['apps/napia/electron/correr.ts', 'apps/napia/electron/cuenta.ts', 'apps/napia/electron/red.ts'])
    expect(conTexto(/new CuentaNapia\(/)).toEqual(['apps/napia/electron/cuenta.ts'])
    // el cliente --remote usa el ambiente del servidor (la clave de la sesión), no el de la cuenta
    expect(leer('packages/core/sockseek/servidor.ts')).toMatch(/env: \{ \.\.\.process\.env, SOCKSEEK_REMOTE_API_KEY: this\.clave \?\? '' \}/)
    expect(leer('apps/napia/electron/red.ts')).toContain('env: t?.env ?? ambienteConCuenta()')
  })

  it('la contraseña se escribe en la config de sockseek en un solo lugar (donde no hay cofre), y el guardián no toca el disco por su cuenta', () => {
    // quién arma una línea «password = …» y quién la usa
    expect(conTexto(/`password = \$\{/)).toEqual(['packages/core/sockseek/config.ts'])
    expect(conTexto(/\b(ponerCuenta|configConCuenta)\(/).filter((f) => !/^apps\/napia\/(ui\/src|electron\/preload\.ts)/.test(f))).toEqual(['packages/core/sockseek/config.ts', 'packages/core/sockseek/cuenta.ts'])
    const guardian = leer('packages/core/sockseek/cuenta.ts')
    expect(guardian).not.toMatch(/from 'node:fs'|require\(/)
    // en el guardián, la config se escribe en dos lugares: para sacarle la contraseña, y con la contraseña sin sellar solo en la
    // rama del modo «archivo» (ni en «cofre» ni en una NAPIA de prueba)
    expect(guardian.match(/ponerCuenta\(|configConCuenta\(/g)).toHaveLength(3)
    expect(guardian.match(/conf\.escribir\(/g)).toHaveLength(2)
    expect(guardian).toContain('this.d.conf.escribir(sacarClave(texto))')
    expect(guardian).toMatch(/\} else \{\n[^}]*this\.d\.conf\.escribir\(k\.texto != null \? ponerCuenta\(/)
    // y a napia.json no va nunca: su archivo es aparte, y lo escribe solo electron/cuenta.ts
    expect(conTexto(/cuenta-soulseek\.json/).filter((f) => !f.endsWith('.tsx'))).toEqual(['apps/napia/electron/cuenta.ts'])
    // nadie más escribe un sockseek.conf
    const escribe = /(writeFileSync|writeFile|appendFileSync|copyFileSync|renameSync|openSync|writeSync)\([^\n]*(sockseek\.conf|\bconfig\b|\bconf\b)/
    expect(conTexto(escribe).filter((f) => f.startsWith('apps/napia/') || f.startsWith('packages/core/sockseek/'))).toEqual([])
  })

  it('las funciones del cofre que usa la cuenta esperan a «ready»', () => {
    const t = leer('apps/napia/electron/cuenta.ts')
    expect(t).toContain('await app.whenReady(); await c.alDia(usar)')
    for (const pedido of t.split("pedido('napia:").slice(1)) expect(pedido.split('\n').slice(0, 4).join('\n'), pedido.slice(0, 20)).toContain('await app.whenReady()')
  })

  it('nadie lanza un sockseek que entra a Soulseek sin esperar antes a que la cuenta esté abierta', () => {
    const correr = leer('apps/napia/electron/correr.ts'), red = leer('apps/napia/electron/red.ts')
    // la conexión única se prende por un solo camino, que espera la cuenta y recién ahí se la suma al motor
    expect(conTexto(/\.url\(/).filter((f) => f.startsWith('apps/'))).toEqual(['apps/napia/electron/correr.ts'])
    expect(correr.match(/\.url\(/g)).toHaveLength(1)
    expect(correr).toMatch(/export async function urlServidor\(m: Motor \| \(\(\) => Motor \| null\), esperado = false\): Promise<string \| null> \{\n  await cuentaAbierta\(\)\n  const motor = typeof m === 'function' \? m\(\) : m\n  return motor && servidorSockseek\(\)\.url\(\{ \.\.\.motor, [^\n]*cuenta: cuentaDelMotor\(\) \}, esperado\)\n\}/)
    // el reinicio por lo privado (D215) va por ese mismo camino: no tiene uno propio
    expect(correr).toMatch(/export const rearmarServidor = \(fuera: string\) => urlServidor\(\(\) => \{[^\n]*\}, true\)\n/)
    expect(correr.match(/cuentaDelMotor\(\)/g)).toHaveLength(1)
    // el sockseek suelto: también
    expect(correr.match(/ambienteConCuenta\(/g)).toHaveLength(1)
    expect(correr).toMatch(/async function suelto\([^\n]*\n  await cuentaAbierta\(\)\n  return \{[^\n]*env: ambienteConCuenta\(base\) \}\n\}/)
    expect(red.indexOf('await cuentaAbierta()')).toBeGreaterThan(0)
    expect(red.indexOf('await cuentaAbierta()')).toBeLessThan(red.indexOf('ambienteConCuenta()'))
    // compartir en la bandeja: también, y solo por ese camino (cómo se portan: tests/napia-cuenta-arranque.test.ts)
    expect(leer('apps/napia/electron/segundo-plano.ts')).toMatch(/export async function prenderCompartir\([^\n]*\n  if \(await cuentaNoAbrio\(info\)\) return false\n/)
    // quien lanza usa la espera que tira si el cofre no contestó; la que solo espera es para la pantalla y el arranque
    expect(conTexto(/cuentaLista\(/).filter((f) => f.startsWith('apps/')).sort()).toEqual(['apps/napia/electron/ajustes.ts', 'apps/napia/electron/cuenta.ts'])
    // y la pantalla espera lo mismo, con tope: si el cofre no contesta, sigue
    expect(leer('apps/napia/electron/ajustes.ts')).toContain('await cuentaLista(5_000); return info()')
  })

  it('el archivo de la cuenta se escribe aparte, se baja al disco y recién ahí reemplaza al anterior', () => {
    const t = leer('apps/napia/electron/cuenta.ts')
    expect(t.indexOf('fs.fsyncSync(fd)')).toBeGreaterThan(0)
    expect(t.indexOf('fs.fsyncSync(fd)')).toBeLessThan(t.indexOf('fs.renameSync(destino, archivo)'))
  })
})
