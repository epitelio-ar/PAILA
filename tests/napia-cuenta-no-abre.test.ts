// La cuenta de Soulseek que guarda NAPIA no se pierde ni se pisa sola (E153, segunda vuelta; core/sockseek/cuenta.ts):
// - si la guardada no abre (otro Windows, datos copiados de otra compu) o su archivo no se puede leer, NAPIA no inventa otra: lo
//   dice, deja reintentar, y recién al poner o crear otra cuenta lo viejo queda apartado (no se borra);
// - una NAPIA de prueba (otra carpeta de datos) no escribe nunca la config de sockseek, que es la de verdad de la persona;
// - mientras la config tenga la cuenta entera, manda la config; con otra cuenta guardada, la pregunta lo dice;
// - una config que sockseek entiende y NAPIA no (`[default]`, `login`, solo `\r`), o que no se puede leer o escribir, no se toca;
// - dónde corre se mira una sola vez por operación (la versión de sockseek puede llegar en el medio).
// La base (la caja de mentira y el disco en memoria): tests/napia-cuenta-base.ts.
import { describe, expect, it } from 'vitest'
import { CONF, E, PEPITA, SIN_CLAVE, caja, cajaProhibida, cuentaDe, mundo } from './napia-cuenta-base'

/** Una NAPIA con la cuenta ya pasada entera al cofre (los dos tiempos). `auto`: la inventó NAPIA o es propia. */
const pasada = async (auto: boolean) => { const m = mundo({ conf: CONF, auto: true }); await m.abrir(); await m.abrir(); m.disco.auto = auto; return m }

