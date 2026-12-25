// La cuenta de Soulseek en Mac (el autor, 25/12/2026; core/sockseek/cuenta.ts, modo «propio»): en un archivo de los datos de NAPIA, sin
// cifrar y solo para el usuario, sin tocar el Llavero ni depender de ~/.config. Lo que ya estaba en la config de sockseek se sigue
// usando y no se toca. Primero el guardián con un disco de mentira; después, el archivo de verdad en una carpeta temporal.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { noSePuedeCompartir } from '@paila/core/sockseek/compartir'
import { CONF, caja, cajaProhibida, cuentaDe, E, mundo, PEPITA, type Mundo } from './napia-cuenta-base'
import { escenario, type Datos } from './napia-cuenta-electron'

const mac = (o: Mundo = {}) => mundo({ plataforma: 'darwin', caja: cajaProhibida, ...o })
const MIA = { usuario: 'nueva', clave: 'Otra9' }
const EN_MAC = (x = {}) => E({ cuentaEnMac: true, ...x })

describe('en Mac, la cuenta va al archivo de NAPIA', () => {
  it('sin ninguna cuenta, inventa una: a su archivo, no a la config, y es la misma al volver a abrir', async () => {
    const m = mac(), c = await m.abrir()
    expect(m.disco).toMatchObject({ conf: null, escrituras: 0, auto: true, guardada: { usuario: expect.stringMatching(/^napia/), clave: expect.stringMatching(/^texto:.{24}$/) } })
    expect(cuentaDe(c)).toMatchObject({ usuario: m.disco.guardada!.usuario })
    expect(m.estado(c)).toEqual(EN_MAC({ cuentaAuto: true }))
    expect(cuentaDe(await m.abrir())).toEqual(cuentaDe(c))
  })

  it('la que ya estaba en la config (propia o inventada) sigue valiendo, no se toca ni se pregunta nada', async () => {
    for (const auto of [true, false]) {
      const m = mac({ conf: CONF, auto })
      await m.abrir()
      const c = await m.abrir()
      expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: null, auto })
      expect(cuentaDe(c)).toBeNull() // la lee sockseek de su config
      expect(m.estado(c)).toEqual(EN_MAC({ cuentaAuto: auto }))
      for (const que of ['cifrar', 'dejar'] as const) expect(await c.responder(que)).toBe(false)
    }
  })

  it('la que se pone en NAPIA manda sobre la de la config, en esta sesión y en las que siguen, y la config queda como estaba', async () => {
    const m = mac({ conf: CONF }), c = await m.abrir()
    await c.poner(MIA, false)
    // la de antes sigue escrita en la config, que NAPIA no toca: la pantalla lo dice
    for (const x of [c, await m.abrir(), await m.abrir()]) { expect(cuentaDe(x)).toEqual(MIA); expect(m.estado(x)).toEqual(EN_MAC({ cuentaLlavero: false, cuentaViejaQueda: 'queda' })) }
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, auto: false })
    // y si después sale de la config, sigue la de NAPIA
    m.disco.conf = null
    const d = await m.abrir()
    expect(cuentaDe(d)).toEqual(MIA)
    expect(m.estado(d)).toEqual(EN_MAC({ cuentaLlavero: false }))
  })

  it('antes de saber la versión de sockseek también va al archivo de NAPIA, nunca a la config', async () => {
    const m = mac({ version: null, inventar: false }), c = await m.abrir()
    await c.poner(MIA, false)
    expect(m.disco).toMatchObject({ conf: null, escrituras: 0, guardada: { usuario: 'nueva' } })
    m.disco.version = '3.1.0-napia.13'
    expect(cuentaDe(await m.abrir())).toEqual(MIA)
  })

  it('si no se puede guardar, vale hasta cerrar NAPIA y se dice; la de antes sigue en su lugar', async () => {
    const m = mac(), c = await m.abrir(), antes = { ...m.disco.guardada }
    m.disco.noGuarda = true
    await c.poner(MIA, false)
    expect(cuentaDe(c)).toEqual(MIA)
    expect(m.estado(c)).toMatchObject({ cuentaSinGuardar: true })
    expect(m.disco.guardada).toEqual(antes)
  })

  it('una sellada en otra compu, o un archivo roto: no se inventa otra encima, se dice, y al poner una lo viejo queda apartado', async () => {
    for (const ilegible of [false, true]) {
      const m = mac({ guardada: { usuario: 'pepita', clave: 'dpapi:AAAA' }, auto: true })
      m.disco.ilegible = ilegible
      const c = await m.abrir()
      expect(m.disco.guardadas).toBe(0)
      expect(m.estado(c)).toMatchObject({ cuentaNoAbre: true })
      await c.poner(PEPITA, false)
      expect(m.disco.apartados).toHaveLength(1)
      expect(cuentaDe(await m.abrir())).toEqual(PEPITA)
    }
  })

  it('lo guardado en claro en una Mac, copiado a Windows, no se usa callado: no abre y se dice', async () => {
    const m = mundo({ guardada: { usuario: 'pepita', clave: 'texto:Secreta1' }, auto: true }), c = await m.abrir()
    expect(cuentaDe(c)).toBeNull()
    expect(m.estado(c)).toMatchObject({ cuentaNoAbre: true })
  })
})

