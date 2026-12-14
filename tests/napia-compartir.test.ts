// «Compartir en Soulseek» (core/sockseek/compartir.ts; decisión del autor para la 1.1, 13/12/2026): de fábrica no se comparte
// nada; nunca la raíz de un disco, una carpeta «PAILA-trabajo» ni una de datos de NAPIA o PAILA (ni lo que las contiene); los
// límites quedan dentro de lo razonable; y a sockseek solo se le pasa algo si sabe compartir (desde 3.1.0-napia.5).
// Lo que hace sockseek con eso (índice, búsquedas, subidas, pausa) lo prueba compartir.patch (NapiaShareTests).
import { describe, expect, it } from 'vitest'
import { argsCompartir, COMPARTIR_FABRICA, compartirDe, leerSubidas, noSePuedeCompartir, podarSubidas, subidasDeLaSemana } from '@paila/core/sockseek/compartir'
import { aceptaCompartir } from '@paila/core/sockseek/config'

const datos = ['C:\\Users\\ana\\AppData\\Roaming\\NAPIA', 'C:\\Users\\ana\\AppData\\Roaming\\PAILA']

describe('compartir en Soulseek', () => {
  it('de fábrica no se comparte nada, con 2 subidas a la vez y 500 KB/s', () => {
    expect(COMPARTIR_FABRICA).toEqual({ carpeta: null, subidas: 2, velocidadKib: 500, pausarAlBajar: false, alPrender: false })
    expect(compartirDe(undefined)).toEqual(COMPARTIR_FABRICA)
    expect(argsCompartir(COMPARTIR_FABRICA, 'p', '3.1.0-napia.5', datos)).toEqual([])
  })

  it('los límites guardados quedan dentro de lo razonable', () => {
    expect(compartirDe({ carpeta: 'D:\\Musica', subidas: 0, velocidadKib: 1, pausarAlBajar: true })).toEqual({ carpeta: 'D:\\Musica', subidas: 1, velocidadKib: 50, pausarAlBajar: true, alPrender: false })
    expect(compartirDe({ subidas: 99, velocidadKib: Number.NaN })).toMatchObject({ subidas: 10, velocidadKib: 500 })
  })

  it('nunca un disco entero, una carpeta de trabajo de PAILA ni una de datos', () => {
    expect(noSePuedeCompartir('F:\\', datos)).toBe('raiz')
    expect(noSePuedeCompartir('D:\\PAILA-trabajo', datos)).toBe('trabajo')
    expect(noSePuedeCompartir('D:\\PAILA-trabajo\\Música-copia', datos)).toBe('trabajo')
    expect(noSePuedeCompartir('C:\\Users\\ana\\AppData\\Roaming\\NAPIA\\sockseek', datos)).toBe('datos')
    expect(noSePuedeCompartir('C:\\Users\\ana\\AppData', datos)).toBe('datos') // la contiene
    expect(noSePuedeCompartir('F:\\Música', datos)).toBeNull()
    expect(noSePuedeCompartir('C:\\Users\\ana\\Music', datos)).toBeNull()
  })

  it('a sockseek: la carpeta y los límites, solo si sabe compartir y la carpeta se puede', () => {
    const c = compartirDe({ carpeta: 'F:\\Música' })
    expect(argsCompartir(c, 'C:\\datos\\compartir-pausa', '3.1.0-napia.6', datos)).toEqual(['--share', 'F:\\Música', '--upload-slots', '2', '--upload-speed-limit-kib', '500', '--share-pause-file', 'C:\\datos\\compartir-pausa'])
    expect(argsCompartir(c, 'p', '3.1.0-napia.5', datos)).toEqual([]) // sin la clave del servidor (revisión del 13/12, M1)
    expect(argsCompartir(c, 'p', '3.1.0-napia.4', datos)).toEqual([])
    expect(argsCompartir(c, 'p', '3.1.0', datos)).toEqual([])
    expect(argsCompartir(compartirDe({ carpeta: 'D:\\PAILA-trabajo\\x' }), 'p', '3.1.0-napia.6', datos)).toEqual([])
    expect(aceptaCompartir('3.1.0-napia.6')).toBe(true)
    expect(aceptaCompartir('3.1.0-napia.5')).toBe(false)
    expect(aceptaCompartir('3.1.1-napia.1')).toBe(true)
    expect(aceptaCompartir(null)).toBe(false)
  })

  it('el registro de subidas: se pasa a sockseek y cuenta los temas de los últimos 7 días, sin saber quién', () => {
    const c = compartirDe({ carpeta: 'F:\\Música' })
    expect(argsCompartir(c, 'p', '3.1.0-napia.7', datos, 'C:\\datos\\compartir-subidas.log').slice(-2)).toEqual(['--share-log', 'C:\\datos\\compartir-subidas.log'])
    expect(argsCompartir(c, 'p', '3.1.0-napia.6', datos, 'C:\\datos\\compartir-subidas.log')).not.toContain('--share-log') // la napia.6 no lo conoce
    const ahora = Date.parse('2026-12-13T21:00:00Z')
    const texto = [
      '2026-12-13T20:00:00Z\t5140530\tMusica\\Zamba.mp3',
      '2026-12-10T08:00:00Z\t2777043\tMusica\\Italy.mp3',
      'renglón roto',
      '2026-12-01T08:00:00Z\t100\tMusica\\viejo.mp3',
      '2026-10-01T08:00:00Z\t100\tMusica\\muy viejo.mp3',
    ].join('\r\n')
    const s = leerSubidas(texto)
    expect(s).toHaveLength(4)
    expect(subidasDeLaSemana(s, ahora)).toEqual({ temas: 2, bytes: 5140530 + 2777043 })
    expect(subidasDeLaSemana([], ahora).temas).toBe(0)
    // se achica a lo de los últimos 30 días (y saca lo roto)
    expect(podarSubidas(texto, ahora)).toBe('2026-12-13T20:00:00Z\t5140530\tMusica\\Zamba.mp3\n2026-12-10T08:00:00Z\t2777043\tMusica\\Italy.mp3\n2026-12-01T08:00:00Z\t100\tMusica\\viejo.mp3\n')
    expect(podarSubidas('2026-12-13T20:00:00Z\t1\tx\n', ahora)).toBeNull()
  })
})
