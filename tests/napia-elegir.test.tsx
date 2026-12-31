// Elegir en los resultados de NAPIA (rediseño del 30/12, D254): lo elegido no se pierde al buscar otra cosa, no se baja dos veces, y lo que ya
// tenías y elegiste igual no se saltea. Lo que tenés sale de tu música, con su nota, y sin tildar.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { VistaBuscar } from '@paila/diseno'
import type { TemaHallado } from '@paila/shared/buscar'
import type { NapiaList } from '@paila/shared/napia'
import { cuantosDeCadaDisco, saltearTenes, type TemaPaila } from '@paila/core/sockseek/yatenes'
import { NADA, claveDe, aTexto, deTexto, listasParaBajar, losQueBajan, partesParaBajar, soltarParte, sumarPartes, tocarDeLista, tocarLista, tocarTema, tocarLosQueSeVen, type Elegido, type LoElegido, type TemaElegido } from '../apps/napia/ui/src/loElegido'
import Resultados from '../apps/napia/ui/src/Resultados'

const t = (artist: string, title: string, album: string | null = 'Disco'): TemaHallado => ({ artist, title, album, duration: 200, isrc: null })
const vistos = (ts: TemaHallado[], igual: string[] = []) => new Map(ts.map((x): [string, TemaElegido] => [claveDe(x), { tema: x, igual: igual.includes(x.title) }]))
const A = t('Virus', 'Uno'), B = t('Virus', 'Dos'), C = t('Virus', 'Tres'), OTRO = t('Soda', 'Zoom')
const lista = (name: string, ts: TemaHallado[]): NapiaList => ({ name, source: 'x', skipped: [], tracks: ts.map((x) => ({ artist: x.artist, title: x.title, album: x.album, duration: x.duration })) })

const cuantosTemas = (x: Elegido) => losQueBajan(x).length

