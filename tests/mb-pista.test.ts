// Tests del número de pista desde MusicBrainz (core/mb-pista.ts y criterioPista; D130b, 13/12): de qué disco sale, cuándo va sin
// tildar (otra edición, caja de varios discos, choca con otro tema o con el nombre del archivo) y cuándo no se propone.
import { describe, expect, it } from 'vitest'
import { comoSeLlama, marcarChoques, pistaPara, pistasDe, sinNumero, type Pista } from '@paila/core/mb-pista'
import { criterioPista } from '@paila/core/revision-internet'

const rel = (id: string, grupo: string, medio: object) => ({ id, 'release-group': { id: grupo }, media: [medio] })
const busqueda = (offset: number, disco = 1) => ({ position: disco, 'track-offset': offset, track: [{ number: String(offset + 1) }] })
const consulta = (pos: number, disco = 1) => ({ position: disco, tracks: [{ number: `A${pos}`, position: pos }] })
const disco = (id: string, titulo: string, normal = true) => ({ id, titulo, anio: '1991', grupo: `g-${id}`, normal })

describe('el lugar de la grabación en cada disco', () => {
  it('lee la búsqueda (track-offset) y la consulta por número (position), y dice si las ediciones coinciden', () => {
    const p = pistasDe([
      rel('cd', 'g1', busqueda(6)), rel('vinilo', 'g1', consulta(7)), // dos ediciones del mismo disco, el mismo lugar
      rel('deluxe', 'g2', busqueda(2)), rel('remaster', 'g2', busqueda(4)), // otra edición lo tiene en otro lugar
      rel('caja', 'g3', busqueda(0, 2)),
      { id: 'sin-medios', 'release-group': { id: 'g4' } },
    ], ['cd', 'deluxe', 'caja', 'sin-medios', null, 'otro'])
    expect(p).toEqual({ cd: { n: 7, d: 1, igual: true }, deluxe: { n: 3, d: 1, igual: false }, caja: { n: 1, d: 2, igual: true } })
  })
  it('guarda de qué grabación vino cada lugar; dos grabaciones en dos lugares del mismo disco no coinciden', () => {
    const p = pistasDe([
      { ...rel('ii', 'g1', busqueda(6)), titulo: 'Ramble On' }, { ...rel('ii', 'g1', busqueda(8)), titulo: 'Bron-Y-Aur Stomp' },
      { ...rel('iii', 'g2', busqueda(8)), titulo: 'Bron-Y-Aur Stomp' },
    ], ['ii', 'iii'])
    expect(p).toEqual({ ii: { n: 7, d: 1, igual: false, titulo: 'Ramble On' }, iii: { n: 9, d: 1, igual: true, titulo: 'Bron-Y-Aur Stomp' } })
  })
  it('sin número es vacío, 0 o algo que no es un número', () => {
    expect([null, '', '0', '00', 'x', '3', '03/12'].map(sinNumero)).toEqual([true, true, true, true, true, false, false])
  })
})

