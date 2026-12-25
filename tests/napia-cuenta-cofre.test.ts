// La contraseña de Soulseek deja de estar escrita sin cifrar (E153; core/sockseek/cuenta.ts): pasar la cuenta de la config de
// sockseek al cofre **en dos tiempos** sin perderla (en un arranque se sella y se guarda; la línea sale de la config recién en
// un arranque posterior), qué pasa si no se puede cifrar o guardar, la pregunta de una sola vez con una cuenta propia, dónde no
// se toca nada (Mac, la portable, un sockseek viejo) y a dónde va la cuenta nueva. Lo que pasa cuando la cuenta guardada no abre,
// en una NAPIA de prueba y con configs raras está en tests/napia-cuenta-no-abre.test.ts. La base: tests/napia-cuenta-base.ts.
import { describe, expect, it } from 'vitest'
import { readConfig } from '@paila/core/sockseek/config'
import { CONF, E, PEPITA, SIN_CLAVE, caja, cajaProhibida, cuentaDe, mundo, type Mundo } from './napia-cuenta-base'

describe('pasar la cuenta de la config de sockseek al cofre, en dos tiempos', () => {
  it('con la cuenta que inventó NAPIA, en silencio: primero se sella y se guarda (la config no se toca); en el arranque siguiente sale la línea', async () => {
    const m = mundo({ conf: CONF, auto: true }), c = await m.abrir()
    expect(m.disco.conf).toBe(CONF)
    expect(m.disco.guardada).toEqual({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/) })
    expect(JSON.stringify(m.disco.guardada)).not.toContain('Secreta1')
    expect(c.paraMotor()).toBeNull() // mientras la config tenga la cuenta entera, manda la config
    expect(m.estado(c)).toEqual(E({ cuentaAuto: true, cuentaViejaEnArchivo: true })) // la pantalla sabe que la línea sigue ahí
    // en el mismo arranque no sale nunca, se mire las veces que se mire
    await c.alDia(); await c.alDia()
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0 })
    // cerrar y abrir: lo guardado se leyó del disco, abrió y es lo de la config: ahora sí
    const d = m.otraVez()
    expect(m.estado(d)).toMatchObject({ hasUser: true, hasPass: true }) // antes de abrir el cofre ya se sabe que hay una
    await d.alDia()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(cuentaDe(d)).toEqual(PEPITA)
    expect(m.estado(d)).toEqual(E({ cuentaAuto: true }))
  })

  it('hecha entera, repetirla da lo mismo: ni una escritura más', async () => {
    const m = mundo({ conf: CONF, auto: true })
    await m.abrir(); await m.abrir()
    const despues = { conf: m.disco.conf, guardada: { ...m.disco.guardada }, escrituras: m.disco.escrituras }
    const c = await m.abrir()
    await c.alDia()
    expect({ conf: m.disco.conf, guardada: m.disco.guardada, escrituras: m.disco.escrituras }).toEqual(despues)
    expect(despues.escrituras).toBe(1)
    expect(m.disco.apartados).toEqual([])
  })

  it('si no se puede cifrar, si lo sellado no vuelve igual, si no se puede guardar o si lo guardado no queda, la config queda como estaba', async () => {
    const rotos: [string, (m: ReturnType<typeof mundo>) => void][] = [
      ['el sistema no deja', (m) => { m.disco.caja = caja({ puede: false }) }], ['cifrar falla', (m) => { m.disco.caja = caja({ noCifra: true }) }],
      ['no abre', (m) => { m.disco.caja = caja({ falla: true }) }], ['abre otra cosa', (m) => { m.disco.caja = caja({ cambia: true }) }],
      ['no se pudo escribir', (m) => { m.disco.noGuarda = true }], ['se escribió y no quedó (la relectura)', (m) => { m.disco.noQueda = true }],
    ]
    for (const [que, romper] of rotos) {
      const m = mundo({ conf: CONF, auto: true })
      romper(m)
      await m.abrir(); await m.abrir()
      const c = await m.abrir()
      expect(m.disco, que).toMatchObject({ conf: CONF, escrituras: 0, guardada: null })
      expect(c.paraMotor(), que).toBeNull() // manda la config, como siempre
      expect(m.estado(c), que).toMatchObject({ hasUser: true, hasPass: true, cuentaNoAbre: false })
    }
  })

  it('el segundo tiempo exige que lo guardado abra en ese arranque y sea lo mismo que dice la config', async () => {
    // sellada en un arranque; en el siguiente el cofre no abre (otro Windows): la línea no sale, y sigue andando por la config
    const m = mundo({ conf: CONF, auto: true })
    await m.abrir()
    const sellada = { ...m.disco.guardada }
    m.disco.caja = caja({ llave: 'K2' })
    const c = await m.abrir()
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0 })
    expect(c.paraMotor()).toBeNull()
    expect(m.estado(c)).toMatchObject({ hasUser: true, hasPass: true, cuentaNoAbre: false })
    // se volvió a sellar con la llave de ahora, y lo que no abría quedó apartado, no borrado
    expect(m.disco.apartados).toEqual([sellada])
    await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    // si mientras tanto cambiaron la contraseña en la config, lo guardado ya no es lo mismo: tampoco sale
    const n = mundo({ conf: CONF, auto: true })
    await n.abrir()
    n.disco.conf = CONF.replace('Secreta1', 'Cambiada2')
    await n.abrir()
    expect(n.disco.conf).toContain('password = Cambiada2')
    const d = await n.abrir()
    expect(n.disco.conf).not.toContain('password')
    expect(cuentaDe(d)).toEqual({ usuario: 'pepita', clave: 'Cambiada2' })
  })

  it('con un sockseek viejo (también en Mac) y en la portable no se pasa nada ni se toca el cofre: todo sigue en la config', async () => {
    for (const [que, o] of [['napia.12', { version: '3.1.0-napia.12' }], ['el oficial', { version: '3.1.0' }], ['sin versión', { version: null }], ['Mac con uno viejo', { plataforma: 'darwin', version: '3.1.0' }], ['Linux', { plataforma: 'linux' }], ['portable', { portable: true }]] as [string, Mundo][]) {
      for (const auto of [true, false]) {
        const m = mundo({ conf: CONF, auto, caja: cajaProhibida, ...o })
        await m.abrir()
        const c = await m.abrir()
        expect(m.disco, que).toMatchObject({ conf: CONF, guardada: null, escrituras: 0 })
        expect(c.paraMotor(), que).toBeNull()
        expect(m.estado(c), que).toEqual(E({ cuentaAuto: auto, cuentaEnArchivo: true }))
        expect(await c.responder('cifrar'), que).toBe(false)
        expect(m.disco.conf, que).toBe(CONF)
      }
    }
  })
})

