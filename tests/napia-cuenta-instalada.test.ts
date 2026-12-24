// Quién guarda la cuenta de Soulseek y quién no la toca, con las piezas de verdad del proceso principal y Electron de mentira
// (E153, segunda y tercera vuelta; apps/napia/electron/cuenta.ts, ajustes.ts y apps/paila/electron/abrirnapia.ts):
// - el cofre es **solo de la NAPIA instalada**: una de desarrollo (sin empaquetar) usa la carpeta de datos y la config de verdad,
//   y no puede pasar la cuenta ni tocar nada. Para probar el cofre sin instalar: NAPIA_COFRE_DE_PRUEBA, que vale solo si es
//   exactamente la carpeta de datos en uso;
// - una NAPIA de prueba (NAPIA_USER_DATA, PAILA_PRUEBA u otra carpeta de datos) no escribe la config de sockseek ni usa el cofre;
// - una PAILA de prueba (PAILA_USER_DATA o PAILA_PRUEBA) abre la NAPIA con una carpeta de datos de prueba, nunca con la de verdad,
//   le lee el napia.json a esa (la misma cuenta de los dos lados: core/sockseek/paila.ts) y no crea la Bandeja de verdad;
// - el cableado de ajustes.ts: qué config, qué versión de sockseek y qué `cuentaAuto` le llegan a la cuenta;
// - el archivo de la cuenta: si existe y no se entiende, no cuenta como vacío; lo que se reemplaza sin haber abierto queda aparte.
// Cada `sesion()` es NAPIA abierta de nuevo sobre la misma carpeta (tests/napia-cuenta-electron.ts). El cofre es solo de Windows.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONF, CUENTA, V, escenario, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted((): Datos => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }))
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
vi.mock('node:child_process', async (original) => (await import('./napia-cuenta-electron')).procesos(datos, await original()))

const e = escenario(datos), { sesion, poner, config, archivo } = e
const SIN_CLAVE = CONF.replace('password = Secreta1\r\n', '')
beforeEach(e.empezar)
afterEach(e.terminar)
afterAll(e.limpiar)

describe.runIf(process.platform === 'win32')('el cofre es solo de la NAPIA instalada', () => {
  /** Dos arranques con la cuenta de NAPIA escrita en la config: lo que alcanza para pasarla entera al cofre. */
  const dosArranques = async () => { for (let i = 0; i < 2; i++) await (await sesion()).cuentaLista(); return sesion() }

  it('la instalada, con su carpeta de datos normal: primero sella y guarda; la línea sale en el arranque siguiente', async () => {
    e.cuentaAuto(true); e.escribirConf()
    const s = await sesion()
    await s.cuentaLista()
    expect(s.datosPrestados(false)).toBe(false)
    expect(fs.readFileSync(config(), 'utf8')).toBe(CONF)
    expect(JSON.parse(fs.readFileSync(archivo(), 'utf8'))).toEqual({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/) })
    expect(fs.readFileSync(archivo(), 'utf8')).not.toContain('Secreta1')
    expect(s.cuentaDelMotor()).toBeNull()
    const d = await sesion()
    await d.cuentaLista()
    expect(fs.readFileSync(config(), 'utf8')).toBe(SIN_CLAVE)
    expect(d.cuentaDelMotor()?.ambiente).toEqual(CUENTA)
  })

  it('una NAPIA de desarrollo (sin empaquetar) con la carpeta de datos y la config de verdad: no pasa la cuenta, no saca la línea, no inventa', async () => {
    datos.empaquetada = false
    e.cuentaAuto(true); e.escribirConf()
    const s = await dosArranques()
    await s.cuentaLista()
    expect(s.datosPrestados(false)).toBe(true)
    expect(fs.readFileSync(config(), 'utf8')).toBe(CONF)
    expect(fs.existsSync(archivo())).toBe(false)
    expect(s.estado()).toMatchObject({ cuentaDePrueba: true })
    // ni con la cuenta ya pasada por la instalada: la de desarrollo no la abre ni la pisa, y no inventa otra en la config
    datos.empaquetada = true
    await dosArranques()
    const guardada = fs.readFileSync(archivo(), 'utf8')
    datos.empaquetada = false
    const d = await dosArranques()
    await d.cuentaLista()
    expect(fs.readFileSync(config(), 'utf8')).toBe(SIN_CLAVE)
    expect(fs.readFileSync(archivo(), 'utf8')).toBe(guardada)
    expect(d.cuentaDelMotor()).toBeNull()
  })

  it('NAPIA_COFRE_DE_PRUEBA vale solo si es exactamente la carpeta de datos en uso; con otra, o con NAPIA_USER_DATA, no hace nada', async () => {
    datos.empaquetada = false
    e.cuentaAuto(true); e.escribirConf()
    for (const otra of [path.join(datos.carpeta, 'otra', 'NAPIA'), 'NAPIA', '1', datos.carpeta]) {
      process.env.NAPIA_COFRE_DE_PRUEBA = otra
      const s = await dosArranques()
      expect(s.datosPrestados(false), otra).toBe(true)
      expect(fs.existsSync(archivo()), otra).toBe(false)
    }
    process.env.NAPIA_COFRE_DE_PRUEBA = path.join(datos.carpeta, 'NAPIA')
    process.env.NAPIA_USER_DATA = path.join(datos.carpeta, 'NAPIA')
    expect((await dosArranques()).datosPrestados(false)).toBe(true)
    expect(fs.existsSync(archivo())).toBe(false)
    expect(fs.readFileSync(config(), 'utf8')).toBe(CONF)
    // la carpeta de datos en uso, escrita entera: ahí sí (así se prueba el cofre sin instalar)
    delete process.env.NAPIA_USER_DATA
    const s = await dosArranques()
    expect(s.datosPrestados(false)).toBe(false)
    expect(fs.readFileSync(config(), 'utf8')).toBe(SIN_CLAVE)
    expect(fs.readFileSync(archivo(), 'utf8')).toContain('"usuario": "pepita"')
  })
})

