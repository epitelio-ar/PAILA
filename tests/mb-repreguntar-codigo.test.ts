// Lo que encontró solo el código de grabación no hace volver a preguntar por los vecinos de su carpeta (revisión del 26/12, D227):
// `repreguntar` (core/mb-guardadas.ts) mira el disco de todos para saber si la carpeta está despareja. Respuestas inventadas, sin red.
import { describe, expect, it } from 'vitest'
import { repreguntar, type Guardada } from '@paila/core/mb-guardadas'
import type { Candidato } from '@paila/core/musicbrainz'

const tema = (id: number) => ({ id, rel: `Artista/Disco/${id}.mp3`, title: `Tema ${id}`, artist: 'Artista', album: null, year: '1989', track: '1' }) as unknown as Candidato
// guardada antes del 05/12: sin la lista de discos
const vieja = (album: string, extra: object = {}) => ({ status: 'ok', result: { album, title: 'Tema', ...extra } }) as unknown as Guardada
const pregunta = (tercero: Guardada | null) => {
  const todos = [{ c: tema(1), k: vieja('El original') }, { c: tema(2), k: vieja('El original') }, { c: tema(3), k: tercero }]
  return repreguntar(todos)(todos[0].c, todos[0].k!)
}

describe('volver a preguntar por una carpeta despareja', () => {
  it('otro disco en una respuesta de siempre: sí', () => expect(pregunta(vieja('Verano 99'))).toBe(true))
  it.each([['solo el código', { soloCodigo: true, codigo: true }], ['una parecida', { soloCodigo: true, codigo: 'parecida' }], ['Deezer', { codigo: 'deezer' }]])(
    'otro disco en una que encontró %s: igual que si no hubiera respuesta', (_, extra) => {
      expect(pregunta(vieja('Verano 99', extra))).toBe(false)
      expect(pregunta(null)).toBe(false)
    })
})