describe('una cuenta propia escrita en la config: se pregunta una vez', () => {
  it('sin respuesta no se toca nada, y manda la config', async () => {
    const m = mundo({ conf: CONF }), c = m.otraVez()
    expect(m.estado(c).preguntarCuenta).toBe(false) // todavía no se abrió el cofre
    await c.alDia()
    await m.abrir()
    expect(m.estado(c)).toEqual(E({ preguntarCuenta: true }))
    expect(m.disco).toMatchObject({ conf: CONF, guardada: null, escrituras: 0 })
    expect(c.paraMotor()).toBeNull()
  })

  it('«guardarla cifrada»: queda sellada y guardada y no se pregunta más; la línea sale de la config en el arranque siguiente', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    expect(await c.responder('cifrar')).toBe(true)
    expect(m.disco.conf).toBe(CONF)
    expect(m.disco.guardada).toEqual({ usuario: 'pepita', clave: expect.stringMatching(/^dpapi:/) })
    expect(m.estado(c)).toEqual(E({ cuentaViejaEnArchivo: true }))
    expect(c.paraMotor()).toBeNull()
    const d = await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(m.estado(d)).toEqual(E())
    expect(cuentaDe(d)).toEqual(PEPITA)
    // sin pregunta en pie, un «dejar» que llegue igual no hace nada: la cuenta sellada no se pierde
    const guardada = { ...m.disco.guardada }
    expect(await d.responder('dejar')).toBe(false)
    expect(m.disco.guardada).toEqual(guardada)
    expect(cuentaDe(d)).toEqual(PEPITA)
  })

  it('«dejarla en el archivo»: no se toca ni se vuelve a preguntar, y de ahí en más todo va por la config', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    expect(await c.responder('dejar')).toBe(true)
    expect(m.disco).toMatchObject({ conf: CONF, guardada: { dejar: true } })
    for (const x of [c, m.otraVez()]) {
      await x.alDia()
      expect(m.estado(x)).toEqual(E({ cuentaEnArchivo: true }))
      expect(x.paraMotor()).toBeNull()
      expect(m.disco.conf).toBe(CONF)
    }
    // otra cuenta en las dos casillas: también a la config
    await c.poner({ usuario: 'otra', clave: 'Nueva2' }, false)
    expect(m.disco.conf).toContain('username = otra\r\n')
    expect(m.disco.conf).toContain('password = Nueva2\r\n')
    expect(m.disco.guardada).toEqual({ dejar: true })
  })

  it('si no se pudo cifrar, queda como estaba y lo dice; si esta compu no cifra, ni se pregunta y la pantalla sabe que no cifra', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    m.disco.caja = caja({ noCifra: true })
    expect(await c.responder('cifrar')).toBe(false)
    expect(m.disco).toMatchObject({ conf: CONF, guardada: null })
    expect(m.estado(c).preguntarCuenta).toBe(true)
    const n = mundo({ conf: CONF, caja: caja({ puede: false }) }), d = await n.abrir()
    expect(n.estado(d)).toEqual(E({ cuentaNoCifra: true }))
  })
})

