// "Artista entero, por discos" (DECISIONES 09/12; core/sockseek/discografia.ts y shared/discografia.ts): los discos de un artista
// según MusicBrainz (respuestas reales de Soda Stereo, recortadas, sin internet), la edición que se baja de cada uno, las listas que
// van a NAPIA (lo que no tenés como "Un disco", lo que tenés a medias solo con lo que falta) y la carpeta "Artista/Disco".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { discografia, original, temasDeDisco, tipoDe } from '@paila/core/sockseek/discografia'
import { carpetaLista } from '@paila/core/sockseek/carpetas'
import { Tanda } from '@paila/core/sockseek/tanda'
import { TandaGuardada } from '@paila/core/sockseek/tanda-guardada'
import { listasDeDiscos, OCULTO, TILDADO, type DiscoConTemas } from '@paila/shared/discografia'
import type { Pedir } from '@paila/core/sockseek/disco'

const ARTISTAS = { artists: [
  { id: 'otro', name: 'Soda Stereo Tributo', score: 100 },
  { id: 'soda', name: 'Soda Stereo', score: 98 },
] }
const g = (id: string, title: string, fecha: string, primary: string, secondary: string[] = []) => ({ id, title, 'first-release-date': fecha, 'primary-type': primary, 'secondary-types': secondary })
const GRUPOS = { 'release-group-count': 8, 'release-groups': [
  g('hits', 'Me verás volver · Hits & +', '2007-06-28', 'Album', ['Compilation']),
  g('languis', 'Languis', '1989-02-28', 'EP'),
  g('doble', 'Doble vida', '1988', 'Album'),
  g('soda', 'Soda Stereo', '1984', 'Album'),
  g('signos', 'Signos', '1986', 'Album'),
  g('zona', 'Zona de promesas: Mixes 1984-1993', '1993', 'Album', ['Remix']),
  g('ultimo', 'El último concierto', '1997-12-16', 'Album', ['Live']),
  g('ruido', 'Ruido blanco', '1987', 'Album', ['Live']),
] }
const SIGNOS = ['Sin sobresaltos', 'El rito', 'Prófugos', 'No existes', 'Persiana americana', 'En camino', 'Signos', 'Final caja negra']
const ed = (id: string, date: string, format: string, titulos: string[], extra: object = {}) => ({ id, title: 'Signos', date, country: 'AR', status: 'Official', 'artist-credit': [], ...extra,
  media: [{ format, 'track-count': titulos.length, tracks: titulos.map((t, i) => ({ title: t, length: 260000 + i * 1000 })) }] })
const EDICIONES = { releases: [
  ed('vinilo86', '1986', '12" Vinyl', SIGNOS),
  ed('lujo', '2007-07-24', 'CD', [...SIGNOS, 'Persiana americana (demo)', 'Bonus']),
  ed('digital07', '2007-07-24', 'Digital Media', SIGNOS.map((t) => (t === 'El rito' ? 'El rito - Remastered 2007' : t))),
  ed('cd86', '1986', 'CD', SIGNOS),
  ed('pirata', '1985', 'CD', SIGNOS, { status: 'Bootleg' }),
  // un casete con temas de más no cambia la cantidad de siempre (se cuenta en CD y digital)
  ed('casete', '1986', 'Cassette', [...SIGNOS, 'Extra 1', 'Extra 2']),
  ed('casete2', '1987', 'Cassette', [...SIGNOS, 'Extra 1', 'Extra 2']),
  ed('casete3', '1988', 'Cassette', [...SIGNOS, 'Extra 1', 'Extra 2']),
] }

const pedidos: string[] = []
let sinBusqueda = false
const pedir: Pedir = async (url) => {
  pedidos.push(url)
  if (url.includes('/artist/?query=')) return ARTISTAS
  // la búsqueda trae solo los que tienen alguna edición oficial; la lista de siempre, también los piratas
  if (url.includes('/release-group/?query=') && url.includes('soda')) { if (sinBusqueda) throw new Error('HTTP 503'); return { count: GRUPOS['release-groups'].length, 'release-groups': GRUPOS['release-groups'] } }
  if (url.includes('/release-group?artist=soda')) return { ...GRUPOS, 'release-group-count': 9, 'release-groups': [...GRUPOS['release-groups'], g('beta', 'Signos (demos piratas)', '1986', 'Album')] }
  if (url.includes('/release?release-group=signos')) return EDICIONES
  throw new Error('sin internet')
}
const nada = async () => {}