describe('lo elegido', () => {
  it('se mantiene al buscar otra cosa, en el orden en que se eligió; tocarlo de nuevo lo saca', () => {
    let x = tocarTema(NADA, claveDe(B), vistos([A, B, C]))
    x = tocarTema(x, claveDe(OTRO), vistos([OTRO])) // otra búsqueda: B ya no se ve
    expect(cuantosTemas(x)).toBe(2)
    const [l] = listasParaBajar(x, 'Temas sueltos', 'Buscar')
    expect(l.name).toBe('Temas sueltos')
    expect(l.tracks.map((y) => y.title)).toEqual(['Dos', 'Zoom'])
    expect(cuantosTemas(tocarTema(x, claveDe(OTRO), vistos([OTRO])))).toBe(1)
  })
  it('con Mayús, el tramo; todos los que se ven, y de nuevo, ninguno', () => {
    const v = vistos([A, B, C])
    expect(cuantosTemas(tocarTema(tocarTema(NADA, claveDe(A), v), claveDe(C), v, true))).toBe(3)
    expect(cuantosTemas(tocarLosQueSeVen(tocarLosQueSeVen(NADA, v), v))).toBe(0)
  })
  it('un disco entero va como su propia lista, y sus temas elegidos aparte dejan de estarlo: no se bajan dos veces', () => {
    const v = vistos([A, B, OTRO]); let x = tocarTema(tocarTema(NADA, claveDe(A), v), claveDe(OTRO), v)
    x = tocarLista(x, 'disco:1', lista('Virus - Disco', [t('Virus', 'UNO', 'Disco (Remastered)'), B]))
    expect(cuantosTemas(x)).toBe(3)
    expect(listasParaBajar(x, 'Temas sueltos', 'Buscar').map((l) => [l.name, l.tracks.length])).toEqual([['Temas sueltos', 1], ['Virus - Disco', 2]])
    expect(cuantosTemas(tocarLista(x, 'disco:1', lista('', [])))).toBe(1)
  })
  it('una lista entera: lo que ya tenés bien queda sin tildar, la cuenta es lo que baja, y se tilda a mano', () => {
    const l = { ...lista('Virus - Disco', [A, B, C]), disco: { artista: 'Virus', titulo: 'Disco', edicion: null! } }, tenes = new Set([claveDe(A)])
    let x = tocarLista(NADA, 'disco:1', l, tenes)
    expect(cuantosTemas(x)).toBe(2)
    expect([A, B, C].map((y) => !x.listas.get('disco:1')!.no.has(claveDe(y)))).toEqual([false, true, true])
    // va igual a la tanda, que lo saltea (así la playlist sale entera); si le dijiste a NAPIA que no saltee, no va: no lo tildaste
    expect(listasParaBajar(x, '', '')[0].tracks.map((y) => [y.title, !!y.igual])).toEqual([['Uno', false], ['Dos', false], ['Tres', false]])
    expect(listasParaBajar(x, '', '', false)[0].tracks.map((y) => y.title)).toEqual(['Dos', 'Tres'])
    // sin un tema no va como disco: la carpeta entera de alguien los trae a todos
    expect(listasParaBajar(x, '', '')[0].disco).toBeUndefined()
    x = tocarDeLista(x, 'disco:1', claveDe(A))
    expect(cuantosTemas(x)).toBe(3)
    expect(listasParaBajar(x, '', '')[0]).toMatchObject({ disco: { titulo: 'Disco' }, tracks: [{ title: 'Uno', igual: true }, { title: 'Dos' }, { title: 'Tres' }] })
    // lo que sacaste vos, no va de ninguna forma
    x = tocarDeLista(x, 'disco:1', claveDe(B))
    expect(listasParaBajar(x, '', '')[0].tracks.map((y) => y.title)).toEqual(['Uno', 'Tres'])
    x = tocarDeLista(tocarDeLista(x, 'disco:1', claveDe(A)), 'disco:1', claveDe(C))
    expect(x.listas.size).toBe(0)
  })
  it('si ya lo tenés todo, no se elige; lo que tildaste suelto antes sigue tildado adentro', () => {
    const l = lista('L', [A, B])
    expect(tocarLista(NADA, 'l', l, new Set([claveDe(A), claveDe(B)]))).toBe(NADA)
    const x = tocarLista(tocarTema(NADA, claveDe(A), vistos([A], ['Uno'])), 'l', l, new Set([claveDe(A), claveDe(B)]))
    expect(losQueBajan(x).map((y) => y.title)).toEqual(['Uno'])
  })
  it('el número es lo que de verdad baja: sin repetidos y con «solo los primeros», como lo cuenta la tanda', () => {
    const x = tocarLista(NADA, 'p', lista('P', [A, B, A, C, t('Virus', 'Dos - 2007 Remaster')]))
    expect(losQueBajan(x)).toHaveLength(3)
    expect(losQueBajan(x, { sacarRemaster: true, primeros: 2 })).toHaveLength(2)
  })
  it('se guarda al cerrar NAPIA y vuelve igual; algo roto o de otra forma, nada', () => {
    let x = tocarTema(tocarTema(NADA, claveDe(OTRO), vistos([OTRO], ['Zoom'])), claveDe(C), vistos([C]))
    x = tocarLista(x, 'disco:1', lista('Virus - Disco', [A, B]), new Set([claveDe(A)]))
    const y = deTexto(aTexto(x))
    expect(listasParaBajar(y, 'Sueltos', 'f')).toEqual(listasParaBajar(x, 'Sueltos', 'f'))
    expect([...y.e.ids]).toEqual([...x.e.ids])
    expect(y.listas.get('disco:1')!.no).toEqual(new Set([claveDe(A)]))
    for (const roto of [null, '', '{', '[]', 'null', '{"temas":3}', '{"temas":[["a",{}],7,["b",{"tema":{"title":4}}]],"listas":[["l",{"lista":{"tracks":"x"}}],null]}']) expect(losQueBajan(deTexto(roto)), String(roto)).toEqual([])
  })
  it('se suelta recién cuando ya está en la tanda: lo que falla queda elegido, y lo elegido mientras tanto también', async () => {
    let x = tocarLista(tocarLista(tocarTema(NADA, claveDe(OTRO), vistos([OTRO])), 'd1', lista('Uno', [A])), 'd2', lista('Dos', [B]))
    const entraron: string[] = []
    const fallaron = await sumarPartes(partesParaBajar(x, 'Sueltos', 'f'), async (l) => {
      if (l.name === 'Uno') { x = tocarTema(x, claveDe(C), vistos([C])); throw new Error('no') }
      expect(losQueBajan(x).some((y) => y.title === l.tracks[0].title)).toBe(true) // todavía elegido mientras entra
      entraron.push(l.name)
    }, (p) => { x = soltarParte(x, p) })
    expect(entraron).toEqual(['Sueltos', 'Dos'])
    expect(fallaron).toEqual(['Uno'])
    expect(losQueBajan(x).map((y) => y.title)).toEqual(['Tres', 'Uno'])
  })
  it('sin nada, nada para bajar', () => expect(listasParaBajar(NADA, 'x', 'y')).toEqual([]))
})

