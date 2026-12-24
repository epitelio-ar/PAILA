// La cuenta de Soulseek al arrancar NAPIA, con sus piezas de verdad (electron/cuenta.ts, correr.ts, red.ts, segundo-plano.ts),
// Electron de mentira y sin abrir ningún programa (E153, segunda y tercera vuelta):
// - todo lo que lanza un sockseek que entra a Soulseek espera a que el cofre esté abierto: la conexión única (arrancando con
//   Windows en la bandeja se prendía antes de «ready» y salía sin la cuenta), el sockseek suelto y «Ver qué hay en la red»;
// - si el cofre no contesta, no se lanza nada sin cuenta y se dice; compartir sin ventana lo espera sin tope (no abre una
//   ventana por un disco lento) y, si la cuenta guardada no abrió, no prende nada y ahí sí se muestra la ventana;
// - el cliente `--remote` no lleva la cuenta en su ambiente: la tiene el servidor;
// - el servidor no se rearma de más cuando, al abrir la cuenta, NAPIA le saca la contraseña a la config.
// Cada `sesion()` es NAPIA abierta de nuevo sobre la misma carpeta (tests/napia-cuenta-electron.ts). El cofre es solo de Windows.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONF, CUENTA, V, deLaCuenta, escenario, pausa, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted((): Datos => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }))
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
vi.mock('node:child_process', async (original) => (await import('./napia-cuenta-electron')).procesos(datos, await original()))
vi.mock('@paila/core/sockseek/servidor', async (original) => (await import('./napia-cuenta-electron')).servidor(datos, await original()))

const e = escenario(datos), { sesion, poner, config, archivo } = e
const servidores = () => datos.lanzados.filter((x) => x.args[0] === 'daemon')
beforeEach(e.empezar)
afterEach(() => { vi.useRealTimers(); e.terminar() })
afterAll(async () => { await pausa(300); e.limpiar() }) // el registro del servidor se abre por detrás: que termine antes de borrar la carpeta