describe('qué número se propone', () => {
  const pistas: Record<string, Pista> = { e: { n: 7, d: 1, igual: true }, otra: { n: 3, d: 1, igual: false }, caja: { n: 2, d: 2, igual: true }, vivo: { n: 5, d: 1, igual: true } }
  const r = { album: 'Esquivando charcos', releaseId: 'e', discos: [disco('e', 'Esquivando charcos'), disco('otra', 'Despedazado por mil partes'), disco('vivo', 'En vivo', false)], pistas }
  it('del disco propuesto, si el tema no tiene álbum; nada si ya tiene número', () => {
    expect(pistaPara({ rel: 'La Renga/x.mp3', album: null, track: null }, r)).toEqual({ n: 7, desdeTag: false, dudoso: false, releaseId: 'e' })
    expect(pistaPara({ rel: 'La Renga/x.mp3', album: null, track: '2' }, r)).toBeNull()
    expect(pistaPara({ rel: 'x.mp3', album: null, track: null }, { ...r, album: null })).toBeNull()
  })
  it('si ya tiene álbum, solo de un disco que se llame igual (si no, puede ser de otro disco y no se propone)', () => {
    expect(pistaPara({ rel: 'x.mp3', album: 'esquivando charcos', track: '0' }, r)).toMatchObject({ n: 7, desdeTag: true, dudoso: false })
    expect(pistaPara({ rel: 'x.mp3', album: 'Despedazado por mil partes', track: null }, r)).toMatchObject({ n: 3, dudoso: true }) // otra edición dice otro lugar
    expect(pistaPara({ rel: 'x.mp3', album: 'En vivo', track: null }, r)).toMatchObject({ n: 5, dudoso: true }) // su tag es un vivo
    expect(pistaPara({ rel: 'x.mp3', album: 'Grandes éxitos', track: null }, r)).toBeNull()
  })
  it('va sin tildar si es de una caja de varios discos o si el nombre del archivo dice otro número', () => {
    expect(pistaPara({ rel: 'x.mp3', album: null, track: null }, { ...r, releaseId: 'caja' })).toMatchObject({ n: 2, dudoso: true })
    expect(pistaPara({ rel: 'L/03 - x.mp3', album: null, track: null }, r)).toMatchObject({ n: 7, dudoso: true })
    expect(pistaPara({ rel: 'L/07 - x.mp3', album: null, track: null }, r)).toMatchObject({ n: 7, dudoso: false })
  })
  it('la grabación de ese lugar tiene que ser el tema: otro nombre, nada; uno parecido, sin tildar (medición del 13/12)', () => {
    const lz = { title: 'Ramble On', album: 'Led Zeppelin II', releaseId: 'ii', pistas: { ii: { n: 7, d: 1, igual: true, titulo: 'Ramble On' } } }
    expect(pistaPara({ rel: 'x.flac', title: 'Bron-Y-Aur Stomp', album: 'Led Zeppelin II', track: null }, lz)).toBeNull()
    expect(pistaPara({ rel: 'x.flac', title: 'Ramble On (Original Mix)', album: 'Led Zeppelin II', track: null }, lz)).toMatchObject({ n: 7, dudoso: false })
    expect(pistaPara({ rel: 'x.flac', title: 'Ramble On (Live)', album: 'Led Zeppelin II', track: null }, lz)).toMatchObject({ n: 7, dudoso: true }) // otra versión
    const dub = { title: 'Set Fire to the Rain (Thomas Gold dub)', album: 'Set Fire to the Rain', releaseId: 's', pistas: { s: { n: 2, d: 1, igual: true } } }
    expect(pistaPara({ rel: 'x.mp3', title: 'Set Fire to the Rain', album: 'Set Fire to the Rain', track: null }, dub)).toMatchObject({ n: 2, dudoso: true })
    const mj = { title: 'Vietnam', album: 'Thriller', releaseId: 't', pistas: { t: { n: 6, d: 1, igual: true } } } // sin el nombre de cada lugar (caché de antes)
    expect(pistaPara({ rel: 'x.mp3', title: 'Billie Jean', album: null, track: null }, mj)).toBeNull()
    const nb = { title: 'Niña bonita', album: 'Mi niña bonita', releaseId: 'n', pistas: { n: { n: 1, d: 1, igual: true, titulo: 'Niña bonita' } } }
    expect(pistaPara({ rel: 'x.mp3', title: 'Mi niña bonita', album: null, track: null }, nb)).toMatchObject({ n: 1, dudoso: true })
  })
  it('dos temas del mismo disco en la carpeta con el mismo número, o uno que ya tiene ese número: sin tildar', () => {
    const p = (n: number) => ({ n, desdeTag: false, dudoso: false, releaseId: 'e' })
    const xs = [{ rel: 'L/a.mp3', album: 'Oktubre', p: p(1) }, { rel: 'L/b.mp3', album: 'Oktubre', p: p(1) }, { rel: 'L/c.mp3', album: 'Oktubre', p: p(2) }, { rel: 'L/d.mp3', album: 'Oktubre', p: p(3) }, { rel: 'M/e.mp3', album: 'Oktubre', p: p(3) }]
    marcarChoques(xs, new Map([['L|oktubre', new Set([2])]]))
    expect(xs.map((x) => x.p.dudoso)).toEqual([true, true, true, false, false])
  })
})

describe('el criterio del número de pista', () => {
  const caso = (confidence: 'alta' | 'media', suspicious: boolean, album: string) => ({ confidence, suspicious, album })
  it('del disco propuesto corre su suerte: de una recopilación no se propone', () => {
    expect(criterioPista(caso('alta', false, 'Oktubre'), {})).toBe('tildar')
    expect(criterioPista(caso('alta', false, 'Oktubre'), { dudoso: true })).toBe('dudoso')
    expect(criterioPista(caso('media', false, 'Oktubre'), {})).toBe('dudoso')
    expect(criterioPista(caso('alta', true, 'En vivo en Obras'), {})).toBe('descartar')
    expect(criterioPista(caso('alta', false, 'Tektones #3 (Selected By T78)'), {})).toBe('descartar')
  })
  it('del disco que ya dice el tag, aunque la respuesta propusiera otro disco', () => {
    expect(criterioPista(caso('alta', true, 'En vivo en Obras'), { desdeTag: true })).toBe('tildar')
    expect(criterioPista(caso('media', false, 'Oktubre'), { desdeTag: true })).toBe('dudoso')
    expect(criterioPista(caso('alta', false, 'Oktubre'), { desdeTag: true, dudoso: true })).toBe('dudoso')
  })
})

describe('¿la grabación es el tema?', () => {
  it('igual, parecido (otra versión, una palabra de más) u otra canción; sin nombre no se puede decir', () => {
    expect(comoSeLlama('Impressed (Rework)', 'Impressed - Rework')).toBe('igual')
    expect(comoSeLlama('Ramble On', 'Ramble On (Original Mix)')).toBe('igual')
    expect(comoSeLlama('Mi niña bonita', 'Niña bonita')).toBe('parecido')
    expect(comoSeLlama('Set Fire to the Rain', 'Set Fire to the Rain (Thomas Gold dub)')).toBe('parecido')
    expect(comoSeLlama('Billie Jean', 'Vietnam')).toBe('otro')
    expect(comoSeLlama('Never Gonna Give You Up', 'Tell It to My Heart')).toBe('otro')
    expect(comoSeLlama(null, 'Vietnam')).toBe('igual')
  })
})
