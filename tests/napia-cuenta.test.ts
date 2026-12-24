// La cuenta automática de Soulseek (core/sockseek/config.ts): NAPIA la inventa sola la primera vez; si ya tenés, va en dos casillas.
// Y el texto de la config cuando la contraseña pasa al cofre (core/sockseek/cuenta-texto.ts, E153): leer la cuenta y sacar la
// contraseña tocan solo lo de arriba del primer [perfil]; y cuándo sockseek lee ahí una cuenta que NAPIA no lee igual («rara»: no
// se toca). Lo que hace el guardián con eso: tests/napia-cuenta-cofre.test.ts y tests/napia-cuenta-no-abre.test.ts.
import { describe, expect, it } from 'vitest'
import { aceptaCuenta, configConCuenta, cuentaAlAzar, cuentaValida, ponerCuenta, readConfig } from '@paila/core/sockseek/config'
import { leerCuenta, sacarClave } from '@paila/core/sockseek/cuenta'
import { comoSockseek, enConf } from '@paila/core/sockseek/cuenta-texto'

const azar = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256)

describe('la cuenta de Soulseek sin el Bloc de notas', () => {
  it('una cuenta al azar: usuario de 12 y contraseña de 24, que se pueden escribir en la config', () => {
    const c = cuentaAlAzar(azar)
    expect(c.usuario).toMatch(/^napia[a-z2-9]{7}$/)
    expect(c.clave).toHaveLength(24)
    expect(cuentaValida(c.usuario) && cuentaValida(c.clave)).toBe(true)
    expect(cuentaAlAzar((n) => crypto.getRandomValues(new Uint8Array(n))).usuario).not.toBe(cuentaAlAzar((n) => crypto.getRandomValues(new Uint8Array(n))).usuario)
  })
  it('la config nueva tiene la cuenta, y sockseek la ve puesta', () => {
    const r = readConfig(configConCuenta('napiaabc', 'Secreta123'))
    expect(r).toMatchObject({ hasUser: true, hasPass: true })
  })
  it('ya tengo cuenta: cambia las líneas de arriba y deja lo demás (perfiles, carpeta, acciones)', () => {
    const antes = ['output-dir = D:/Bajado', 'username = vieja', 'pass = 1', '', '[lossless]', 'username = otra', 'pref-format = flac'].join('\n')
    const t = ponerCuenta(antes, 'berna', 'nueva')
    expect(t).toContain('username = berna\r\n')
    expect(t).toContain('password = nueva\r\n')
    expect(t).not.toContain('vieja')
    expect(t).toContain('output-dir = D:/Bajado')
    // la del perfil queda como estaba
    expect(t).toContain('[lossless]\r\nusername = otra')
    expect(ponerCuenta('', 'a', 'b')).toBe('username = a\r\npassword = b\r\n')
  })
  it('no acepta lo que rompería la config', () => {
    expect(cuentaValida(' berna')).toBe(false)
    expect(cuentaValida('a\nb')).toBe(false)
    expect(cuentaValida('')).toBe(false)
  })
})