describe('de ahora en más, la cuenta nueva va al cofre', () => {
  it('sin ninguna cuenta, NAPIA inventa una: al cofre en Windows (no escribe la config), a la config donde no hay cofre', async () => {
    const m = mundo(), c = await m.abrir()
    expect(m.disco.conf).toBeNull()
    expect(m.disco.guardada?.usuario).toMatch(/^napia[a-z2-9]{7}$/)
    expect(m.disco.guardada?.clave).toMatch(/^dpapi:/)
    expect(m.disco.auto).toBe(true)
    expect(cuentaDe(c)?.clave).toHaveLength(24)
    expect(JSON.stringify(m.disco.guardada)).not.toContain(cuentaDe(c)!.clave)
    // otra vez: la misma, no una nueva en cada arranque
    expect(cuentaDe(await m.abrir())).toEqual(cuentaDe(c))

    const portable = mundo({ portable: true, caja: cajaProhibida }), e = await portable.abrir()
    expect(readConfig(portable.disco.conf!)).toMatchObject({ hasUser: true, hasPass: true })
    expect(portable.disco).toMatchObject({ guardada: null, auto: true })
    expect(e.paraMotor()).toBeNull()
    // sin sockseek (o con NAPIA_SIN_CUENTA_AUTO) no se inventa nada
    const sin = mundo({ inventar: false })
    await sin.abrir()
    expect(sin.disco).toMatchObject({ conf: null, guardada: null, auto: false })
  })

  it('la que se carga en las dos casillas y la «cuenta aparte» van selladas y mandan; la contraseña vieja sale de la config recién en el arranque siguiente', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    await c.poner({ usuario: 'nueva', clave: 'Otra9' }, false)
    // en esta sesión la config no se toca (la llave del cofre todavía puede no estar guardada): queda marcado que manda la de NAPIA
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: { usuario: 'nueva', manda: true } })
    expect(JSON.stringify(m.disco)).not.toContain('Otra9')
    expect(cuentaDe(c)).toEqual({ usuario: 'nueva', clave: 'Otra9' })
    expect(m.estado(c)).toEqual(E({ cuentaViejaEnArchivo: true }))
    await c.alDia(); await c.alDia()
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0 })
    // al arrancar de nuevo, lo sellado se leyó del disco y abrió: sale la contraseña vieja y la marca deja de hacer falta
    const d = await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(m.disco.guardada).not.toHaveProperty('manda')
    expect(cuentaDe(d)).toEqual({ usuario: 'nueva', clave: 'Otra9' })
    expect(m.estado(d)).toEqual(E())
    await d.poner({ usuario: 'napiaaparte', clave: 'Azar' }, true)
    expect(m.disco.auto).toBe(true)
    expect(m.disco.apartados).toEqual([]) // reemplazar una cuenta que abría es lo que se pidió: no deja copias
    expect(cuentaDe(await m.abrir())).toEqual({ usuario: 'napiaaparte', clave: 'Azar' })
  })

  it('si no quedó guardada (no se pudo escribir, o no quedó lo escrito), vale hasta cerrar NAPIA y la config no se toca', async () => {
    for (const romper of ['noGuarda', 'noQueda'] as const) {
      const m = mundo({ conf: CONF }), c = await m.abrir()
      m.disco[romper] = true
      await c.poner({ usuario: 'nueva', clave: 'Otra9' }, false)
      expect(cuentaDe(c), romper).toEqual({ usuario: 'nueva', clave: 'Otra9' }) // en esta sesión manda la que se puso
      expect(m.estado(c), romper).toMatchObject({ hasUser: true, hasPass: true, cuentaSinGuardar: true })
      expect(m.disco, romper).toMatchObject({ conf: CONF, escrituras: 0, guardada: null }) // la de antes sigue en su lugar
    }
  })

  it('si no se puede cifrar, vale hasta cerrar NAPIA, no queda escrita en ningún lado y la pantalla lo sabe', async () => {
    const m = mundo({ caja: caja({ puede: false }), inventar: false }), c = m.otraVez()
    await c.poner({ usuario: 'nueva', clave: 'Otra9' }, false)
    expect(cuentaDe(c)).toEqual({ usuario: 'nueva', clave: 'Otra9' })
    expect(m.estado(c)).toMatchObject({ hasUser: true, hasPass: true, cuentaSinGuardar: true, cuentaNoCifra: true })
    expect(JSON.stringify(m.disco)).not.toContain('Otra9')
    expect(m.estado(await m.abrir())).toMatchObject({ hasUser: false, hasPass: false })
  })

  it('la marca cambia con la cuenta, es la misma mientras no cambie y no deja ver la contraseña; lo que va a la pantalla tampoco', async () => {
    const m = mundo(), c = m.otraVez()
    await c.poner({ usuario: 'uno', clave: 'ClaveLarga123' }, false)
    const a = c.paraMotor()!
    expect(c.paraMotor()!.marca).toBe(a.marca)
    expect(a.marca).toMatch(/^[0-9a-f]{64}$/)
    expect(a.ambiente).toEqual({ SOCKSEEK_USERNAME: 'uno', SOCKSEEK_PASSWORD: 'ClaveLarga123' })
    await c.poner({ usuario: 'uno', clave: 'ClaveLarga124' }, false)
    expect(c.paraMotor()!.marca).not.toBe(a.marca)
    await c.poner({ usuario: 'uno', clave: 'ClaveLarga123' }, false)
    expect(c.paraMotor()!.marca).toBe(a.marca)
    // otra sesión, otra marca para la misma cuenta: no sirve para comparar ni para adivinar
    expect((await m.abrir()).paraMotor()!.marca).not.toBe(a.marca)
    expect(JSON.stringify(m.estado(c))).not.toMatch(/uno|ClaveLarga/)
  })
})