/** Un Llavero de mentira que cuenta cuántas veces lo tocaron; `trabado`: nadie contesta el cartel. */
function llavero() {
  const l = { toques: 0, trabado: false, deja: true }, k = caja()
  const pide = <R>(f: () => Promise<R>): Promise<R> => { l.toques++; return l.trabado ? new Promise(() => {}) : l.deja ? f() : Promise.reject(new Error('no')) }
  return Object.assign(l, { caja: { isAsyncEncryptionAvailable: () => pide(() => k.isAsyncEncryptionAvailable()), encryptStringAsync: (t: string) => pide(() => k.encryptStringAsync(t)), decryptStringAsync: (b: Buffer) => pide(() => k.decryptStringAsync(b)) } })
}
const EN_LLAVERO = { usuario: 'nueva', clave: expect.stringMatching(/^dpapi:/), llavero: true }

describe('en Mac, el Llavero si la persona lo elige', () => {
  it('sin elegirlo no se toca nunca; elegido, al guardar y al ir a bajar o compartir, no al abrir NAPIA', async () => {
    const l = llavero(), m = mac({ caja: l.caja }), c = await m.abrir()
    await c.poner(MIA, false); await c.alDia(true)
    expect(l.toques).toBe(0)
    await c.poner(MIA, false, true)
    expect(m.disco.guardada).toEqual(EN_LLAVERO)
    expect(m.disco.conf).toBeNull()
    l.toques = 0
    const d = await m.abrir()
    expect(m.estado(d)).toEqual(EN_MAC({ cuentaLlavero: true }))
    expect(l.toques).toBe(0)
    expect(cuentaDe(d)).toBeNull()
    await d.alDia(true)
    expect(cuentaDe(d)).toEqual(MIA)
    const una = l.toques
    await d.alDia(true)
    expect(l.toques).toBe(una) // una vez por sesión
  })

  it('la que inventa NAPIA va siempre al archivo', async () => {
    const l = llavero(), m = mac({ caja: l.caja }), c = await m.abrir()
    await c.poner({ usuario: 'napiaaparte', clave: 'Azar' }, true, true)
    expect(await c.mover(true)).toBe(false)
    expect(m.disco.guardada).toEqual({ usuario: 'napiaaparte', clave: 'texto:Azar' })
    expect(l.toques).toBe(0)
  })

  it('pasarla de un lado al otro: queda en uno solo, y es la misma', async () => {
    const l = llavero(), m = mac({ conf: CONF, caja: l.caja }), c = await m.abrir()
    await c.poner(MIA, false)
    expect(await c.mover(true)).toBe(true)
    expect(m.disco.guardada).toEqual({ ...EN_LLAVERO, manda: true })
    expect(JSON.stringify(m.disco.guardada)).not.toContain('Otra9')
    const d = await m.abrir()
    expect(await d.mover(false)).toBe(true) // la abre recién ahora
    expect(m.disco.guardada).toEqual({ usuario: 'nueva', clave: 'texto:Otra9', manda: true })
    expect(cuentaDe(await m.abrir())).toEqual(MIA)
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, apartados: [] })
  })

  it('la Mac dice que no, o nadie contesta: al ponerla vale hasta cerrar y se dice, sin quedar escrita; al pasarla queda donde estaba', async () => {
    for (const falla of [{ deja: false }, { trabado: true }]) {
      const l = llavero(), m = mac({ caja: l.caja, tope: 20, inventar: false }), c = await m.abrir()
      Object.assign(l, falla)
      await c.poner(MIA, false, true)
      expect(cuentaDe(c)).toEqual(MIA)
      expect(m.estado(c)).toMatchObject({ hasUser: true, hasPass: true, cuentaSinGuardar: true })
      expect(m.disco).toMatchObject({ conf: null, guardada: null })
      await c.poner(MIA, false)
      expect(await c.mover(true)).toBe(false)
      expect(m.disco.guardada).toEqual({ usuario: 'nueva', clave: 'texto:Otra9' })
      expect(cuentaDe(c)).toEqual(MIA)
    }
  })

  it('al ir a bajar no abre: no se inventa otra ni vuelve al archivo; se reintenta, o se pone de nuevo', async () => {
    for (const falla of [{ deja: false }, { trabado: true }]) {
      const l = llavero(), m = mac({ caja: l.caja, tope: 20 }), a = await m.abrir()
      await a.poner(MIA, false, true)
      Object.assign(l, falla)
      const c = await m.abrir()
      expect(c.llaveroCerrado).toBe(false)
      await c.alDia(true)
      expect(c.llaveroCerrado).toBe(true)
      expect(cuentaDe(c)).toBeNull()
      expect(m.estado(c)).toMatchObject({ cuentaNoAbre: true, cuentaLlavero: true, hasPass: false })
      expect(m.disco.guardada).toEqual(EN_LLAVERO)
      expect(await c.mover(false)).toBe(false)
      expect(await c.responder('reintentar')).toBe(false)
      Object.assign(l, { deja: true, trabado: false })
      expect(await c.responder('reintentar')).toBe(true)
      expect(c.llaveroCerrado).toBe(false)
      expect(cuentaDe(c)).toEqual(MIA)
    }
  })

  it('si la persona vuelve a pedir bajar se pregunta de nuevo, una vez por pedido; lo que corre solo no insiste', async () => {
    const l = llavero(), m = mac({ caja: l.caja }), a = await m.abrir()
    await a.poner(MIA, false, true)
    l.deja = false; l.toques = 0
    const c = await m.abrir()
    c.volverAPreguntar() // todavía no se le preguntó nada: no cambia nada
    expect(l.toques).toBe(0)
    for (let i = 0; i < 3; i++) await c.alDia(true) // compartir sin ventana, la próxima lista: sola, una vez
    const una = l.toques
    expect(una).toBeGreaterThan(0)
    c.volverAPreguntar()
    expect(l.toques).toBe(una) // el cartel sale al bajar, no antes
    for (let i = 0; i < 3; i++) await c.alDia(true)
    expect(l.toques).toBe(una * 2)
    expect(c.llaveroCerrado).toBe(true)
    expect(m.disco.guardada).toEqual(EN_LLAVERO)
    l.deja = true
    c.volverAPreguntar(); await c.alDia(true)
    expect(cuentaDe(c)).toEqual(MIA)
    const abierta = l.toques
    c.volverAPreguntar(); await c.alDia(true)
    expect(l.toques).toBe(abierta) // ya abierta: no se pregunta más
  })

  it('si la Mac pide volver a cifrar, sigue en el Llavero (y mandando); y si después no contesta, poner otra cuenta no queda esperando', async () => {
    for (const traba of [false, true]) {
      const m = mac({ conf: CONF, caja: caja({ llave: 'K1' }), tope: 20 }), a = await m.abrir()
      await a.poner(MIA, false, true)
      const antes = m.disco.guardada!, k = caja({ llave: 'K2', vieja: 'K1' })
      let abiertas = 0
      // la primera abre y pide volver a cifrar; la segunda, para comprobar lo nuevo, no contesta nunca
      m.disco.caja = { ...k, decryptStringAsync: (b) => (++abiertas > 1 && traba ? new Promise(() => {}) : k.decryptStringAsync(b)) }
      const c = await m.abrir()
      await c.alDia(true)
      expect(cuentaDe(c)).toEqual(MIA)
      expect(m.disco.guardada).toEqual({ ...EN_LLAVERO, manda: true })
      expect(m.disco.guardada!.clave === antes.clave).toBe(traba) // sin comprobar, queda la de antes, que abre
      m.disco.caja = cajaProhibida
      await c.poner(PEPITA, false)
      expect(cuentaDe(c)).toEqual(PEPITA)
    }
  }, 5_000)

  it('si manda la cuenta de la config de sockseek, el Llavero no se abre', async () => {
    const l = llavero(), m = mac({ caja: l.caja }), c = await m.abrir()
    await c.poner(MIA, false, true)
    m.disco.conf = CONF; l.toques = 0
    const d = await m.abrir()
    await d.alDia(true)
    expect(l.toques).toBe(0)
    expect(m.estado(d)).toEqual(EN_MAC())
  })
})

