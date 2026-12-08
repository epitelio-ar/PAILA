// El disco entero por carpeta (core/mb-carpeta.ts, 05/12): los temas de una carpeta van al disco que comparten, no cada uno al suyo.
import { describe, expect, it } from 'vitest'
import { discoPorCarpeta, type DiscoCandidato } from '@paila/core/mb-carpeta'

const estudio: DiscoCandidato = { id: 'e1', titulo: 'Esquivando charcos', anio: '1991', grupo: 'g-estudio', normal: true }
const reedicion: DiscoCandidato = { id: 'e2', titulo: 'Esquivando Charcos (remaster)', anio: '2008', grupo: 'g-estudio', normal: true }
const vivo: DiscoCandidato = { id: 'v', titulo: 'Bailando en una pata', anio: '1995', grupo: 'g-vivo', normal: false }
const recopilacion: DiscoCandidato = { id: 'r', titulo: 'Grandes éxitos', anio: '2005', grupo: 'g-rec', normal: false }
const tema = (fileId: number, discos: DiscoCandidato[], carpeta = 'La Renga/Esquivando charcos', albumHoy: string | null = null) => ({ fileId, carpeta, discos, albumHoy })

describe('el disco entero por carpeta', () => {
  it('todos los temas de la carpeta van al disco que comparten, aunque uno por su cuenta saliera en el vivo', () => {
    const r = discoPorCarpeta([tema(1, [vivo, estudio]), tema(2, [estudio, recopilacion]), tema(3, [reedicion]), tema(4, [vivo])])
    expect(r.get(1)).toEqual({ album: 'Esquivando charcos', year: '1991', releaseId: 'e1', temas: 3, deCarpeta: 4, normal: true })
    expect(r.get(2)?.album).toBe('Esquivando charcos')
    expect(r.get(3)?.year).toBe('1991') // la reedición es el mismo disco: el año es el más viejo
    expect(r.has(4)).toBe(false) // no está en ese disco: queda con lo suyo
  })

  it('con menos de 3 temas, o si el disco no junta el 60 % de la carpeta, no se elige nada', () => {
    expect(discoPorCarpeta([tema(1, [estudio]), tema(2, [estudio])]).size).toBe(0)
    expect(discoPorCarpeta([tema(1, [estudio]), tema(2, [estudio]), tema(3, [vivo]), tema(4, [recopilacion]), tema(5, [vivo])]).size).toBe(0)
  })

  it('a igual cantidad gana el que coincide con el tag de disco que ya tienen, después el de estudio', () => {
    const r = discoPorCarpeta([tema(1, [estudio, vivo]), tema(2, [estudio, vivo]), tema(3, [estudio, vivo], undefined, 'Bailando en una pata')])
    expect(r.get(1)?.album).toBe('Bailando en una pata')
    const s = discoPorCarpeta([tema(1, [vivo, estudio]), tema(2, [vivo, estudio]), tema(3, [vivo, estudio])])
    expect(s.get(1)?.album).toBe('Esquivando charcos')
  })

  it('cada carpeta por separado', () => {
    const r = discoPorCarpeta([tema(1, [estudio]), tema(2, [estudio]), tema(3, [estudio]), tema(4, [estudio], 'Mezcla'), tema(5, [vivo], 'Mezcla')])
    expect([...r.keys()].sort()).toEqual([1, 2, 3])
  })
})