describe.runIf(process.platform === 'win32')('lo que lanza sockseek espera a que la cuenta esté abierta', () => {
  it('arrancando en la bandeja con la cuenta ya guardada: la conexión única no se prende antes de «ready» y sale con la cuenta; el cliente --remote no la lleva', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    expect(fs.existsSync(config())).toBe(false)

    const s = await sesion(true)
    const motor = s.motorDe('sockseek.exe', null, { listenPort: 50000, version: V })
    expect(motor.cuenta).toBeUndefined()
    const prendiendo = s.urlServidor(motor) // lo que hace compartir al arrancar con --bandeja (segundo-plano.ts)
    await pausa(120)
    expect(datos.lanzados).toEqual([]) // todavía no hay cofre: no se lanza nada
    s.soltar()
    const base = await prendiendo
    expect(base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(datos.lanzados).toHaveLength(1)
    expect(datos.lanzados[0].args.slice(0, 2)).toEqual(['daemon', '--server-port'])
    expect(deLaCuenta(datos.lanzados[0].env)).toEqual(CUENTA)
    expect(JSON.stringify(datos.lanzados[0].args)).not.toMatch(/pepita|Secreta1/)

    // una bajada por esa conexión: el mismo servidor (la cuenta no cambió) y un cliente --remote sin la cuenta
    await s.correr('sockseek.exe', ['--algo'], [], () => {}, { version: V, motor }).done
    expect(datos.lanzados).toHaveLength(2)
    const cliente = datos.lanzados[1]
    expect(cliente.args.slice(0, 2)).toEqual(['--remote', base])
    expect(cliente.env.SOCKSEEK_REMOTE_API_KEY).toBe(datos.lanzados[0].env.SOCKSEEK_DAEMON_API_KEY)
    expect(deLaCuenta(cliente.env)).toEqual({})
    expect(JSON.stringify(cliente.args)).not.toMatch(/pepita|Secreta1/)

    // si cambia la cuenta, la próxima bajada rearma el servidor con la nueva
    await poner('pepita', 'Otra2')
    await s.correr('sockseek.exe', ['--algo'], [], () => {}, { version: V, motor }).done
    expect(servidores()).toHaveLength(2)
    expect(deLaCuenta(servidores()[1].env)).toEqual({ ...CUENTA, SOCKSEEK_PASSWORD: 'Otra2' })
    expect(deLaCuenta(datos.lanzados.at(-1)!.env)).toEqual({})
    await s.servidorSockseek().apagar()
  })

  it('el sockseek suelto (sin la conexión única) lanzado antes de «ready»: también espera y lleva la cuenta', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    const s = await sesion(true)
    const r = s.correr('sockseek.exe', ['--algo'], [], () => {}) // como la tanda que se retoma sola al abrir, o --bajar
    await pausa(120)
    expect(datos.lanzados).toEqual([])
    s.soltar()
    await r.done
    expect(datos.lanzados).toHaveLength(1)
    expect(datos.lanzados[0]).toMatchObject({ command: 'sockseek.exe', args: ['--algo'] })
    expect(deLaCuenta(datos.lanzados[0].env)).toEqual(CUENTA)
  })

  it('«Ver qué hay en la red» sin la conexión única: el sockseek que entra solo espera la cuenta y la lleva en su ambiente, no en sus argumentos', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    process.env.NAPIA_SIN_SERVIDOR = '1'
    const s = await sesion(true)
    const { registerRed } = await import('../apps/napia/electron/red')
    registerRed(() => ({ exe: 'sockseek.exe', version: V, config: null, repite: true, hasUser: true, hasPass: true }) as never)
    const mirando = datos.canales.get('napia:enLaRed')!(null, 'pepita la pistolera')
    await pausa(150)
    expect(datos.lanzados).toEqual([])
    s.soltar()
    await mirando
    expect(datos.lanzados).toHaveLength(1)
    expect(datos.lanzados[0].command).toBe('sockseek.exe')
    expect(datos.lanzados[0].args).not.toContain('--remote')
    expect(deLaCuenta(datos.lanzados[0].env)).toEqual(CUENTA)
    expect(JSON.stringify(datos.lanzados[0].args)).not.toMatch(/Secreta1|--user|--pass/)
  })

  it('si el cofre no contesta: la pantalla sigue (con su tope), pero no se lanza ningún sockseek sin cuenta, y se dice; cuando contesta, anda', async () => {
    e.cuentaAuto(true)
    const s = await sesion(true)
    const t = Date.now()
    expect(await s.cuentaLista(80)).toBe(false)
    expect(Date.now() - t).toBeLessThan(2000)
    expect(s.cuentaDelMotor()).toBeNull()
    expect(fs.existsSync(archivo())).toBe(false)
    expect(fs.existsSync(config())).toBe(false)

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const motor = s.motorDe('sockseek.exe', null, { version: V })
    const servidor = s.urlServidor(motor).then(() => null, (x: Error) => x)
    const suelta = s.correr('sockseek.exe', ['--algo'], [], () => {})
    await vi.advanceTimersByTimeAsync(31_000)
    expect((await servidor)?.message).toContain('NAPIA todavía no pudo abrir tu cuenta de Soulseek')
    await suelta.done
    expect(suelta.progress.problem).toMatchObject({ kind: 'noArranco', text: expect.stringContaining('NAPIA todavía no pudo abrir tu cuenta de Soulseek') })
    expect(datos.lanzados).toEqual([])
    vi.useRealTimers()
    // contestó: lo que se pida ahora sale, con su cuenta
    s.soltar()
    expect(await s.cuentaLista()).toBe(true)
    await s.correr('sockseek.exe', ['--algo'], [], () => {}).done
    expect(datos.lanzados).toHaveLength(1)
    expect(deLaCuenta(datos.lanzados[0].env).SOCKSEEK_USERNAME).toMatch(/^napia/)
  })
})

