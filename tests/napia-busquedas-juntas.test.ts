// Las búsquedas a la vez (bajada real del 14/12/2026, D:\PAILA-trabajo\napia-bajada-1.1\bitacora.md). Las 4 primeras búsquedas
// de una lista salieron juntas y volvieron casi vacías (Soda 1 resultado, Gilda 1, Charly 0): Gilda bajó en MP3 habiendo 25 FLAC
// y Charly dijo «nadie lo tiene» en falso. No era el arranque en frío: medido con el servidor de sockseek, las mismas 4 juntas
// volvían igual de vacías un minuto después, y de a una traían 14 a 51 personas. Era el freno (freno.patch): una búsqueda muy
// popular (Daft Punk) llenaba la fila de conexiones y las que salían con ella, o 3 s después, perdían sus respuestas. sockseek
// 3.1.0-napia.9 (busquedas.patch) atiende primero lo más nuevo y repite una vez la búsqueda que perdió respuestas
// (--retry-starved), y nunca larga dos búsquedas con menos de 3 s entre una y otra (--search-gap); los tests de eso están en el parche (Sockseek.Core.Tests y Soulseek.Tests.Unit). Acá: que NAPIA se lo pida
// solo al sockseek que lo entiende, en las bajadas, en los discos enteros y en «Ver qué hay en la red».
import { describe, expect, it } from 'vitest'
import { buildArgs } from '@paila/core/sockseek/args'
import { aceptaRepetir } from '@paila/core/sockseek/config'
import { argsRed } from '@paila/core/sockseek/enlared'
// @ts-expect-error el script es .mjs sin tipos
import { VERSION_SOCKSEEK } from '../scripts/preparar-instalador.mjs'

const args = (repite?: boolean) => buildArgs({ csvPath: 'lista.csv', outputDir: null, options: { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: false }, freno: true, comodin: true, repite })

describe('NAPIA: las búsquedas que salen juntas', () => {
  it('solo el sockseek 3.1.0-napia.9 (o más nuevo) entiende --retry-starved y --search-gap; los demás no arrancarían con esa opción', () => {
    expect(aceptaRepetir('3.1.0-napia.9')).toBe(true)
    expect(aceptaRepetir('3.1.0-napia.10')).toBe(true)
    expect(aceptaRepetir('3.1.1-napia.1')).toBe(true)
    expect(aceptaRepetir('3.1.0-napia.8')).toBe(false) // el de la bajada del 14/12
    expect(aceptaRepetir('3.1.0')).toBe(false) // el oficial
    expect(aceptaRepetir('4.0.0-beta.7-napia.1')).toBe(false)
    expect(aceptaRepetir(null)).toBe(false)
    // el que va en el instalador lo entiende
    expect(aceptaRepetir(VERSION_SOCKSEEK)).toBe(true)
  })

  it('con ese sockseek, cada lista y cada consulta de la red le piden repetir lo que perdió respuestas; con otro, no', () => {
    expect(args(true)).toEqual(expect.arrayContaining(['--retry-starved', '--search-gap']))
    expect(args(true)[args(true).indexOf('--search-gap') + 1]).toBe('3000')
    expect(args(false)).not.toContain('--retry-starved')
    expect(args(false)).not.toContain('--search-gap')
    expect(args()).not.toContain('--retry-starved')
    expect(argsRed('Charly García - Demoliendo Hoteles', true)).toContain('--retry-starved')
    expect(argsRed('Charly García - Demoliendo Hoteles')).not.toContain('--retry-starved')
  })
})
