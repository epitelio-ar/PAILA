// Las carpetas en bloques, sin códigos con % (apps/paila/ui/src/ordenarRegla.ts): cada forma se pasa a la regla que entiende Organizar
// y vuelve igual, la de fábrica es la de siempre, y las dos tildes (número del tema, año del disco) cambian solo lo que dicen.
import { describe, expect, it } from 'vitest'
import { aRegla, conNumero, deRegla, esForma, FORMA_DE_FABRICA, FORMAS, ponerNumero } from '../apps/paila/ui/src/ordenarRegla'
import { aPatron, dePatron, ejemploNombre } from '../apps/paila/ui/src/nombrePiezas'
import { REGLA_ORDENAR } from '@paila/core/forma-actual'
import { targetFor, type TagRow } from '@paila/core/organizer'

describe('las carpetas en bloques', () => {
  it('la forma de fábrica es la de Ordenar: disco con año y sin número (el autor, 13/11)', () => {
    expect(aRegla(FORMA_DE_FABRICA)).toEqual(REGLA_ORDENAR)
    expect(conNumero(FORMA_DE_FABRICA)).toBe(false)
  })

  it('sin número y sin año (pedido del autor, 13/11)', () => {
    expect(aRegla({ ...FORMA_DE_FABRICA, anio: false }).rule).toBe('%artista%/%album%/%titulo%')
    expect(aRegla({ ...FORMA_DE_FABRICA, ...FORMAS.generos, archivo: ponerNumero(FORMAS.generos.archivo, true) }).rule).toBe('%genero%/%artista%/%n% - %titulo%')
    expect(aRegla({ ...FORMA_DE_FABRICA, archivo: ['artista', 'titulo'], soloCarpetas: true })).toEqual({ rule: '%artista%/%año% - %album%/%artista% - %titulo%', dest: 'Biblioteca', soloCarpetas: true })
  })

  it('cada forma vuelve igual al abrir el editor', () => {
    for (const k of Object.keys(FORMAS) as (keyof typeof FORMAS)[]) {
      for (const numero of [true, false]) for (const anio of [true, false]) {
        const f = { ...FORMA_DE_FABRICA, ...FORMAS[k], archivo: ponerNumero(FORMAS[k].archivo, numero), anio }
        const o = aRegla(f)
        expect(deRegla(o)).toMatchObject({ niveles: f.niveles, archivo: f.archivo })
        expect(conNumero(deRegla(o)!)).toBe(numero)
        expect(esForma(o, k)).toBe(true)
      }
    }
  })

  it('una regla escrita a mano que los bloques no saben armar queda en el modo avanzado', () => {
    expect(deRegla({ rule: '%albumartista%/%album%/%titulo%', dest: '' })).toBeNull()
    expect(deRegla({ rule: '%artista% - %titulo%', dest: '' })).toMatchObject({ niveles: [], archivo: ['artista', 'titulo'] })
  })
})

// el nombre del archivo con piezas, como las plantillas propias de Mp3tag o Picard pero sin escribir códigos (el autor, 05/12)
describe('el nombre del archivo armado con piezas', () => {
  it('cualquier orden y cualquier separador van y vuelven igual', () => {
    for (const sep of ['guion', 'espacio', 'bajo'] as const) {
      const x = { piezas: ['anio', 'artista', 'n', 'titulo'] as const, sep }
      expect(dePatron(aPatron({ ...x, piezas: [...x.piezas] }))).toEqual({ piezas: [...x.piezas], sep })
    }
    expect(aPatron({ piezas: ['artista', 'titulo'], sep: 'bajo' })).toBe('%artista%_%titulo%')
    expect(dePatron('%titulo%')).toEqual({ piezas: ['titulo'], sep: 'guion' })
  })

  it('lo que las piezas no saben armar queda para escribirlo a mano (modo avanzado)', () => {
    expect(dePatron('%n%. %titulo%')).toBeNull()
    expect(dePatron('[%album%] %titulo%')).toBeNull()
    expect(dePatron('%titulo% - %titulo%')).toBeNull()
  })

  it('en el editor de carpetas: el disco en el nombre y otro orden; sin título no hay forma', () => {
    const o = aRegla({ ...FORMA_DE_FABRICA, archivo: ['artista', 'album', 'titulo'], sep: 'bajo' })
    expect(o.rule).toBe('%artista%/%año% - %album%/%artista%_%album%_%titulo%')
    expect(deRegla(o)).toMatchObject({ archivo: ['artista', 'album', 'titulo'], sep: 'bajo' })
    expect(deRegla({ rule: '%artista%/%artista%', dest: '' })).toBeNull()
  })

  it('el ejemplo usa un tema tuyo y completa lo que le falta', () => {
    expect(ejemploNombre({ piezas: ['n', 'titulo'], sep: 'guion' })).toBe('07 - Embrolos, fatos y paquetes')
    expect(ejemploNombre({ piezas: ['artista', 'titulo'], sep: 'espacio' }, { artista: 'Sumo', titulo: null })).toBe('Sumo Embrolos, fatos y paquetes')
  })
})

describe('Organizar con el nombre armado con piezas', () => {
  const row = (album: string | null): TagRow => ({ id: 1, rootId: 1, rel: 'x/a.mp3', ext: 'mp3', kind: 'musica', artist: 'Sumo', albumArtist: null, title: 'Mejor no hablar', album, track: '3', year: null, genre: null })
  it('si falta un dato no quedan separadores dobles', () => {
    expect(targetFor(row(null), { rule: '%artista%_%album%_%titulo%', dest: '' })).toBe('Sumo_Mejor no hablar.mp3')
    expect(targetFor(row(null), { rule: '%artista% %album% %titulo%', dest: '' })).toBe('Sumo Mejor no hablar.mp3')
    expect(targetFor(row('Llegando los monos'), { rule: '%n%_%artista%_%titulo%', dest: '' }, false)).toBe('03_Sumo_Mejor no hablar.mp3')
  })
})