describe.runIf(process.platform === 'win32')('el reinicio por lo privado (D215) espera la cuenta como cualquier otro', () => {
  const sinCofre = () => { let soltar = () => {}; datos.listo = new Promise<void>((r) => { soltar = r }); return soltar }

  it('con la conexión prendida: no rearma hasta que la cuenta contesta, y el servidor nuevo sale con la cuenta y la lista nueva', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    const s = await sesion()
    expect(await s.rearmarServidor('h1')).toBeNull() // sin servidor prendido no prende ninguno
    expect(datos.lanzados).toEqual([])
    const base = await s.urlServidor({ ...s.motorDe('sockseek.exe', null, { version: V }), fuera: 'h0' })
    expect(servidores()).toHaveLength(1)
    expect(await s.rearmarServidor('h0')).toBe(base) // la misma lista: sirve el que está
    expect(servidores()).toHaveLength(1)

    const soltar = sinCofre() // la cuenta no contesta (otro pedido la tiene ocupada)
    const rearmando = s.rearmarServidor('h1')
    await pausa(120)
    expect(servidores()).toHaveLength(1)
    expect(s.servidorSockseek().prendido?.motor.fuera).toBe('h0')
    soltar()
    expect(await rearmando).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    expect(servidores()).toHaveLength(2)
    expect(deLaCuenta(servidores()[1].env)).toEqual(CUENTA)
    expect(JSON.stringify(servidores()[1].args)).not.toMatch(/pepita|Secreta1/)
    expect(s.servidorSockseek().prendido?.motor).toMatchObject({ fuera: 'h1', cuenta: { ambiente: CUENTA } })
    await s.servidorSockseek().apagar()
  })

  it('si mientras espera la cuenta la conexión se apaga, no prende ninguna (no vuelve a compartir lo que se apagó)', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    const s = await sesion()
    await s.urlServidor({ ...s.motorDe('sockseek.exe', null, { version: V }), fuera: 'h0' })
    const soltar = sinCofre()
    const rearmando = s.rearmarServidor('h1')
    await pausa(50)
    await s.servidorSockseek().apagar()
    soltar()
    expect(await rearmando).toBeNull()
    expect(servidores()).toHaveLength(1)
    expect(s.servidorSockseek().prendido).toBeNull()
  })
})

