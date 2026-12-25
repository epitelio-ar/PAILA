// La cuenta de Soulseek y la llave del cofre (E153, tercera vuelta; core/sockseek/cuenta.ts). El sistema guarda la llave unos
// segundos después del primer sellado (o al salir bien): si NAPIA muere antes, lo sellado no abre nunca más. Por eso:
// - de la config de sockseek no sale nada en el mismo arranque en que se selló: tampoco al reemplazar la cuenta a mano (queda
//   marcado que manda la de NAPIA y la contraseña vieja sale en el arranque siguiente), ni si el sistema pidió volver a cifrar;
// - si la de NAPIA mandaba y no abre, la config queda letra por letra, no cuenta como «hay cuenta» y la pantalla lo dice;
// - «la inventó NAPIA» se anota solo si la cuenta quedó guardada;
// - ninguna cuenta se reemplaza callada, tampoco la que NAPIA inventó recién: si no abre, la pantalla lo dice;
// - la contraseña que queda escrita en la config y no va a salir sola (el archivo no se deja modificar, o está escrita de una
//   forma que NAPIA no toca): la pantalla no promete que sale, dice que queda.
// La base (la caja de mentira y el disco en memoria): tests/napia-cuenta-base.ts.
import { describe, expect, it } from 'vitest'
import { CONF, E, PEPITA, SIN_CLAVE, caja, cuentaDe, mundo } from './napia-cuenta-base'

const MIA = { usuario: 'mia', clave: 'Propia7' }

describe('reemplazar la cuenta a mano: la contraseña vieja no sale de la config en esa sesión', () => {
  /** Una cuenta propia en la config, y otra puesta desde NAPIA en las dos casillas: sellada, marcada «manda», config intacta. */
  const reemplazada = async () => { const m = mundo({ conf: CONF }), c = await m.abrir(); await c.poner(MIA, false); return { m, c } }

  it('si NAPIA muere antes de que el sistema guarde la llave, no se queda sin ninguna: la config sigue letra por letra y la pantalla lo dice', async () => {
    const { m } = await reemplazada(), guardada = { ...m.disco.guardada }
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: { usuario: 'mia', manda: true } })
    m.disco.caja = caja({ llave: 'K2' }) // lo sellado no abre: la llave no llegó al disco
    for (let i = 0; i < 2; i++) {
      const d = await m.abrir()
      await d.alDia()
      expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada, apartados: [] })
      // no entra callada con la cuenta vieja de la config: la que mandaba era la de NAPIA, y no abrió
      expect(m.estado(d)).toEqual(E({ hasUser: false, hasPass: false, cuentaNoAbre: true }))
      expect(d.paraMotor()).toBeNull()
      expect(await d.responder('cifrar')).toBe(false) // tampoco hay pregunta sobre la vieja
      expect(m.disco.conf).toBe(CONF)
    }
    // reintentar con el cofre andando: vuelve la de NAPIA, y la línea vieja sale recién en otro arranque
    m.disco.caja = caja()
    const d = m.otraVez()
    m.disco.caja = caja({ llave: 'K2' }); await d.alDia(); m.disco.caja = caja()
    expect(await d.responder('reintentar')).toBe(true)
    expect(cuentaDe(d)).toEqual(MIA)
    expect(m.estado(d)).toMatchObject({ hasPass: true, cuentaNoAbre: false })
  })

  it('poner la cuenta otra vez sobre la que no abrió: lo viejo queda apartado, sigue mandando la de NAPIA y la config no se toca hasta el otro arranque', async () => {
    const { m } = await reemplazada(), guardada = { ...m.disco.guardada }
    m.disco.caja = caja({ llave: 'K2' })
    const d = await m.abrir()
    await d.poner(MIA, false)
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, apartados: [guardada], guardada: { usuario: 'mia', manda: true } })
    expect(cuentaDe(d)).toEqual(MIA)
    const e = await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(m.disco.guardada).toEqual({ usuario: 'mia', clave: expect.stringMatching(/^dpapi:/) })
    expect(cuentaDe(e)).toEqual(MIA)
  })

  it('con la config sin contraseña no hace falta la marca; con una config que NAPIA no lee igual que sockseek, manda la de NAPIA y no se toca nunca', async () => {
    const m = mundo({ conf: SIN_CLAVE }), c = await m.abrir()
    await c.poner(MIA, false)
    expect(m.disco.guardada).toEqual({ usuario: 'mia', clave: expect.stringMatching(/^dpapi:/) })
    expect(m.estado(c)).toEqual(E())
    const RARA = 'login = pepita;Secreta1\n', n = mundo({ conf: RARA }), d = await n.abrir()
    await d.poner(MIA, false)
    for (const x of [d, await n.abrir(), await n.abrir()]) {
      expect(cuentaDe(x)).toEqual(MIA)
      expect(n.estado(x)).toEqual(E({ cuentaViejaQueda: 'rara' })) // no promete sacar una línea que no va a sacar: dice que queda
      expect(n.disco).toMatchObject({ conf: RARA, escrituras: 0, guardada: { manda: true } })
    }
  })
})