describe('si la cuenta guardada no abre, no se inventa otra ni se pisa', () => {
  it('con la cuenta de NAPIA o con una propia: falta la contraseña, la pantalla lo sabe y lo guardado sigue ahí; al reintentar con el cofre andando, vuelve', async () => {
    for (const auto of [true, false]) {
      const m = await pasada(auto), antes = { ...m.disco.guardada }
      m.disco.caja = caja({ llave: 'K2' }) // se reinstaló Windows, o los datos vienen de otra compu
      const c = await m.abrir()
      await c.alDia()
      expect(c.paraMotor(), String(auto)).toBeNull()
      expect(m.estado(c), String(auto)).toEqual(E({ hasPass: false, cuentaAuto: auto, cuentaNoAbre: true }))
      expect(m.disco, String(auto)).toMatchObject({ conf: SIN_CLAVE, guardada: antes, apartados: [], auto })
      // reintentar sin que haya cambiado nada: sigue igual
      expect(await c.responder('reintentar')).toBe(false)
      expect(m.disco.guardada).toEqual(antes)
      // era pasajero: vuelve la de siempre
      m.disco.caja = caja()
      expect(await c.responder('reintentar')).toBe(true)
      expect(cuentaDe(c)).toEqual(PEPITA)
      expect(m.estado(c)).toEqual(E({ cuentaAuto: auto }))
    }
  })

  it('«poner mi cuenta» o «crear una cuenta nueva»: recién ahí se reemplaza, y lo viejo queda apartado', async () => {
    for (const nueva of [{ c: { usuario: 'mia', clave: 'Propia7' }, auto: false }, { c: { usuario: 'napiaotra', clave: 'Azar9' }, auto: true }]) {
      const m = await pasada(!nueva.auto), antes = { ...m.disco.guardada }
      m.disco.caja = caja({ llave: 'K2' })
      const c = await m.abrir()
      await c.poner(nueva.c, nueva.auto)
      expect(m.disco.apartados).toEqual([antes])
      expect(m.disco.guardada).toEqual({ usuario: nueva.c.usuario, clave: expect.stringMatching(/^dpapi:/) })
      expect(cuentaDe(c)).toEqual(nueva.c)
      expect(m.estado(c)).toEqual(E({ cuentaAuto: nueva.auto }))
      expect(cuentaDe(await m.abrir())).toEqual(nueva.c)
    }
  })

  it('si su archivo existe y no se puede leer, no cuenta como vacío: ni una sola lectura fallida hace inventar otra', async () => {
    const m = await pasada(true), antes = { ...m.disco.guardada }
    m.disco.ilegible = true
    const c = await m.abrir()
    expect(c.paraMotor()).toBeNull()
    expect(m.estado(c)).toEqual(E({ hasPass: false, cuentaAuto: true, cuentaNoAbre: true }))
    expect(m.disco).toMatchObject({ conf: SIN_CLAVE, guardada: antes, apartados: [] })
    // a la vuelta se lee bien: era pasajero
    m.disco.ilegible = false
    expect(await c.responder('reintentar')).toBe(true)
    expect(cuentaDe(c)).toEqual(PEPITA)
    // y si no vuelve y se pone otra, el archivo que no se leía queda apartado como estaba
    m.disco.ilegible = true
    const d = await m.abrir()
    await d.poner({ usuario: 'mia', clave: 'Propia7' }, false)
    expect(m.disco.apartados).toEqual(['ilegible'])
    expect(cuentaDe(d)).toEqual({ usuario: 'mia', clave: 'Propia7' })
  })

  it('una falla de un rato al poner otra cuenta no toca la guardada: la nueva vale hasta cerrar y a la vuelta está la de antes', async () => {
    const m = await pasada(false), antes = { ...m.disco.guardada }
    const c = await m.abrir()
    m.disco.caja = caja({ noCifra: true })
    await c.poner({ usuario: 'mia', clave: 'Propia7' }, false)
    expect(cuentaDe(c)).toEqual({ usuario: 'mia', clave: 'Propia7' })
    expect(m.estado(c)).toMatchObject({ hasPass: true, cuentaSinGuardar: true })
    expect(m.disco).toMatchObject({ guardada: antes, apartados: [] })
    m.disco.caja = caja()
    expect(cuentaDe(await m.abrir())).toEqual(PEPITA)
  })

  it('sin archivo de la cuenta no hay nada que perder: la de NAPIA se inventa de nuevo; con una propia se piden las dos casillas', async () => {
    const m = mundo({ conf: SIN_CLAVE, auto: true }), c = await m.abrir()
    expect(cuentaDe(c)?.usuario).toMatch(/^napia[a-z2-9]{7}$/)
    expect(m.disco.conf).toBe(SIN_CLAVE)
    const n = mundo({ conf: SIN_CLAVE }), d = await n.abrir()
    expect(n.estado(d)).toEqual(E({ hasPass: false }))
    expect(n.disco).toMatchObject({ conf: SIN_CLAVE, guardada: null, auto: false })
  })
})

describe('una NAPIA de prueba (otra carpeta de datos) no escribe nunca la config de sockseek, que es la de verdad', () => {
  it('no pasa la cuenta al cofre, no saca la línea, no inventa y no toca el cofre', async () => {
    for (const conf of [CONF, SIN_CLAVE, null]) {
      for (const auto of [true, false]) {
        const m = mundo({ conf, auto, prestada: true, caja: cajaProhibida })
        await m.abrir()
        const c = await m.abrir()
        expect(m.disco).toMatchObject({ conf, escrituras: 0, guardada: null, auto })
        expect(c.paraMotor()).toBeNull()
        expect(m.estado(c)).toEqual(E({ hasUser: conf !== null, hasPass: conf === CONF, cuentaAuto: auto, cuentaDePrueba: true }))
        for (const que of ['cifrar', 'dejar'] as const) expect(await c.responder(que)).toBe(false)
        expect(m.disco).toMatchObject({ conf, escrituras: 0, guardada: null })
      }
    }
  })

  it('la cuenta que se carga en las dos casillas vale hasta cerrarla, por el ambiente: ni a la config ni al cofre', async () => {
    const m = mundo({ conf: CONF, prestada: true, caja: cajaProhibida }), c = await m.abrir()
    await c.poner({ usuario: 'prueba', clave: 'DePrueba1' }, false)
    expect(cuentaDe(c)).toEqual({ usuario: 'prueba', clave: 'DePrueba1' })
    expect(m.estado(c)).toEqual(E({ cuentaDePrueba: true, cuentaSinGuardar: true }))
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: null })
    expect((await m.abrir()).paraMotor()).toBeNull()
    // con un sockseek que no recibe la cuenta por el ambiente no hay dónde ponerla: se rechaza, sin escribir nada
    const n = mundo({ conf: CONF, prestada: true, version: '3.1.0-napia.12', caja: cajaProhibida }), d = await n.abrir()
    await expect(d.poner({ usuario: 'prueba', clave: 'DePrueba1' }, false)).rejects.toThrow('prestada')
    expect(n.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: null })
    expect(d.paraMotor()).toBeNull()
  })
})

