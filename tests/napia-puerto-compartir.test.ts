// E39 (15/12, sin arreglar hasta el 18/12): NAPIA compartiendo con la ventana cerrada no le pedía al router que abriera el puerto;
// solo lo hacía la lista que baja, y al terminar lo cerraba aunque se siguiera compartiendo. Ahora compartir lo pide mientras la
// conexión está lista, y el mapeo (el mismo puerto) lo cierra solo el último que lo usa (apps/napia/electron/puerto-usos.ts).
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { puertoEnUso, soltarPuerto, usarPuerto } from '../apps/napia/electron/puerto-usos'

const leer = (f: string) => fs.readFileSync(`apps/napia/electron/${f}`, 'utf8')

describe('el puerto del router entre la bajada y compartir', () => {
  it('lo cierra solo el último que lo usa', () => {
    expect(puertoEnUso()).toBe(false)
    usarPuerto('compartir'); usarPuerto('lista')
    expect(soltarPuerto('lista')).toBe(false) // compartir lo sigue usando: no se cierra
    expect(puertoEnUso()).toBe(true)
    expect(soltarPuerto('compartir')).toBe(true)
    expect(puertoEnUso()).toBe(false)
  })

  it('compartir lo pide mientras la conexión está lista y lo suelta al dejar de compartir; la bajada y la prueba no lo cierran si otro lo usa', () => {
    const sp = leer('segundo-plano.ts'), ipc = leer('ipc.ts')
    expect(sp).toMatch(/const quiere = sp\.quedaPrendida && servidorSockseek\(\)\.estado === 'listo'/)
    expect(sp).toMatch(/usarPuerto\('compartir'\)/)
    expect(sp).toMatch(/if \(soltarPuerto\('compartir'\)\) await x\.a\.cerrar\(\)/)
    expect(sp).toMatch(/siCambiaCompartir\(\(\) => \{[^]*void sostenerPuerto\(\)/)
    expect(ipc).toMatch(/if \(a && soltarPuerto\('lista'\)\) await a\.cerrar\(\)/)
    expect(ipc).toMatch(/!puertoEnUso\(\)\) await a\.cerrar\(\)/)
  })
})