describe('los discos de un artista', () => {
  it('elige al que se llama así (no al tributo) y separa estudio, EP, en vivo, compilados y otros, cada grupo del más viejo al más nuevo', async () => {
    const d = await discografia('soda stereo', pedir, nada)
    expect(d.artista).toBe('Soda Stereo')
    expect(d.discos.map((x) => `${x.tipo}:${x.titulo}:${x.anio}`)).toEqual([
      'estudio:Soda Stereo:1984', 'estudio:Signos:1986', 'estudio:Doble vida:1988', 'ep:Languis:1989',
      'vivo:Ruido blanco:1987', 'vivo:El último concierto:1997', 'compilado:Me verás volver · Hits & +:2007', 'otro:Zona de promesas: Mixes 1984-1993:1993',
    ])
    // de fábrica: estudio tildado, en vivo sin tildar, compilados ocultos (DECISIONES 09/12)
    expect([TILDADO.estudio, TILDADO.vivo, TILDADO.ep, OCULTO.compilado, OCULTO.otro, OCULTO.vivo]).toEqual([true, false, false, true, true, false])
  })

  it('sin la búsqueda (no contesta), usa la lista de siempre, con piratas y todo', async () => {
    sinBusqueda = true
    try { expect((await discografia('Soda Stereo', pedir, nada)).discos.map((x) => x.titulo)).toContain('Signos (demos piratas)') } finally { sinBusqueda = false }
    expect((await discografia('Soda Stereo', pedir, nada)).discos.map((x) => x.titulo)).not.toContain('Signos (demos piratas)')
  })

  it('un compilado en vivo es compilado; una banda de sonido, otro', () => {
    expect(tipoDe({ 'primary-type': 'Album', 'secondary-types': ['Compilation', 'Live'] })).toBe('compilado')
    expect(tipoDe({ 'primary-type': 'Album', 'secondary-types': ['Soundtrack'] })).toBe('otro')
    expect(tipoDe({ 'primary-type': 'EP' })).toBe('ep')
  })

  it('sin MusicBrainz, o si no conoce al artista, lo dice (sin discos)', async () => {
    expect(await discografia('Soda Stereo', async () => { throw new Error('fetch failed') }, nada)).toEqual({ artista: 'Soda Stereo', discos: [], sinMusicbrainz: true })
    expect(await discografia('Nadie', async () => ({ artists: [{ id: 'x', name: 'Otro', score: 40 }] }), nada)).toMatchObject({ discos: [], sinMusicbrainz: true })
  })
})

describe('la edición que se baja', () => {
  it('la original: la cantidad de temas de siempre (no la de lujo), la más vieja, y a igual fecha el CD antes que el vinilo; nunca un pirata', () => {
    expect(original(EDICIONES.releases)?.id).toBe('cd86')
    expect(original([EDICIONES.releases[4]])).toBeNull()
    // sin CD ni digital, la más común de las que hay
    expect(original(EDICIONES.releases.filter((e) => e.id.startsWith('casete') || e.id === 'vinilo86'))?.id).toBe('casete')
  })

  it('trae sus temas con duración, sin "Remastered", en un solo pedido', async () => {
    pedidos.length = 0
    const r = (await temasDeDisco({ id: 'signos', titulo: 'Signos', anio: '1986', tipo: 'estudio' }, 'Soda Stereo', pedir, nada))!
    expect(pedidos).toHaveLength(1)
    expect(r.edicion).toMatchObject({ fuente: 'musicbrainz', id: 'cd86', artista: 'Soda Stereo', titulo: 'Signos', anio: '1986', formato: 'CD', temas: 8, clase: 'original' })
    expect(r.temas.slice(0, 2)).toEqual([{ n: 1, artist: 'Soda Stereo', title: 'Sin sobresaltos', duration: 260 }, { n: 2, artist: 'Soda Stereo', title: 'El rito', duration: 261 }])
  })
})