describe('si el sistema pide volver a cifrar (cambió la llave)', () => {
  it('lo re-sellado se reabre antes de guardarlo, y en ese arranque no sale nada de la config', async () => {
    const m = mundo({ conf: CONF, auto: true })
    await m.abrir() // primer tiempo, con la llave K1
    const antes = m.disco.guardada!.clave
    m.disco.caja = caja({ llave: 'K2', vieja: 'K1' })
    const c = await m.abrir()
    expect(m.disco.guardada!.clave).not.toBe(antes) // quedó guardada con la llave nueva…
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, apartados: [] }) // …y por eso la línea todavía no sale
    expect(m.estado(c)).toEqual(E({ cuentaAuto: true, cuentaViejaEnArchivo: true }))
    m.disco.caja = caja({ llave: 'K2' }) // la llave vieja ya no está: lo guardado abre con la nueva
    const d = await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
    expect(cuentaDe(d)).toEqual(PEPITA)
  })

  it('si lo re-sellado no vuelve igual o no se pudo volver a cifrar, queda guardado lo de antes (que abre) y tampoco sale nada', async () => {
    for (const rota of [caja({ llave: 'K2', vieja: 'K1', cambia: true }), caja({ llave: 'K2', vieja: 'K1', noCifra: true })]) {
      const m = mundo({ conf: SIN_CLAVE, auto: true, guardada: {} })
      await (await m.abrir()).poner(PEPITA, true)
      m.disco.conf = CONF // alguien volvió a escribir la contraseña en la config
      const antes = { ...m.disco.guardada }
      m.disco.caja = rota
      await m.abrir()
      expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: antes })
    }
  })

  it('con la marca «manda»: tampoco sale la contraseña vieja en el arranque en que se volvió a cifrar', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    await c.poner(MIA, false)
    m.disco.caja = caja({ llave: 'K2', vieja: 'K1' })
    const d = await m.abrir()
    expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0, guardada: { usuario: 'mia', manda: true } })
    expect(cuentaDe(d)).toEqual(MIA)
    await m.abrir()
    expect(m.disco.conf).toBe(SIN_CLAVE)
  })
})