describe('la config manda mientras tenga la cuenta entera; si hay otra guardada, no se reemplaza a escondidas', () => {
  const OTRA = CONF.replace('pepita', 'otra').replace('Secreta1', 'Distinta2')

  it('con la cuenta entera en la config, NAPIA no pasa la suya por el ambiente; sin la contraseña en la config, sí', async () => {
    const m = await pasada(false)
    m.disco.conf = OTRA
    const c = await m.abrir()
    expect(c.paraMotor()).toBeNull()
    m.disco.conf = SIN_CLAVE
    expect(cuentaDe(c)).toEqual(PEPITA)
  })

  it('cuenta propia: la pregunta dice que hay otra guardada; al contestar, la otra queda apartada', async () => {
    for (const que of ['cifrar', 'dejar'] as const) {
      const m = await pasada(false), antes = { ...m.disco.guardada }
      m.disco.conf = OTRA
      const c = await m.abrir()
      expect(m.estado(c)).toEqual(E({ preguntarCuenta: true, cuentaOtraGuardada: true }))
      expect(m.disco).toMatchObject({ conf: OTRA, guardada: antes, apartados: [] })
      expect(await c.responder(que)).toBe(true)
      expect(m.disco.apartados).toEqual([antes])
      expect(m.disco.conf).toBe(OTRA)
      const d = await m.abrir()
      if (que === 'dejar') expect(d.paraMotor()).toBeNull()
      else expect(cuentaDe(d)).toEqual({ usuario: 'otra', clave: 'Distinta2' })
    }
  })

  it('cuenta de NAPIA: pasa la de la config en silencio, pero la que estaba guardada queda apartada', async () => {
    const m = await pasada(true), antes = { ...m.disco.guardada }
    m.disco.conf = OTRA
    const c = await m.abrir()
    expect(m.disco.apartados).toEqual([antes])
    expect(m.disco.conf).toBe(OTRA)
    expect(c.paraMotor()).toBeNull()
    expect(cuentaDe(await m.abrir())).toEqual({ usuario: 'otra', clave: 'Distinta2' })
  })
})

