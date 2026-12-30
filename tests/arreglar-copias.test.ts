// Los repetidos en palabras simples (ui/src/arreglarCopias.ts): cada motivo que escribe el núcleo tiene su razón corta, sin jerga, y cada
// copia dice algo que la distingue de las otras.
import { afterEach, describe, expect, it } from 'vitest'
import type { ItemPar, Track } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import { T as IDENTIDAD } from '@paila/core/identidad/identidad.textos'
import { T as DUPLICADOS } from '@paila/core/duplicates.textos'
import { cartaDe, razonDe } from '../apps/paila/ui/src/arreglarCopias'
import { RAZON } from '../apps/paila/ui/src/ArreglarRepetidos.textos'

afterEach(() => ponerIdioma('es'))
/** Los motivos y avisos que puede llevar un grupo, en el idioma puesto. */
const motivos = () => [...Object.keys(IDENTIDAD).map((k) => IDENTIDAD[k as keyof typeof IDENTIDAD] as string),
  DUPLICADOS.suenanDistinto, DUPLICADOS.otraVersion, DUPLICADOS.titulosDistintos, DUPLICADOS.muyCortos, DUPLICADOS.unoDuraMas(false, '12 s'), DUPLICADOS.unoDuraMas(true, '12 s'),
  DUPLICADOS.porArchivo, DUPLICADOS.porAudio, DUPLICADOS.porSonido, DUPLICADOS.compartenPedazo(44, ''), DUPLICADOS.compartenAudio(44, '')]

describe('la razón', () => {
  it('todos los motivos del núcleo tienen la suya, y es la misma en los dos idiomas', () => {
    const en = (i: 'es' | 'en') => { ponerIdioma(i); return motivos().map((m) => [m, razonDe(m)] as const) }
    const es = en('es'), ing = en('en')
    expect([...es, ...ing].filter(([, r]) => !r).map(([m]) => m)).toEqual([])
    expect(ing.map(([, r]) => r)).toEqual(es.map(([, r]) => r))
  })
  it('sin jerga a la vista', () => {
    for (const i of ['es', 'en'] as const) { ponerIdioma(i); expect(Object.values(RAZON).join(' ')).not.toMatch(/código|m[áa]ster\b|mono|est[ée]reo|stereo|kbps|code/i) }
  })
  it('con varios juntos, el que ayuda a elegir', () => {
    expect(razonDe(`${IDENTIDAD.parecido}; ${IDENTIDAD.codigo}`)).toBe('parecido')
    expect(razonDe(`${IDENTIDAD.canalesDistintos}; ${IDENTIDAD.quizasDisco}`)).toBe('estereo')
    expect(razonDe(`${IDENTIDAD.igual}; ${IDENTIDAD.enDisco}`)).toBe('igual')
    expect(razonDe('otra cosa')).toBeNull()
  })
})

const it_ = (id: number, rel: string, x: Partial<ItemPar> = {}): ItemPar => ({ id, rel, kbps: 900, duration: 180, grade: 'A', ...x })
const t = (id: number, x: Partial<Track>): [number, Track] => [id, { id, rel: '', ext: 'flac', codec: 'flac', artist: 'Katy Perry', albumArtist: null, title: 'I Kissed A Girl', album: null, ...x } as Track]

describe('las copias', () => {
  it('el nombre sale de los tags, y cada una dice lo suyo', () => {
    const c = cartaDe([it_(1, 'Biblioteca/Katy Perry/a.flac'), it_(2, 'Biblioteca/Katy Perry/b.mp3', { grade: 'B' }), it_(3, 'Recibidos/x/02 I Kissed a Girl.flac', { duration: 192 })],
      new Map([t(1, { album: 'One of the Boys' }), t(2, { ext: 'mp3', codec: 'mp3' }), t(3, { title: 'I Kissed a Girl' })]))
    expect([c.titulo, c.artista]).toEqual(['I Kissed A Girl', 'Katy Perry'])
    expect(c.copias.map((x) => [x.formato, x.suena, x.disco, x.enRecibidos, x.masLarga, x.otroNombre, x.ademas])).toEqual([
      ['FLAC', null, 'One of the Boys', false, 0, '', null], ['MP3', 'peor', '', false, 0, '', { carpeta: 'Katy Perry' }], ['FLAC', null, '', true, 12, '', null]])
  })
  it('«suena mejor» solo si es una sola y todas tienen nota', () => {
    const dos = (a: string | null, b: string | null) => cartaDe([it_(1, 'A/a.flac', { grade: a }), it_(2, 'B/b.mp3', { grade: b })], new Map()).copias.map((x) => x.suena)
    expect(dos('A', 'D')).toEqual(['mejor', null]); expect(dos('A', 'A')).toEqual([null, null]); expect(dos('A', null)).toEqual([null, null])
  })
  it('si dicen lo mismo, la carpeta; si están en la misma, el nombre del archivo', () => {
    const m = new Map([t(1, { album: 'X' }), t(2, { album: 'X' })])
    expect(cartaDe([it_(1, 'A/uno/a.flac'), it_(2, 'A/dos/a.flac')], m).copias.map((x) => x.ademas)).toEqual([{ carpeta: 'uno' }, { carpeta: 'dos' }])
    expect(cartaDe([it_(1, 'A/uno/a.flac'), it_(2, 'A/uno/a (2).flac')], m).copias.map((x) => x.ademas)).toEqual([{ archivo: 'a.flac' }, { archivo: 'a (2).flac' }])
  })
  it('mono, casi mono y estéreo se dicen como se midieron, y solo si no son todas iguales', () => {
    type C = ItemPar['canales']
    const c = (a: C, b: C) => cartaDe([it_(1, 'A/uno/a.flac', { canales: a }), it_(2, 'A/uno/b.flac', { canales: b })], new Map([t(1, { album: 'X' }), t(2, { album: 'X' })])).copias.map((x) => x.canales)
    expect(c('mono', 'estereo')).toEqual(['mono', 'estereo']); expect(c('casi-mono', 'estereo')).toEqual(['casi-mono', 'estereo'])
    expect(c('estereo', 'estereo')).toEqual([null, null]); expect(c(undefined, null)).toEqual([null, null])
    expect(c('mono', null)).toEqual(['mono', null]) // la que no se midió no se da por estéreo
  })
  it('dos renglones nunca dicen lo mismo, aunque una suene mejor o se llamen igual en carpetas que se llaman igual', () => {
    const m = new Map([t(1, { album: 'X' }), t(2, { album: 'X' }), t(3, { album: 'X' })])
    expect(cartaDe([it_(1, 'A/uno/a.flac', { grade: 'A' }), it_(2, 'A/dos/a.flac', { grade: 'C' })], m).copias.map((x) => x.ademas)).toEqual([{ carpeta: 'uno' }, { carpeta: 'dos' }])
    const tres = cartaDe([it_(1, 'M/A/CD1/a.flac'), it_(2, 'M/B/CD1/a.flac'), it_(3, 'CD1/a.flac')], m).copias.map((x) => JSON.stringify(x.ademas))
    expect(tres[0]).toBe('{"carpeta":"A / CD1"}'); expect(new Set(tres).size).toBe(3)
  })
  it('sin tags, el nombre del archivo', () => {
    const c = cartaDe([it_(1, 'Recibidos/01-05. Alan Parsons - The Gold Bug.opus'), it_(2, 'B/otro.mp3')], new Map())
    expect(c.titulo).toBeTruthy(); expect(c.copias[1].otroNombre).toBe('otro')
  })
})
