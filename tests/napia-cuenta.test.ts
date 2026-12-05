// La cuenta automática de Soulseek (core/sockseek/config.ts): NAPIA la inventa sola la primera vez; si ya tenés, va en dos casillas.
import { describe, expect, it } from 'vitest'
import { configConCuenta, cuentaAlAzar, cuentaValida, ponerCuenta, readConfig } from '@paila/core/sockseek/config'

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