const datos = vi.hoisted(() => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }) as unknown as Datos)
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
const e = escenario(datos)
beforeEach(e.empezar)
afterEach(e.terminar)
afterAll(e.limpiar)

describe.runIf(process.platform === 'darwin')('el archivo de verdad', () => {
  const permisos = (f: string) => (fs.statSync(f).mode & 0o777).toString(8)

  it('solo lo lee el usuario (también lo apartado), sin copia a medio camino, y anda aunque la config no se pueda ni crear', async () => {
    // como en la Mac de la prueba: donde iría la carpeta de sockseek no se puede escribir
    fs.writeFileSync(path.dirname(e.config()), '')
    fs.mkdirSync(path.dirname(e.archivo()), { recursive: true })
    fs.writeFileSync(e.archivo('cuenta-soulseek.json.tmp'), 'de antes', { mode: 0o644 })
    const s = await e.sesion()
    await s.cuentaLista()
    await e.poner('pepita', 'Secreta1')
    expect(permisos(e.archivo())).toBe('600')
    expect(fs.existsSync(e.archivo('cuenta-soulseek.json.tmp'))).toBe(false)
    expect((await e.sesion()).estado()).toMatchObject({ hasUser: true, hasPass: true, cuentaEnMac: true })
    const otra = await e.sesion()
    await otra.cuentaLista()
    expect(otra.cuentaDelMotor()?.ambiente).toEqual({ SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1' })
    fs.writeFileSync(e.archivo(), JSON.stringify({ usuario: 'pepita', clave: 'dpapi:AAAA' }))
    const rota = await e.sesion()
    await rota.cuentaLista()
    await e.poner('pepita', 'Secreta1')
    expect(permisos(e.archivo('cuenta-soulseek.viejo.json'))).toBe('600')
  })

  it('la contraseña no queda en ningún otro archivo de los datos de NAPIA, tampoco cuando falla; y esa carpeta no se comparte', async () => {
    const s = await e.sesion()
    await s.cuentaLista()
    await e.poner('pepita', 'Secreta1')
    await expect(e.poner('pepita', ' Secreta1')).rejects.toThrow('cuenta')
    const base = path.dirname(e.archivo()), con = fs.readdirSync(base, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(base, f)).isFile() && fs.readFileSync(path.join(base, f), 'utf8').includes('Secreta1'))
    expect(con).toEqual(['cuenta-soulseek.json'])
    for (const carpeta of [base, path.dirname(base)]) expect(noSePuedeCompartir(carpeta, [base])).toBeTruthy()
  })

  it('desde la pantalla: el Llavero va por el pedido de siempre, y lo que baja o comparte avisa si la Mac no lo abre', async () => {
    const s = await e.sesion()
    await s.cuentaLista()
    await datos.canales.get('napia:ponerCuenta')!(null, 'pepita', 'Secreta1', true)
    expect(JSON.parse(fs.readFileSync(e.archivo(), 'utf8'))).toEqual({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/), llavero: true })
    const otra = await e.sesion()
    await otra.cuentaLista()
    expect(otra.cuentaDelMotor()).toBeNull()
    await otra.cuentaAbierta()
    expect(otra.cuentaDelMotor()?.ambiente.SOCKSEEK_PASSWORD).toBe('Secreta1')
    expect(await datos.canales.get('napia:elegirCuenta')!(null, 'archivo')).toMatchObject({ hecho: true })
    expect(fs.readFileSync(e.archivo(), 'utf8')).toContain('texto:Secreta1')
    fs.writeFileSync(e.archivo(), JSON.stringify({ usuario: 'pepita', clave: 'otra-cosa', llavero: true }))
    await expect((await e.sesion()).cuentaAbierta()).rejects.toThrow('La Mac no dejó abrir tu cuenta de Soulseek')
  })
})