describe('una config que no se puede escribir o leer, o que NAPIA no lee igual que sockseek, no se toca', () => {
  it('de solo lectura: la línea no sale y no se pierde nada; la cuenta que se ponga desde NAPIA manda igual, también al volver a abrir', async () => {
    const m = mundo({ conf: CONF, auto: true })
    await m.abrir()
    m.disco.confSoloLectura = true
    const c = await m.abrir()
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0 })
    expect(c.paraMotor()).toBeNull() // sigue mandando la config, que tiene la misma cuenta
    await c.poner({ usuario: 'mia', clave: 'Propia7' }, false)
    expect(m.disco).toMatchObject({ conf: CONF, guardada: { usuario: 'mia', manda: true } })
    const d = await m.abrir()
    expect(cuentaDe(d)).toEqual({ usuario: 'mia', clave: 'Propia7' })
    // sin pregunta: la de la config es la vieja. Se quiso sacar y no se pudo: la pantalla dice eso, no que «sale la próxima vez»
    expect(m.estado(d)).toEqual(E({ cuentaViejaQueda: 'fija' }))
    expect(m.disco.apartados).toEqual([])
    // cuando se puede escribir, sale la línea vieja y deja de hacer falta la marca
    m.disco.confSoloLectura = false
    const e = await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(m.disco.guardada).not.toHaveProperty('manda')
    expect(cuentaDe(e)).toEqual({ usuario: 'mia', clave: 'Propia7' })
    // donde no hay cofre, inventar la cuenta sin poder escribirla no rompe nada: queda sin cuenta y se pide
    const portable = mundo({ portable: true })
    portable.disco.confSoloLectura = true
    expect(portable.estado(await portable.abrir())).toMatchObject({ hasUser: false, hasPass: false })
  })

  it('una que sockseek entiende y NAPIA no: NAPIA sabe que hay cuenta, no inventa, no la mueve y no pasa nada por el ambiente', async () => {
    const raras = ['output-dir = D:/x\r\n[default]\r\nusername = pepita\r\npassword = Secreta1\r\n', 'login = pepita;Secreta1\n', 'l = "pepita;Secreta1"\n',
      '# solo retornos de carro\rusername = pepita\rpassword = Secreta1\r', 'random-login = true\n', 'username = pepita\npassword = Secreta1\n[default]\npassword = Otra3\n']
    for (const conf of raras) {
      for (const auto of [true, false]) {
        const m = mundo({ conf, auto })
        await m.abrir()
        const c = await m.abrir()
        expect(m.disco, conf).toMatchObject({ conf, escrituras: 0, guardada: null, auto })
        expect(c.paraMotor(), conf).toBeNull()
        // la pantalla dice que esa contraseña queda escrita (la cuenta al azar del propio sockseek no escribe ninguna)
        expect(m.estado(c), conf).toEqual(E({ cuentaAuto: auto, ...(conf.startsWith('random-login') ? {} : { cuentaViejaQueda: 'rara' }) }))
        expect(await c.responder('cifrar'), conf).toBe(false)
      }
      // con una cuenta de NAPIA ya guardada, igual manda la de la config
      const n = await pasada(true)
      n.disco.conf = conf
      expect((await n.abrir()).paraMotor(), conf).toBeNull()
      expect(n.disco, conf).toMatchObject({ conf, apartados: [] })
    }
  })

  it('una que no se puede leer: no se inventa ni se escribe encima', async () => {
    for (const plataforma of ['win32', 'darwin']) {
      const m = mundo({ conf: CONF, auto: true, plataforma })
      m.disco.confIlegible = true
      const c = await m.abrir()
      expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: null })
      expect(c.paraMotor()).toBeNull()
    }
  })
})

describe('dónde corre se mira una sola vez por operación', () => {
  it('si la versión de sockseek llega en el medio, no se inventa una cuenta encima de la guardada', async () => {
    const m = await pasada(true), antes = { ...m.disco.guardada }
    m.disco.version = null // todavía no se sabe: sockseek no contestó
    const c = m.otraVez()
    await c.alDia()
    expect(m.disco).toMatchObject({ conf: SIN_CLAVE, guardada: antes, escrituras: 1 })
    expect(c.paraMotor()).toBeNull()
    m.disco.version = '3.1.0-napia.13'
    await c.alDia()
    expect(cuentaDe(c)).toEqual(PEPITA)
    expect(m.disco.guardada).toEqual(antes)
    // aunque la cuenta esté solo en el cofre (se cargó en las casillas) y no haya config: tampoco se inventa en la config
    const n = mundo()
    await (await n.abrir()).poner({ usuario: 'mia', clave: 'Propia7' }, false)
    n.disco.version = null
    await n.abrir()
    expect(n.disco).toMatchObject({ conf: null, escrituras: 0 })
  })

  it('cada operación pregunta una vez dónde corre (preguntarlo no es gratis: puede esperar a sockseek)', async () => {
    const m = mundo({ conf: CONF, auto: true }), c = m.otraVez()
    const veces = async (f: () => unknown) => { const antes = m.disco.miradas; await f(); return m.disco.miradas - antes }
    expect(await veces(() => c.alDia())).toBe(1)
    expect(await veces(() => m.estado(c))).toBe(1)
    expect(await veces(() => c.paraMotor())).toBe(1)
    expect(await veces(() => c.poner({ usuario: 'mia', clave: 'Propia7' }, false))).toBe(1)
    expect(await veces(() => c.responder('cifrar'))).toBe(1)
  })
})