describe('«la inventó NAPIA» se anota solo si la cuenta quedó guardada', () => {
  it('una cuenta aparte que no se pudo guardar no cambia lo anotado de la que sí está guardada; en esa sesión la pantalla dice la verdad', async () => {
    const m = mundo({ conf: SIN_CLAVE }), c = await m.abrir()
    await c.poner(MIA, false)
    for (const romper of [() => { m.disco.caja = caja({ noCifra: true }) }, () => { m.disco.noGuarda = true }]) {
      m.disco.caja = caja(); m.disco.noGuarda = false
      const d = await m.abrir()
      romper()
      await d.poner({ usuario: 'napiaaparte', clave: 'Azar' }, true)
      expect(m.disco.auto).toBe(false)
      expect(m.estado(d)).toMatchObject({ cuentaAuto: true, cuentaSinGuardar: true })
      expect(cuentaDe(d)).toEqual({ usuario: 'napiaaparte', clave: 'Azar' })
    }
    m.disco.caja = caja(); m.disco.noGuarda = false
    const e = await m.abrir()
    expect(cuentaDe(e)).toEqual(MIA)
    expect(m.estado(e)).toEqual(E())
    // y al revés: una propia que no se pudo guardar no le saca la marca a la de NAPIA guardada
    const n = mundo(), x = await n.abrir()
    expect(n.disco.auto).toBe(true)
    n.disco.noGuarda = true
    await x.poner(MIA, false)
    expect(n.disco.auto).toBe(true)
    expect(n.estado(x)).toMatchObject({ cuentaAuto: false, cuentaSinGuardar: true })
    // cuando queda guardada, sí
    n.disco.noGuarda = false
    await x.poner(MIA, false)
    expect(n.disco.auto).toBe(false)
  })

  it('en una NAPIA de prueba no se anota nada', async () => {
    const m = mundo({ prestada: true, auto: true }), c = await m.abrir()
    await c.poner(MIA, false)
    expect(m.disco.auto).toBe(true)
    expect(m.estado(c)).toMatchObject({ cuentaAuto: false, cuentaSinGuardar: true })
  })
})

describe('ninguna cuenta se reemplaza callada, tampoco la que NAPIA inventó recién', () => {
  it('instalación nueva cerrada de golpe (lo sellado no abre en el arranque siguiente): aviso; nada se aparta ni se inventa', async () => {
    const m = mundo()
    await m.abrir()
    const guardada = { ...m.disco.guardada }
    expect(Object.keys(guardada).sort()).toEqual(['clave', 'usuario']) // sin marcas de «recién inventada»
    m.disco.caja = caja({ llave: 'K2' })
    for (let i = 0; i < 2; i++) {
      const c = await m.abrir()
      expect(m.disco).toMatchObject({ guardada, apartados: [], conf: null })
      expect(m.estado(c)).toEqual(E({ hasUser: false, hasPass: false, cuentaAuto: true, cuentaNoAbre: true }))
      expect(c.paraMotor()).toBeNull()
    }
    // la persona elige crear otra: recién ahí lo viejo queda apartado
    const c = await m.abrir()
    await c.poner({ usuario: 'napiaotra', clave: 'Azar' }, true)
    expect(m.disco.apartados).toEqual([guardada])
    expect(m.estado(c)).toEqual(E({ cuentaAuto: true }))
  })

  it('un archivo que trae la marca «nueva» (de una versión de prueba) se lee igual que cualquiera, y la marca no se vuelve a escribir', async () => {
    const sellada = (await caja().encryptStringAsync('Secreta1')).toString('base64')
    const conMarca = { usuario: 'pepita', clave: `dpapi:${sellada}`, nueva: true } as never
    const m = mundo({ conf: SIN_CLAVE, guardada: conMarca }), c = await m.abrir()
    expect(cuentaDe(c)).toEqual(PEPITA)
    expect(m.estado(c)).toEqual(E())
    expect(m.disco.guardadas).toBe(0)
    // si no abre: aviso, como cualquiera (no se aparta ni se inventa otra)
    const n = mundo({ auto: true, guardada: conMarca, caja: caja({ llave: 'K2' }) }), d = await n.abrir()
    expect(n.disco).toMatchObject({ guardada: conMarca, apartados: [], guardadas: 0 })
    expect(n.estado(d)).toMatchObject({ hasPass: false, cuentaNoAbre: true })
    // y cuando se vuelve a escribir (el sistema pidió cifrar de nuevo), va sin la marca
    const v = mundo({ conf: SIN_CLAVE, guardada: conMarca, caja: caja({ llave: 'K2', vieja: 'K1' }) })
    expect(cuentaDe(await v.abrir())).toEqual(PEPITA)
    expect(Object.keys(v.disco.guardada!).sort()).toEqual(['clave', 'usuario'])
  })
})