describe('lo que va a NAPIA', () => {
  const disco = (id: string, titulo: string, n: number): { disco: { id: string; titulo: string; anio: string; tipo: 'estudio' }; conTemas: DiscoConTemas } => ({
    disco: { id, titulo, anio: '1986', tipo: 'estudio' },
    conTemas: { edicion: { fuente: 'musicbrainz', id: `ed-${id}`, artista: 'Soda Stereo', titulo, anio: '1986', pais: 'AR', formato: 'CD', temas: n, tipo: 'Album' },
      temas: Array.from({ length: n }, (_, i) => ({ n: i + 1, artist: 'Soda Stereo', title: `${titulo} ${i + 1}`, duration: 200 })) },
  })
  it('el que no tenés va como "Un disco"; el que tenés a medias, solo lo que falta; el que tenés entero, no va. Cada uno en "Artista/Disco"', () => {
    const ls = listasDeDiscos('Soda Stereo', [
      { ...disco('signos', 'Signos', 3), marcas: [null, 'falta', 'falta'] },
      { ...disco('doble', 'Doble vida', 3), marcas: ['tenes', 'mejorar', 'falta'] },
      // uno parecido (para confirmar en «Lista») cuenta como que lo tenés: no se baja repetido
      { ...disco('soda', 'Soda Stereo', 2), marcas: ['tenes', 'quizas'] },
    ])
    expect(ls.map((l) => [l.name, l.carpeta, l.tracks.map((t) => t.title), !!l.disco])).toEqual([
      ['Soda Stereo - Signos', ['Soda Stereo', 'Signos'], ['Signos 1', 'Signos 2', 'Signos 3'], true],
      ['Soda Stereo - Doble vida', ['Soda Stereo', 'Doble vida'], ['Doble vida 2', 'Doble vida 3'], false],
    ])
    expect(ls[0].disco).toMatchObject({ artista: 'Soda Stereo', titulo: 'Signos', edicion: { id: 'ed-signos' } })
    expect(ls[0].tracks[0]).toEqual({ artist: 'Soda Stereo', title: 'Signos 1', album: 'Signos', duration: 200 })
  })

  it('la carpeta: "Soda Stereo\\Signos", también para quien solo tiene el nombre (la tanda la anota, también al retomarla)', () => {
    expect(carpetaLista('Soda Stereo - Signos', ['Soda Stereo', 'Signos'])).toBe(path.join('Soda Stereo', 'Signos'))
    expect(carpetaLista('AC/DC - Back: in Black', ['AC/DC', 'Back: in Black'])).toBe(path.join('AC DC', 'Back in Black'))
    expect(carpetaLista('80s Mood')).toBe('80s Mood')
    const t = new Tanda()
    t.sumar({ name: 'Virus - Locura', source: 'MusicBrainz', skipped: [], tracks: [], carpeta: ['Virus', 'Locura'] })
    expect(carpetaLista('Virus - Locura')).toBe(path.join('Virus', 'Locura'))
    // si la renombrás, va con el nombre nuevo, como cualquier lista
    t.renombrar(t.items[0].id, 'Locura de Virus')
    expect(t.items[0].list.carpeta).toBeUndefined()
    expect(carpetaLista('Locura de Virus')).toBe('Locura de Virus')
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'paila-disc-')), 'tanda.json')
    const g2 = new Tanda()
    g2.sumar({ name: 'Charly García - Clics Modernos', source: 'MusicBrainz', skipped: [], tracks: [{ artist: 'Charly García', title: 'Nos Siguen Pegando Abajo', album: 'Clics Modernos', duration: 200 }], carpeta: ['Charly García', 'Clics Modernos'] })
    new TandaGuardada(f, g2).guardar()
    expect(new TandaGuardada(f, new Tanda()).retomar()).toBe(false)
    expect(carpetaLista('Charly García - Clics Modernos')).toBe(path.join('Charly García', 'Clics Modernos'))
  })
})