describe('la contraseña sale de la config de sockseek (E153)', () => {
  it('la cuenta por el ambiente, solo desde el sockseek 3.1.0-napia.13', () => {
    expect(aceptaCuenta('3.1.0-napia.12')).toBe(false)
    expect(aceptaCuenta('3.1.0-napia.13')).toBe(true)
    expect(aceptaCuenta('3.1.0-napia.14')).toBe(true)
    expect(aceptaCuenta('3.1.1-napia.1')).toBe(true)
    for (const v of [null, '', '3.1.0', '3.0.6', '4.0.0-beta.7', '4.0.0-napia.20']) expect(aceptaCuenta(v), String(v)).toBe(false)
  })

  it('lee la cuenta como sockseek: arriba del primer [perfil], la última de cada una, con BOM, CRLF, comentarios y comillas', () => {
    expect(leerCuenta('\uFEFF# mi config\r\nusername = pepita\r\n  password =  Secreta 1  \r\n[flac]\r\npassword = otra\r\n')).toEqual({ usuario: 'pepita', clave: 'Secreta 1' })
    expect(leerCuenta('user=a\npass=b\n')).toEqual({ usuario: 'a', clave: 'b' })
    expect(leerCuenta('user = a\nusername = b\npass = "con = y # adentro"\n')).toEqual({ usuario: 'b', clave: 'con = y # adentro' })
    expect(leerCuenta('# password = comentada\nusername = a\n')).toEqual({ usuario: 'a', clave: null })
    expect(leerCuenta('output-dir = D:/x\n[perfil]\nusername = a\npassword = b\n')).toEqual({ usuario: null, clave: null })
    expect(leerCuenta('')).toEqual({ usuario: null, clave: null })
  })

  it('saca solo la línea de la contraseña de arriba; lo demás queda letra por letra (BOM, CRLF, comentarios, perfiles)', () => {
    const antes = '\uFEFF# mi config\r\noutput-dir = D:/Bajado\r\nusername = pepita\r\npassword = Secreta1\r\n\r\n# password = comentada\r\npass = Otra2\r\n[flac]\r\npassword = la-del-perfil\r\npref-format = flac'
    const despues = sacarClave(antes)
    expect(despues).toBe('\uFEFF# mi config\r\noutput-dir = D:/Bajado\r\nusername = pepita\r\n\r\n# password = comentada\r\n[flac]\r\npassword = la-del-perfil\r\npref-format = flac')
    expect(despues).not.toContain('Secreta1')
    expect(despues).not.toContain('Otra2')
    expect(readConfig(despues)).toMatchObject({ hasUser: true, hasPass: false, outputDir: 'D:/Bajado' })
    expect(leerCuenta(despues)).toEqual({ usuario: 'pepita', clave: null })
    // dos veces da lo mismo, y sin contraseña arriba no cambia nada
    expect(sacarClave(despues)).toBe(despues)
    for (const igual of ['', '\uFEFF', 'username = a\n', '[p]\npassword = x\n', 'a = 1\r\nb = 2']) expect(sacarClave(igual)).toBe(igual)
  })

  it('con finales de línea de Mac o Linux, mayúsculas o la contraseña en la primera o en la última línea', () => {
    expect(sacarClave('password = x\nusername = a\n')).toBe('username = a\n')
    expect(sacarClave('\uFEFFPassword = x\nusername = a\n')).toBe('\uFEFFusername = a\n')
    expect(sacarClave('username = a\n  PASS=x')).toBe('username = a\n')
    expect(sacarClave('username = a\r\npassword = x\r\n')).toBe('username = a\r\n')
    // sockseek no arranca con un «password =» vacío: la línea sale entera, nunca queda vacía
    expect(sacarClave('username = a\npassword = x\n')).not.toMatch(/pass/i)
  })

  it('la config como la lee sockseek: lo de un [default] es lo de arriba, `login`, un retorno de carro suelto y la cuenta al azar', () => {
    expect(comoSockseek('\uFEFFusername = "pepita"\r\npassword = Secreta1\r\n[flac]\r\npassword = no\r\n')).toEqual({ usuario: 'pepita', clave: 'Secreta1', azar: false })
    expect(comoSockseek('[otro]\nusername = x\n[default]\nusername = pepita\npassword = Secreta1\n')).toEqual({ usuario: 'pepita', clave: 'Secreta1', azar: false })
    expect(comoSockseek('login = pepita;Secreta;1\n')).toEqual({ usuario: 'pepita', clave: 'Secreta;1', azar: false })
    expect(comoSockseek('l = pepita\n')).toEqual({ usuario: 'pepita', clave: null, azar: false })
    expect(comoSockseek('username = pepita\rpassword = Secreta1\r')).toEqual({ usuario: 'pepita', clave: 'Secreta1', azar: false })
    expect(comoSockseek('# password = no\nrandom-login = true\n')).toEqual({ usuario: null, clave: null, azar: true })
    expect(comoSockseek('rl = false\n').azar).toBe(false)
  })

  it('«rara»: sockseek lee una cuenta que NAPIA no lee igual; la que NAPIA escribe y la que no tiene cuenta no lo son', () => {
    for (const normal of ['', '# nada\n', 'username = pepita\npassword = Secreta1\n', '\uFEFFusername = pepita\r\n[flac]\r\npassword = x\r\n', 'Username = pepita\nPASSWORD = "Secreta1"\n', configConCuenta('napiaabc', 'Clave123')]) {
      expect(enConf(normal).rara, JSON.stringify(normal)).toBe(false)
    }
    expect(enConf('username = pepita\npassword = Secreta1\n')).toEqual({ usuario: 'pepita', clave: 'Secreta1', hayUsuario: true, hayClave: true, claveEscrita: true, rara: false })
    expect(enConf(null)).toEqual({ usuario: null, clave: null, hayUsuario: false, hayClave: false, claveEscrita: false, rara: false })
    // la cuenta al azar del propio sockseek cuenta como «hay contraseña», pero no deja ninguna escrita; `login = …` sí
    expect(enConf('rl = true\n')).toMatchObject({ hayClave: true, claveEscrita: false, rara: true })
    expect(enConf('login = pepita;Secreta1\n')).toMatchObject({ clave: null, claveEscrita: true, rara: true })
    for (const rara of ['[default]\nusername = pepita\npassword = Secreta1\n', 'login = pepita;Secreta1\n', 'l = pepita;Secreta1\n', 'username = pepita\rpassword = Secreta1\r', 'rl = true\n', 'username = pepita\npassword = Secreta1\n[default]\npassword = Otra\n']) {
      expect(enConf(rara), JSON.stringify(rara)).toMatchObject({ hayUsuario: true, hayClave: true, rara: true })
    }
  })
})