describe('la marca «manda» va escrita junto con lo sellado', () => {
  it('una sola escritura del archivo de la cuenta: no hay un momento en que esté la cuenta nueva sin la marca', async () => {
    const m = mundo({ conf: CONF }), c = await m.abrir()
    expect(m.disco.guardadas).toBe(0)
    await c.poner(MIA, false)
    expect(m.disco.guardadas).toBe(1)
    expect(m.disco.guardada).toEqual({ usuario: 'mia', clave: expect.stringMatching(/^dpapi:/), manda: true })
    // con la config ilegible también manda la de NAPIA; con la config sin contraseña, no hace falta
    const n = mundo({ conf: CONF }), d = await n.abrir()
    n.disco.confIlegible = true
    await d.poner(MIA, false)
    expect(n.disco).toMatchObject({ guardadas: 1, guardada: { manda: true } })
    const s = mundo({ conf: SIN_CLAVE }), e = await s.abrir()
    await e.poner(MIA, false)
    expect(s.disco.guardadas).toBe(1)
    expect(s.disco.guardada).not.toHaveProperty('manda')
  })
})

describe('la contraseña que queda escrita en la config y no va a salir sola', () => {
  it('si la config no se deja modificar, la pantalla no promete que «sale la próxima vez»: dice que no pudo', async () => {
    for (const propia of [false, true]) {
      const m = mundo({ conf: CONF, auto: !propia }), c = await m.abrir()
      if (propia) await c.poner(MIA, false)
      expect(m.estado(c)).toMatchObject({ cuentaViejaEnArchivo: true }) // primer tiempo: todavía no se intentó
      expect(m.estado(c).cuentaViejaQueda).toBeUndefined()
      m.disco.confSoloLectura = true
      const d = await m.abrir() // el arranque en que tenía que salir: no se pudo escribir
      expect(m.disco).toMatchObject({ conf: CONF, escrituras: 0 })
      expect(m.estado(d)).toEqual(E({ cuentaAuto: !propia, cuentaViejaQueda: 'fija' }))
      expect(cuentaDe(d)).toEqual(propia ? MIA : null) // se sigue entrando igual que antes
      // el archivo se deja modificar de nuevo: sale en el próximo intento y el aviso se va
      m.disco.confSoloLectura = false
      await d.alDia()
      expect(m.disco.conf).toBe(SIN_CLAVE)
      expect(m.estado(d)).toEqual(E({ cuentaAuto: !propia }))
    }
  })

  it('escrita de una forma que NAPIA no toca: dice que queda, haya o no una cuenta guardada por NAPIA; nunca que «sale sola»', async () => {
    for (const rara of ['login = pepita;Secreta1\n', 'username = pepita\n[default]\npassword = Secreta1\n']) {
      const m = mundo({ conf: rara }), c = await m.abrir()
      expect(m.estado(c)).toEqual(E({ cuentaViejaQueda: 'rara' }))
      await c.poner(MIA, false)
      for (const x of [c, await m.abrir()]) expect(m.estado(x)).toEqual(E({ cuentaViejaQueda: 'rara' }))
      expect(m.disco).toMatchObject({ conf: rara, escrituras: 0 })
    }
    // la cuenta al azar del propio sockseek no deja ninguna contraseña escrita; y donde la cuenta va por el archivo es otro aviso
    const azar = mundo({ conf: 'random-login = true\n' })
    expect(azar.estado(await azar.abrir()).cuentaViejaQueda).toBeUndefined()
    const portable = mundo({ conf: 'login = pepita;Secreta1\n', portable: true })
    expect(portable.estado(await portable.abrir())).toMatchObject({ cuentaEnArchivo: true, cuentaViejaEnArchivo: false })
    expect(portable.estado(await portable.abrir()).cuentaViejaQueda).toBeUndefined()
  })
})