describe.runIf(process.platform === 'win32')('una NAPIA de prueba no toca la config de sockseek (es la de verdad de la persona)', () => {
  it('con NAPIA_USER_DATA, con PAILA_PRUEBA o con otra carpeta de datos: ni pasa la cuenta, ni saca la línea, ni inventa, ni usa el cofre', async () => {
    const pruebas: [string, () => void][] = [
      ['NAPIA_USER_DATA', () => { process.env.NAPIA_USER_DATA = path.join(datos.carpeta, 'NAPIA') }],
      ['PAILA_PRUEBA', () => { process.env.PAILA_PRUEBA = path.join(datos.carpeta, 'prueba') }],
      ['otra carpeta de datos', () => { datos.userData = path.join(datos.carpeta, 'otra', 'NAPIA') }],
    ]
    for (const [que, preparar] of pruebas) {
      delete process.env.NAPIA_USER_DATA; delete process.env.PAILA_PRUEBA
      datos.userData = null; e.cuentaAuto(true)
      preparar()
      // con la cuenta en la config: dos arranques y queda letra por letra
      e.escribirConf()
      for (let i = 0; i < 2; i++) { const s = await sesion(); await s.cuentaLista(); expect(s.datosPrestados(false), que).toBe(true); expect(s.cuentaDelMotor(), que).toBeNull() }
      expect(fs.readFileSync(config(), 'utf8'), que).toBe(CONF)
      expect(fs.existsSync(archivo()), que).toBe(false)
      // sin config: no se inventa una cuenta ahí (ni en ningún lado)
      fs.rmSync(config())
      const s = await sesion()
      await s.cuentaLista()
      expect(s.estado(), que).toMatchObject({ hasUser: false, hasPass: false, cuentaDePrueba: true })
      // la que se carga en las dos casillas vale hasta cerrarla: por el ambiente, sin escribir nada
      await poner('prueba', 'DePrueba1')
      expect(s.cuentaDelMotor()?.ambiente, que).toEqual({ SOCKSEEK_USERNAME: 'prueba', SOCKSEEK_PASSWORD: 'DePrueba1' })
      expect(fs.existsSync(config()), que).toBe(false)
      expect(fs.existsSync(archivo()), que).toBe(false)
    }
  })

  it('una PAILA de prueba abre la NAPIA con una carpeta de datos de prueba; la instalada, sin esas variables, la abre igual que siempre', async () => {
    const { abrirNapia, ambienteDeNapia } = await import('../apps/paila/electron/abrirnapia')
    const datosDe = (env: NodeJS.ProcessEnv) => ambienteDeNapia(env).NAPIA_USER_DATA
    expect(datosDe({ PAILA_USER_DATA: 'C:\\copia\\datos' })).toBe(path.join('C:\\copia\\datos', 'napia-datos'))
    expect(datosDe({ PAILA_PRUEBA: 'C:\\prueba' })).toBe(path.join('C:\\prueba', 'napia-datos')) // la misma que pone prueba.ts
    expect(datosDe({ PAILA_PRUEBA: 'C:\\prueba', PAILA_USER_DATA: 'C:\\prueba\\datos' })).toBe(path.join('C:\\prueba', 'napia-datos'))
    expect(datosDe({ PAILA_USER_DATA: 'C:\\copia', NAPIA_USER_DATA: 'D:\\elegida' })).toBe('D:\\elegida')
    const normal = { PATH: 'x', APPDATA: 'C:\\algo' }
    expect(ambienteDeNapia(normal)).toBe(normal) // sin tocar: ni una variable de más
    // y es el ambiente con el que de verdad la lanza
    datos.lanzados.length = 0
    abrirNapia(['lista.csv'])
    expect(datos.lanzados[0].args).toEqual(['--napia', 'lista.csv'])
    expect(datos.lanzados[0].env.NAPIA_USER_DATA).toBeUndefined()
    process.env.PAILA_USER_DATA = path.join(datos.carpeta, 'copia')
    abrirNapia()
    expect(datos.lanzados[1].env.NAPIA_USER_DATA).toBe(path.join(datos.carpeta, 'copia', 'napia-datos'))
    expect(process.env.NAPIA_USER_DATA).toBeUndefined() // solo en la NAPIA hija
  })

  it('esa PAILA de prueba mira a la NAPIA que ella abre (no le lee el napia.json a la de verdad) y no crea la carpeta de la Bandeja de verdad', async () => {
    const { ambienteDeNapia } = await import('../apps/paila/electron/abrirnapia')
    const { crearBandeja, datosDeNapia, napiaJsonCandidates } = await import('@paila/core/sockseek/paila')
    const APPDATA = 'D:\\Datos\\Roaming'
    // una sola cuenta para los dos lados: con qué carpeta se abre a NAPIA y dónde se le lee el napia.json
    for (const env of [{ PAILA_USER_DATA: 'C:\\copia' }, { PAILA_PRUEBA: 'C:\\prueba', PAILA_USER_DATA: 'C:\\prueba\\datos' }, { PAILA_USER_DATA: 'C:\\copia', NAPIA_USER_DATA: 'D:\\elegida' }, { NAPIA_USER_DATA: 'D:\\elegida' }, { APPDATA }]) {
      expect(datosDeNapia(env), JSON.stringify(env)).toBe(ambienteDeNapia(env).NAPIA_USER_DATA)
    }
    expect(napiaJsonCandidates(APPDATA, undefined, datosDeNapia({ PAILA_USER_DATA: 'C:\\copia' }))).toEqual([path.join('C:\\copia', 'napia-datos', 'napia.json')])
    // sin esas variables, la de siempre
    expect(datosDeNapia({ APPDATA })).toBeUndefined()
    expect(napiaJsonCandidates(APPDATA, undefined, datosDeNapia({ APPDATA }))).toEqual([path.join(APPDATA, 'NAPIA', 'napia.json')])
    // la Bandeja: una PAILA de prueba no crea carpetas fuera de la suya (la de verdad); si ya está, la puede mirar
    const copia = path.join(datos.carpeta, 'copia'), prueba = path.join(datos.carpeta, 'prueba'), deVerdad = path.join(datos.carpeta, 'Music', 'NAPIA')
    for (const env of [{ PAILA_USER_DATA: copia }, { PAILA_PRUEBA: prueba, PAILA_USER_DATA: path.join(prueba, 'datos') }]) {
      expect(crearBandeja(env, deVerdad)).toBe(false)
      expect(fs.existsSync(deVerdad)).toBe(false)
    }
    expect(crearBandeja({ PAILA_PRUEBA: prueba }, path.join(prueba, 'Descargas NAPIA'))).toBe(true)
    expect(fs.existsSync(path.join(prueba, 'Descargas NAPIA'))).toBe(true)
    expect(crearBandeja({ PAILA_PRUEBA: prueba }, `${prueba}-otra`)).toBe(false) // que el nombre empiece igual no la hace de la prueba
    expect(fs.existsSync(`${prueba}-otra`)).toBe(false)
    expect(crearBandeja({ APPDATA }, deVerdad)).toBe(true) // la PAILA de siempre, como siempre
    expect(fs.existsSync(deVerdad)).toBe(true)
    expect(crearBandeja({ PAILA_USER_DATA: copia }, deVerdad)).toBe(true) // ya está: se mira, no se crea
    // el cableado: en PAILA nadie más calcula la carpeta de NAPIA por su cuenta, y la Bandeja no crea carpetas por otro camino
    const inbox = fs.readFileSync('apps/paila/electron/ipc/inbox.ts', 'utf8')
    expect(inbox.match(/napiaJsonCandidates\(/g)).toHaveLength(1)
    expect(inbox).toContain('napiaJsonCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, datosDeNapia(process.env))')
    expect(inbox.match(/crearBandeja\(process\.env, /g)).toHaveLength(3)
    expect(inbox.match(/fs\.mkdirSync\((?!path\.dirname\()/g)).toBeNull() // las únicas carpetas que crea a mano son las de sus propios archivos
    const dePaila = (fs.readdirSync('apps/paila/electron', { recursive: true }) as string[]).filter((x) => x.endsWith('.ts'))
    const leenLaDeNapia = dePaila.filter((x) => /NAPIA_USER_DATA/.test(fs.readFileSync(path.join('apps/paila/electron', x), 'utf8').replace(/^\s*\/\/.*$/gm, '')))
    expect(leenLaDeNapia.map((x) => x.replace(/\\/g, '/')).sort()).toEqual(['abrirnapia.ts', 'prueba.ts']) // la ponen; nadie la lee para mirar a NAPIA
  })
})

describe.runIf(process.platform === 'win32')('el cableado de ajustes.ts', () => {
  it('a la cuenta le llegan la config que usa sockseek, la versión ya mirada (sin preguntarla de nuevo) y el `cuentaAuto` de napia.json', async () => {
    const exe = path.join(datos.carpeta, 'bin', 'sockseek.exe')
    fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, '')
    process.env.NAPIA_SOCKSEEK = exe
    e.escribirConf()
    fs.mkdirSync(path.dirname(archivo()), { recursive: true })
    fs.writeFileSync(archivo('napia.json'), JSON.stringify({ cuentaAuto: true }))
    const abrir = async () => {
      vi.resetModules(); datos.canales.clear(); datos.lanzados.length = 0
      const { registerAjustes } = await import('../apps/napia/electron/ajustes'), { cuentaDelMotor } = await import('../apps/napia/electron/cuenta')
      registerAjustes({ win: () => null, initialList: null })
      return { info: await datos.canales.get('napia:info')!(null) as Record<string, unknown>, cuentaDelMotor }
    }
    const a = await abrir()
    expect(a.info).toMatchObject({ exe, version: V, config: config(), hasUser: true, hasPass: true, cuentaAuto: true, cuentaEnArchivo: false, cuentaDePrueba: false, cuentaViejaEnArchivo: true })
    expect(fs.readFileSync(config(), 'utf8')).toBe(CONF)
    expect(JSON.parse(fs.readFileSync(archivo(), 'utf8'))).toEqual({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/) })
    expect(a.cuentaDelMotor()).toBeNull()
    const b = await abrir()
    expect(b.info).toMatchObject({ hasUser: true, hasPass: true, cuentaAuto: true, cuentaViejaEnArchivo: false })
    expect(fs.readFileSync(config(), 'utf8')).toBe(SIN_CLAVE)
    expect(b.cuentaDelMotor()?.ambiente).toEqual(CUENTA)
    expect(JSON.stringify(b.info)).not.toMatch(/pepita|Secreta1/) // a la pantalla nunca va la cuenta
    // la cuenta propia puesta en las dos casillas: `cuentaAuto` vuelve a napia.json en falso
    await poner('mia', 'Propia7')
    expect(JSON.parse(fs.readFileSync(archivo('napia.json'), 'utf8'))).toMatchObject({ cuentaAuto: false })
    expect(b.cuentaDelMotor()?.ambiente).toEqual({ SOCKSEEK_USERNAME: 'mia', SOCKSEEK_PASSWORD: 'Propia7' })
  })
})

describe.runIf(process.platform === 'win32')('el archivo de la cuenta', () => {
  it('si existe y no se entiende, no cuenta como vacío: no se inventa otra; al poner una cuenta, lo que había queda aparte', async () => {
    e.cuentaAuto(true)
    fs.mkdirSync(path.dirname(archivo()), { recursive: true })
    for (const [roto, viejo] of [['{ "usuario": "pepita", "cla', 'cuenta-soulseek.viejo.json'], ['[]', 'cuenta-soulseek.viejo-2.json']]) {
      fs.writeFileSync(archivo(), roto)
      const s = await sesion()
      await s.cuentaLista()
      expect(s.estado()).toMatchObject({ hasUser: false, hasPass: false, cuentaNoAbre: true })
      expect(s.cuentaDelMotor()).toBeNull()
      expect(fs.readFileSync(archivo(), 'utf8')).toBe(roto)
      await poner('mia', 'Propia7')
      expect(fs.readFileSync(archivo(viejo), 'utf8')).toBe(roto)
      expect(JSON.parse(fs.readFileSync(archivo(), 'utf8'))).toEqual({ usuario: 'mia', clave: expect.stringMatching(/^dpapi:/) })
      expect(s.estado()).toMatchObject({ hasUser: true, hasPass: true, cuentaNoAbre: false })
      expect(fs.existsSync(archivo('cuenta-soulseek.json.tmp'))).toBe(false)
    }
    // sin archivo, en cambio, no hay nada que perder: se inventa una
    fs.rmSync(archivo())
    const s = await sesion()
    await s.cuentaLista()
    expect(s.cuentaDelMotor()?.ambiente.SOCKSEEK_USERNAME).toMatch(/^napia[a-z2-9]{7}$/)
  })
})
