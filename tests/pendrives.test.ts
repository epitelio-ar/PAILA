// Los pendrives conectados (core/pendrives.ts): cuáles cuentan, y que al sistema se le pregunte solo cuando se enchufó o se sacó algo.
import { describe, expect, it } from 'vitest'
import { externoEnMac, leerUnidades, mirarPendrives, type Sistema } from '@paila/core/pendrives'

describe('qué es un pendrive', () => {
  it('en Windows: lo de USB o tarjeta, con su nombre (o sin él); ni el disco de la compu ni una letra vacía', () => {
    expect(leerUnidades('C|NVMe|Fixed|Windows\r\nE|USB|Removable|KINGSTON\r\nF|USB|Fixed|SSD | EXTERNO\r\nG|SD|Removable|\r\n|USB|Removable|\r\n')).toEqual([
      { ruta: 'E:\\', nombre: 'KINGSTON' }, { ruta: 'F:\\', nombre: 'SSD | EXTERNO' }, { ruta: 'G:\\', nombre: '' },
    ])
  })
  it('en Mac: ni el disco de la Mac ni una imagen .dmg abierta', () => {
    const info = (bus: string, interno: boolean) => `<dict><key>BusProtocol</key><string>${bus}</string><key>Internal</key><${interno}/></dict>`
    expect(externoEnMac(info('USB', false))).toBe(true)
    expect(externoEnMac(info('Secure Digital', true))).toBe(true)
    expect(externoEnMac(info('Apple Fabric', true))).toBe(false)
    expect(externoEnMac(info('Disk Image', false))).toBe(false)
  })
})

describe('mirar cada tanto', () => {
  function de(enchufado: () => string) {
    const veces = { lento: 0 }
    const s: Sistema = {
      enchufado: async () => enchufado(),
      deAfuera: async () => { veces.lento++; return [{ ruta: 'E:\\', nombre: 'KINGSTON' }, { ruta: 'F:\\', nombre: 'SSD' }].filter((d) => enchufado().includes(d.ruta)) },
      libre: async (r) => (r === 'E:\\' ? 28e9 : 1e12),
    }
    return { veces, s }
  }
  it('le pregunta al sistema de nuevo solo si algo cambió, también si es otro pendrive en la misma letra', async () => {
    let hay = 'E:\\1'
    const { s, veces } = de(() => hay), mirar = mirarPendrives(() => [], s)
    expect(await mirar()).toEqual([{ ruta: 'E:\\', nombre: 'KINGSTON', libre: 28e9 }])
    await mirar(); await mirar()
    expect(veces.lento).toBe(1)
    hay = 'E:\\2'; await mirar()
    expect(veces.lento).toBe(2)
    hay = ''
    expect(await mirar()).toEqual([])
  })
  it('dos pedidos a la vez esperan la misma respuesta', async () => {
    const { s, veces } = de(() => 'E:\\1'), mirar = mirarPendrives(() => [], s)
    await Promise.all([mirar(), mirar(), mirar()])
    expect(veces.lento).toBe(1)
  })
  it.runIf(process.platform === 'win32')('el disco donde está tu música no es para copiar', async () => {
    const { s } = de(() => 'E:\\1|F:\\2')
    expect((await mirarPendrives(() => ['F:\\Música'], s)()).map((p) => p.ruta)).toEqual(['E:\\'])
  })
})