describe('lo que ya tenés', () => {
  const mio = (id: number, title: string, grade: string, disco: string | null, artist = 'Virus'): TemaPaila => ({ id, rel: `${title}.mp3`, ext: 'mp3', artist, title, duration: 200, grade, flags: '', isrc: null, disco })
  const LIB = [mio(1, 'Uno', 'A', 'Disco'), mio(2, 'Dos', 'D', 'Disco (Remastered 2007)'), mio(3, 'Dos', 'A', 'Disco'), mio(4, 'Suelto', 'A', null), mio(5, 'Zoom', 'A', 'Disco', 'Soda')]
  it('dice la nota; elegido igual, se baja; de fábrica, se saltea', () => {
    const [x] = listasParaBajar(tocarTema(tocarTema(NADA, claveDe(A), vistos([A, C], ['Uno'])), claveDe(C), vistos([A, C])), 'x', 'y')
    expect(saltearTenes([{ artist: 'Virus', title: 'Uno', album: null, duration: 200 }], LIB).tenes).toEqual([{ artist: 'Virus', title: 'Uno', enPaila: 'Uno.mp3', nota: 'A' }])
    expect(x.tracks.map((y) => !!y.igual)).toEqual([true, false])
    expect(saltearTenes(x.tracks, LIB).faltan.map((y) => y.title)).toEqual(['Uno', 'Tres'])
  })
  it('cuántos temas tenés de un disco: distintos, del mismo artista, y sin importar la edición', () => {
    expect(cuantosDeCadaDisco([{ artista: 'Virus', titulo: 'Disco' }, { artista: 'Soda', titulo: 'disco' }, { artista: 'Virus', titulo: 'Otro' }, { artista: '', titulo: 'Disco' }], LIB)).toEqual([2, 1, 0, 0])
    expect(cuantosDeCadaDisco([{ artista: 'Virus', titulo: 'Disco' }], null)).toEqual([0])
  })
})

describe('la pantalla', () => {
  const nada = () => {}
  const elegido = (ids: string[]): LoElegido => ({ x: NADA, enLista: () => false, tocarDeLista: nada, tiene: (id) => ids.includes(id), tieneLista: () => false, tocar: nada, tocarTodos: nada, tocarLista: nada, soltar: nada, soltarParte: nada })
  const v = (mas: Partial<VistaBuscar>): VistaBuscar => ({
    api: { buscar: async () => ({ tipo: 'sinConexion' }), masEscuchado: async () => ({ nombre: '', fuente: '', temas: [] }), playlist: async () => ({ nombre: '', fuente: '', temas: [] }) },
    arriba: { tipo: 'tema', tema: A }, buscado: 'virus uno', corregido: null, onTalCual: nada, tuya: () => null, ocupado: false, temas: [B, C], versionesOcultas: 0, onVerVersiones: nada, artistas: [], discos: [], playlists: [],
    pildora: () => null, sinBoton: () => false, aviso: () => null, etiqueta: '', accion: '', onBajarArriba: nada, onBajarEscrito: nada, onBajarTema: nada, onSumar: nada, clave: claveDe, sueltos: new Set(), onSuelto: nada,
    nombreSueltos: () => '', cuantos: 10, onCuantos: nada, onArtista: nada, onPlaylist: nada, elegida: null, elegidaResumen: '', ...mas,
  })
  const html = (mas: Partial<VistaBuscar>, ids: string[] = []) => renderToStaticMarkup(<Resultados v={v(mas)} elegido={elegido(ids)} />)
  const casillas = (h: string) => [...h.matchAll(/<input[^>]*class="elegir"[^>]*>/g)].map((m) => / checked/.test(m[0]))

  it('el mejor primero, y nada viene tildado: ni lo que tenés ni lo que suena peor', () => {
    const h = html({ tuya: (x) => (x === A ? { marca: 'tenes', nota: 'A' } : x === B ? { marca: 'mejorar', nota: 'D' } : { marca: 'falta', nota: null }) })
    expect(h.indexOf('>Uno<')).toBeLessThan(h.indexOf('>Dos<'))
    expect(h).toContain('Ya la tenés')
    expect(h).toContain('La tuya suena peor')
    expect(casillas(h)).toEqual([false, false, false])
    expect(casillas(html({}, [claveDe(C)]))).toEqual([false, false, true])
  })
  it('corregido: dice qué muestra y deja buscar lo escrito tal cual, que además se puede elegir', () => {
    const h = html({ buscado: 'birus uno', corregido: 'Virus uno' })
    expect(h).toContain('Te muestro <b>Virus uno</b>')
    expect(h).toContain('Buscar «birus uno» tal cual')
    expect(casillas(h)).toHaveLength(4)
  })
  it('sin nada en el catálogo, queda lo escrito para elegir', () => {
    const h = html({ arriba: { tipo: 'literal', texto: 'dj zeta edit' }, buscado: 'dj zeta edit', temas: [] })
    expect(casillas(h)).toHaveLength(1)
    expect(h).toContain('Tal cual lo escribiste')
  })
})