describe.runIf(process.platform === 'win32')('compartir con la ventana cerrada (la bandeja)', () => {
  const info = (s: { estado: () => object }) => () => ({ exe: 'sockseek.exe', version: V, config: null, listenPort: null, ...s.estado() }) as never
  const opciones = () => ({}) as never

  it('con la cuenta guardada: prende la conexión única, con la cuenta', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    const s = await sesion(true)
    const { prenderCompartir } = await import('../apps/napia/electron/segundo-plano')
    const prendiendo = prenderCompartir(info(s), opciones)
    await pausa(120)
    expect(datos.lanzados).toEqual([])
    s.soltar()
    expect(await prendiendo).toBe(true)
    expect(servidores()).toHaveLength(1)
    expect(deLaCuenta(servidores()[0].env)).toEqual(CUENTA)
    await s.servidorSockseek().apagar()
  })

  it('si la cuenta guardada no abrió, no prende un servidor sin cuenta (ni con la vieja de la config): main.ts muestra la ventana', async () => {
    fs.mkdirSync(archivo().replace(/[^\\/]+$/, ''), { recursive: true })
    fs.writeFileSync(archivo(), '{ "usuario": "pepita", "cla')
    e.escribirConf(CONF.replace('password = Secreta1\r\n', ''))
    const s = await sesion()
    const { prenderCompartir } = await import('../apps/napia/electron/segundo-plano')
    expect(await prenderCompartir(info(s), opciones)).toBe(false)
    expect(datos.lanzados).toEqual([])
    expect(s.estado()).toMatchObject({ cuentaNoAbre: true })
    // el arranque en la bandeja muestra la ventana solo en ese caso: con la misma pregunta que usa compartir
    expect(await s.cuentaNoAbrio(info(s))).toBe(true)
    const main = fs.readFileSync('apps/napia/electron/main.ts', 'utf8')
    expect(main).toMatch(/if \(segundo\.alArrancarOculta\(\) === 'salir'\) \{ app\.quit\(\); return \}\n[^\n]*\n\s+void cuentaNoAbrio\(\(\) => napia\.ajustes\.info\(\)\)\.then\(\(no\) => \{ if \(no && !win\) crearVentana\(\) \}\)/)
    expect(main).not.toMatch(/cuentaLista|cuentaAbierta/)
  })

  it('si el cofre tarda más que el tope de la pantalla: ni ventana ni servidor sin cuenta; se lo sigue esperando y, cuando contesta, compartir prende solo', async () => {
    await sesion()
    await poner('pepita', 'Secreta1')
    const s = await sesion(true)
    const { prenderCompartir } = await import('../apps/napia/electron/segundo-plano')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let prendio: boolean | null = null, aviso: boolean | null = null
    const prendiendo = prenderCompartir(info(s), opciones).then((v) => (prendio = v))
    const mirando = s.cuentaNoAbrio(info(s)).then((v) => (aviso = v)) // lo que espera main.ts para mostrar la ventana
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect([prendio, aviso]).toEqual([null, null]) // diez minutos después: sigue esperando, sin fallar y sin ventana
    expect(datos.lanzados).toEqual([])
    vi.useRealTimers()
    s.soltar() // el cofre contestó
    expect(await prendiendo).toBe(true)
    expect(await mirando).toBe(false)
    expect(servidores()).toHaveLength(1)
    expect(deLaCuenta(servidores()[0].env)).toEqual(CUENTA)
    await s.servidorSockseek().apagar()
  })

  it('doble falla: sockseek no contestó su versión a tiempo y la cuenta guardada no abre; igual no sale un servidor sin cuenta, y se muestra la ventana', async () => {
    const exe = path.join(datos.carpeta, 'bin', 'sockseek.exe')
    fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, '')
    process.env.NAPIA_SOCKSEEK = exe
    e.escribirConf(CONF.replace('password = Secreta1\r\n', ''))
    fs.mkdirSync(path.dirname(archivo()), { recursive: true })
    fs.writeFileSync(archivo(), '{ "usuario": "pepita", "cla')
    datos.sinVersionEnFondo = true // por detrás no se supo la versión: la primera mirada de la cuenta no sabe que va por el cofre
    vi.resetModules(); datos.canales.clear(); datos.lanzados.length = 0
    const { registerAjustes } = await import('../apps/napia/electron/ajustes'), cuenta = await import('../apps/napia/electron/cuenta')
    const a = registerAjustes({ win: () => null, initialList: null })
    expect(await cuenta.cuentaLista()).toBe(true) // la cuenta «al día» sin haber abierto el cofre (todavía sin versión)
    const { prenderCompartir } = await import('../apps/napia/electron/segundo-plano')
    expect(await prenderCompartir(a.info, a.opciones)).toBe(false)
    expect(datos.lanzados).toEqual([])
    expect(a.info()).toMatchObject({ version: V, cuentaNoAbre: true })
    expect(await cuenta.cuentaNoAbrio(a.info)).toBe(true) // y main.ts muestra la ventana
  })
})

describe.runIf(process.platform === 'win32')('el servidor y la fecha de la config', () => {
  it('si al abrir la cuenta NAPIA le saca la contraseña a la config (el segundo tiempo), el servidor arranca con la fecha nueva y no se rearma de más', async () => {
    e.cuentaAuto(true)
    e.escribirConf()
    await (await sesion()).cuentaLista() // primer tiempo: sellada; la config, intacta
    fs.utimesSync(config(), new Date(Date.now() - 3_600_000), new Date(Date.now() - 3_600_000))
    const s = await sesion(true)
    const motor = () => s.motorDe('sockseek.exe', config(), { version: V })
    const prendiendo = s.urlServidor(motor()) // el motor se armó con la fecha de antes de abrir la cuenta
    s.soltar()
    await prendiendo
    expect(fs.readFileSync(config(), 'utf8')).toBe(CONF.replace('password = Secreta1\r\n', ''))
    expect(deLaCuenta(servidores()[0].env)).toEqual(CUENTA)
    await s.urlServidor(motor())
    await s.correr('sockseek.exe', ['--algo'], [], () => {}, { version: V, motor: motor() }).done
    expect(servidores()).toHaveLength(1)
    // si la config cambia de verdad después, sí se rearma
    fs.utimesSync(config(), new Date(Date.now() + 60_000), new Date(Date.now() + 60_000))
    await s.urlServidor(motor())
    expect(servidores()).toHaveLength(2)
    await s.servidorSockseek().apagar()
  })
})
