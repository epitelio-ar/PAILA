// El módulo que contesta «¿son el mismo?» (core/identidad; E179, paso 3), sin base ni archivos: la respuesta de un par, qué es
// «parte de un disco» y qué se hace con un grupo. Nombres inventados.
import { describe, expect, it } from 'vitest'
import { sonElMismo, type Sonido, type Tema } from '@paila/core/identidad/mismo'
import { carpetasNumeradas, partesDeDisco } from '@paila/core/identidad/disco'
import { decidirGrupo, type Candidato } from '@paila/core/identidad/grupo'

let n = 0
const tema = (rel: string, mas: Partial<Tema> = {}): Tema => ({ id: ++n, rel, artist: 'Los Inventados', title: 'Tema Uno', album: null, track: null, duration: 200, md5: null, canales: 'estereo', corr: 0.5, lufs: -10, lra: 6, isrc: [], ...mas })
const MONO = { canales: 'mono', corr: 1 } as const
const IGUAL: Sonido = { igual: true, masLargo: true, sim: 0.97 }
const PARECIDO: Sonido = { igual: true, masLargo: true, sim: 0.84 }
const DISTINTO: Sonido = { igual: false, masLargo: false, sim: 0.55 }

describe('sonElMismo: un par', () => {
  it('el mismo audio bit a bit es el mismo, digan lo que digan los nombres', () => {
    const v = sonElMismo(tema('a/Tema Uno.flac', { md5: 'x' }), tema('b/Tema Uno (Remix).flac', { md5: 'x', title: 'Tema Uno (Remix)' }), () => null)
    expect(v.r).toBe('identico')
  })
  it('suenan claramente igual y nada medido lo contradice: «suenan igual», que NO es «idéntico» (no se sabe si es la misma versión)', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac'), tema('b/Tema Uno.mp3'), () => IGUAL).r).toBe('igual')
  })
  it('suenan igual pero lo medido lo contradice: no se sabe (otro volumen u otro rango: puede ser otro máster; otro estéreo: otra mezcla)', () => {
    const a = tema('a/Tema Uno.flac')
    expect(sonElMismo(a, tema('b/Tema Uno.mp3', { lufs: -10.6, lra: 6.5, corr: 0.505 }), () => IGUAL).r).toBe('igual') // lo que mueve pasar a MP3
    expect(sonElMismo(a, tema('b/Tema Uno.mp3', { lufs: -7 }), () => IGUAL)).toMatchObject({ r: 'nose', motivo: expect.stringMatching(/volumen/) })
    expect(sonElMismo(a, tema('b/Tema Uno.mp3', { lra: 9 }), () => IGUAL).r).toBe('nose')
    expect(sonElMismo(a, tema('b/Tema Uno.mp3', { corr: 0.7 }), () => IGUAL)).toMatchObject({ r: 'nose', motivo: expect.stringMatching(/estéreo/) })
  })
  it('casi mono contra estéreo, y sin medir contra estéreo: no se sabe (F5)', () => {
    const e = tema('b/Tema Uno.flac')
    expect(sonElMismo(tema('a/Tema Uno.mp3', { canales: 'casi-mono', corr: 0.9994 }), e, () => IGUAL).r).toBe('nose')
    expect(sonElMismo(tema('a/Tema Uno.mp3', { canales: null, corr: null }), e, () => IGUAL)).toMatchObject({ r: 'nose', motivo: expect.stringMatching(/falta medir/) })
    // mono y casi mono, con el mismo volumen: nada lo contradice
    expect(sonElMismo(tema('a/Tema Uno.mp3', { canales: 'casi-mono', corr: 0.997 }), tema('b/Tema Uno.flac', MONO), () => IGUAL).r).toBe('igual')
  })
  it('la huella no se pide si no hace falta: audio idéntico, o dos lugares del mismo disco', () => {
    const nunca = () => { throw new Error('pidió la huella') }
    expect(sonElMismo(tema('a/Tema Uno.flac', { md5: 'x' }), tema('b/Tema Uno.flac', { md5: 'x' }), nunca).r).toBe('identico')
    expect(sonElMismo(tema('D/03 - Tema Uno.flac'), tema('D/05 - Tema Uno.flac'), nunca).r).toBe('otra')
  })
  it('dos pistas idénticas en dos lugares del mismo disco (dos silencios) son otra cosa, no repetidos (F4)', () => {
    const a = tema('Disco/07 - [silencio].flac', { album: 'Disco', track: '7', md5: 's' }), b = tema('Disco/08 - [silencio].flac', { album: 'Disco', track: '8', md5: 's' })
    expect(sonElMismo(a, b, () => null).r).toBe('otra')
  })
  it('una mide mono y la otra estéreo: otra versión, aunque ningún nombre lo diga', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac', MONO), tema('b/Tema Uno.flac'), () => PARECIDO).r).toBe('otra')
  })
  it('mono contra estéreo pero suenan casi idénticas: no se sabe (puede ser la misma con el estéreo perdido)', () => {
    expect(sonElMismo(tema('a/Tema Uno.mp3', MONO), tema('b/Tema Uno.flac'), () => IGUAL).r).toBe('nose')
  })
  it('suenan parecido pero no idéntico: no se sabe', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac'), tema('b/Tema Uno.mp3'), () => PARECIDO).r).toBe('nose')
  })
  it('el mismo código de grabación confirma lo que la huella deja en duda', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac', { isrc: ['ARAAA2600001'] }), tema('b/Tema Uno.mp3', { isrc: ['ARAAA2600001'] }), () => PARECIDO).r).toBe('igual')
  })
  it('el mismo código con un sonido que no coincide: no se sabe', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac', { isrc: ['ARAAA2600001'] }), tema('b/Tema Uno.mp3', { isrc: ['ARAAA2600001'] }), () => DISTINTO).r).toBe('nose')
  })
  it('sin huella para comparar: no se sabe', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac'), tema('b/Tema Uno.mp3'), () => null).r).toBe('nose')
  })
  it('suenan igual pero una dura más: no se sabe', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac', { duration: 200 }), tema('b/Tema Uno.mp3', { duration: 208 }), () => ({ igual: false, masLargo: true, sim: 0.96 })).r).toBe('nose')
  })
  it('los nombres dicen cosas distintas: idénticas, no se sabe; parecidas, otra versión. Nunca el mismo', () => {
    const a = tema('a/Tema Uno.flac'), b = tema('b/Tema Uno (Instrumental).flac', { title: 'Tema Uno (Instrumental)' })
    expect(sonElMismo(a, b, () => IGUAL).r).toBe('nose')
    expect(sonElMismo(a, b, () => PARECIDO).r).toBe('otra')
  })
  it('uno dice «Remastered» y el otro no (o dicen otro año): el sonido no lo distingue y falta la respuesta del dueño, no se sabe', () => {
    const r = tema('b/Tema Uno (Remastered 2011).flac', { title: 'Tema Uno (Remastered 2011)' })
    expect(sonElMismo(tema('a/Tema Uno.flac'), r, () => IGUAL).r).toBe('nose')
    expect(sonElMismo(tema('a/Tema Uno (Remastered 1996).flac', { title: 'Tema Uno (Remastered 1996)' }), r, () => IGUAL).r).toBe('nose')
    expect(sonElMismo(tema('a/Tema Uno (2011 Remastered).mp3', { title: 'Tema Uno' }), r, () => IGUAL).r).toBe('nose') // «2011 remastered» ≠ «remastered 2011»: ante la duda, no sé
    expect(sonElMismo(tema('c/Tema Uno (Remastered 2011).mp3', { title: 'Tema Uno (Remastered 2011)' }), r, () => IGUAL).r).toBe('igual')
  })
  it('un paréntesis que no dice nada de la grabación («(Official Video)») no cambia la respuesta', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac'), tema('b/Tema Uno (Official Video).mp3'), () => IGUAL).r).toBe('igual')
  })
  it('suenan igual pero cada uno dice otro disco (el disco y su reedición, un compilado): no se sabe', () => {
    expect(sonElMismo(tema('a/Tema Uno.flac', { album: 'Primer Disco' }), tema('b/Tema Uno.flac', { album: 'Grandes Inventos' }), () => IGUAL).r).toBe('nose')
    expect(sonElMismo(tema('a/Tema Uno.flac', { album: 'Primer Disco' }), tema('b/Tema Uno.flac', { album: null }), () => IGUAL).r).toBe('igual')
  })
  it('dos lugares distintos del mismo disco no son repetidos', () => {
    const a = tema('Disco/07 - Tema Uno.flac', { album: 'Disco Doble', track: '7' }), b = tema('Disco/21 - Tema Uno.flac', { album: 'Disco Doble', track: '21' })
    expect(sonElMismo(a, b, () => IGUAL).r).toBe('otra')
  })
})

describe('partesDeDisco', () => {
  const fila = (id: number, rel: string, album: string | null, ext = 'flac', sampleRate = 44100, bits = 16) => ({ id, rel, album, track: null, ext, sampleRate, bits })
  it('un disco en su carpeta, parejo: sí. Un tema solo con ese tag en otra carpeta: no', () => {
    const p = partesDeDisco([fila(1, 'D/01.flac', 'Disco'), fila(2, 'D/02.flac', 'Disco'), fila(3, 'D/03.flac', 'Disco'), fila(4, 'Descargas/suelto.flac', 'Disco'), fila(5, 'Descargas/otro.flac', null)])
    expect([1, 2, 3, 4, 5].map(p)).toEqual(['si', 'si', 'si', 'no', 'no'])
  })
  it('una carpeta armada de retazos (los mismos tags, calidades mezcladas) es dudosa, no un disco seguro ni temas sueltos', () => {
    const p = partesDeDisco([fila(1, 'D/01.flac', 'Disco'), fila(2, 'D/02.flac', 'Disco', 'flac', 48000, 24), fila(3, 'D/03.mp3', 'Disco', 'mp3'), fila(4, 'D/04.flac', 'Disco', 'flac', 192000, 24)])
    expect([1, 2, 3, 4].map(p)).toEqual(['dudoso', 'dudoso', 'dudoso', 'dudoso'])
  })
  it('dos temas de un disco entre muchos sueltos del artista: dudoso', () => {
    const p = partesDeDisco([fila(1, 'A/x.flac', 'Disco'), fila(2, 'A/y.flac', 'Disco'), ...[3, 4, 5, 6, 7, 8].map((i) => fila(i, `A/s${i}.flac`, null))])
    expect([1, 2, 3].map(p)).toEqual(['dudoso', 'dudoso', 'no'])
  })
  it('un álbum que no nombra nada («Unknown Album»), en archivos sin número de pista, no arma disco', () => {
    const p = partesDeDisco([fila(1, 'A/x.flac', 'Unknown Album'), fila(2, 'A/y.flac', 'Unknown Album'), fila(3, 'A/z.flac', 'Unknown Album')])
    expect([1, 2, 3].map(p)).toEqual(['no', 'no', 'no'])
  })
  it('un disco sin tag de álbum, o que se llama «Singles», se reconoce por la carpeta y los números de pista (F4)', () => {
    for (const album of [null, 'Singles', 'Untitled', 'Mix']) {
      const p = partesDeDisco([1, 2, 3, 4].map((i) => fila(i, `Los Inventados - Días (1999)/0${i} - Tema ${i}.mp3`, album, 'mp3')))
      expect([1, 2, 3, 4].map(p)).toEqual(['si', 'si', 'si', 'si'])
    }
  })
  it('el número con que empieza el nombre es una pista solo si la carpeta está numerada (F: «2Pac - …», «50 Cent - …»)', () => {
    const sueltos = ['50 Cent - Uno', '50 Cent - Dos', '100 gecs - Tres', '2Pac - Cuatro', '2Pac - Cinco', 'Otros - Seis'].map((x, i) => fila(i + 1, `Descargas/${x}.mp3`, null, 'mp3'))
    expect(sueltos.map((s) => partesDeDisco(sueltos)(s.id))).toEqual(['no', 'no', 'no', 'no', 'no', 'no'])
    // diez de «50 Cent - …» juntos tampoco: todos llevan el mismo número
    const todos50 = [1, 2, 3, 4].map((i) => fila(i, `50 Cent/50 Cent - Tema ${i}.mp3`, null, 'mp3'))
    expect(todos50.map((s) => partesDeDisco(todos50)(s.id))).toEqual(['no', 'no', 'no', 'no'])
    const num = carpetasNumeradas([...sueltos, ...[1, 2, 3].map((i) => ({ rel: `Disco/0${i} - Tema.mp3` }))])
    expect([num('Descargas/x.mp3'), num('Disco/x.mp3')]).toEqual([false, true])
    expect(sonElMismo(tema('Descargas/50 Cent - Uno.mp3', { sinNumerar: true }), tema('Descargas/2Pac - Uno.mp3', { sinNumerar: true }), () => IGUAL).r).toBe('igual')
  })
  it('un disco en vivo, con temas de 17 y de 45 minutos, es un disco (F4)', () => {
    const p = partesDeDisco([1, 2, 3].map((i) => ({ ...fila(i, `Los Inventados/2001 - Live en Obras/0${i} - Tema ${i}.flac`, 'Live en Obras'), track: String(i) })))
    expect([1, 2, 3].map(p)).toEqual(['si', 'si', 'si'])
  })
})

describe('decidirGrupo', () => {
  const c = (rel: string, mas: Partial<Candidato> = {}): Candidato => ({ ...tema(rel), disco: 'no', dejado: false, ...mas })
  const pruebas = (s: Sonido | null = IGUAL) => ({ sonido: () => s })
  it('solo lo idéntico se tilda solo: lo que suena igual va a «Para mirar» y elige la persona (F1, D247)', () => {
    const a = c('Descargas/Tema Uno.flac', { md5: 'x' }), b = c('Otra/Tema Uno.flac', { md5: 'x' }), m = c('Otra/Tema Uno.mp3'), d = decidirGrupo([a, b, m], a.id, pruebas())
    expect(d).toMatchObject({ keep: a.id, identicos: [b.id], iguales: [], mirar: [{ id: m.id }], otras: [] })
  })
  it('entre idénticas sueltas queda la que tiene más temas de su artista o disco en la carpeta; nunca por eso entre las que solo suenan igual', () => {
    const a = c('D/Tema Uno.mp3', { md5: 'x', hermanos: 0 }), b = c('Los Inventados - Días/Tema Uno.mp3', { md5: 'x', hermanos: 9 })
    expect(decidirGrupo([a, b], a.id, pruebas(null))).toMatchObject({ keep: b.id, identicos: [a.id] })
    const m = c('Los Inventados - Días/Tema Uno.flac', { hermanos: 9 })
    expect(decidirGrupo([a, m], a.id, pruebas()).keep).toBe(a.id)
  })
  it('el caso de las tres personas: un mono bajado a un canal contra el estéreo, parecido 1: no se propone sacar ninguno', () => {
    const e = c('Musica/Tema Uno.flac'), m = c('Musica/Tema Uno (mono).flac', { canales: 'mono', corr: 1 })
    for (const mejor of [e.id, m.id]) {
      const d = decidirGrupo([e, m], mejor, pruebas({ igual: true, masLargo: true, sim: 1 }))
      expect([d.identicos, d.iguales]).toEqual([[], []])
      expect(d.mirar).toHaveLength(1)
    }
  })
  it('no se tilda sacar un tema que es parte de un disco, ni seguro ni dudoso', () => {
    for (const disco of ['si', 'dudoso'] as const) {
      const a = c('Descargas/Tema Uno.flac'), b = c('Disco/03 - Tema Uno.mp3', { disco }), d = decidirGrupo([a, b], a.id, pruebas())
      expect([d.identicos, d.iguales]).toEqual([[], []])
      expect(d.mirar.map((m) => m.id)).toEqual([b.id])
      expect(d.mirar[0].motivo).toMatch(disco === 'si' ? /^es parte de un disco/ : /^puede ser parte de un disco/)
    }
  })
  it('si el mejor está suelto y el del disco es idéntico bit a bit, queda el del disco y se va el suelto', () => {
    const a = c('Descargas/Tema Uno.flac', { md5: 'x' }), b = c('Disco/03 - Tema Uno.flac', { md5: 'x', disco: 'si' }), d = decidirGrupo([a, b], a.id, pruebas(null))
    expect(d).toMatchObject({ keep: b.id, identicos: [a.id], mirar: [] })
  })
  it('dos discos con el mismo audio (uno entero adentro de otro): no se saca nada sola', () => {
    const a = c('Disco (Mono)/01.flac', { md5: 'x', disco: 'si' }), b = c('Disco (Mono y Estéreo)/01.flac', { md5: 'x', disco: 'si' }), d = decidirGrupo([a, b], a.id, pruebas(null))
    expect(d.identicos).toEqual([])
    expect(d.mirar).toHaveLength(1)
  })
  it('una copia idéntica adentro del mismo disco («03 - Tema (1)») sí sale: el disco no pierde ningún tema', () => {
    const a = c('Disco/03 - Tema Uno.flac', { md5: 'x', album: 'Disco', disco: 'si' }), b = c('Disco/03 - Tema Uno (1).flac', { md5: 'x', album: 'Disco', disco: 'si' })
    expect(decidirGrupo([a, b], a.id, pruebas(null))).toMatchObject({ keep: a.id, identicos: [b.id], mirar: [] })
    // pero si solo suenan igual (otro formato), no: «Para mirar»
    const m = c('Disco/03 - Tema Uno.mp3', { album: 'Disco', disco: 'si' })
    expect(decidirGrupo([a, m], a.id, pruebas())).toMatchObject({ identicos: [], iguales: [] })
    // ni si es idéntica pero está en OTRO lugar del disco y con otro nombre (un interludio y su «reprise»): cada una es un tema (F4)
    const i = c('Disco/09 - Interludio.flac', { md5: 'i', album: 'Disco', disco: 'si', title: 'Interludio' }), r = c('Disco/11 - Interludio (reprise).flac', { md5: 'i', album: 'Disco', disco: 'si', title: 'Interludio (reprise)' })
    const d = decidirGrupo([i, r], i.id, pruebas(null))
    expect([d.identicos, d.iguales, d.gemelos]).toEqual([[], [], []])
  })
  it('gemelos idénticos entre lo que no sale: uno sobra respecto del otro aunque no se sepa qué son contra el mejor', () => {
    const f = c('Otra/Tema Uno.flac'), a = c('Rock/Tema Uno.mp3', { md5: 'x' }), b = c('Rock/Tema Uno copia.mp3', { md5: 'x' })
    const d = decidirGrupo([f, a, b], f.id, pruebas(null))
    expect(d).toMatchObject({ keep: f.id, identicos: [], iguales: [] })
    expect(d.mirar.map((m) => m.id)).toEqual([a.id])
    expect(d.gemelos).toMatchObject([{ keep: a.id, identicos: [b.id] }])
  })
  it('lo que la persona dijo que se queda («No son duplicados», o lo devolvió de la papelera a mano) no se tilda, ni idéntico, ni contra una tercera copia mejor (F2)', () => {
    const a = c('Descargas/Tema Uno.flac'), b = c('Otra/Tema Uno.mp3', { dejado: true }), d = decidirGrupo([a, b], a.id, pruebas())
    expect([d.identicos, d.iguales]).toEqual([[], []])
    expect(d.mirar.map((m) => m.id)).toEqual([b.id])
    const x = c('A/Tema Uno.flac', { md5: 'x', dejado: true }), y = c('B/Tema Uno.flac', { md5: 'x', dejado: true }), z = c('Nueva/Tema Uno.flac', { md5: 'x' })
    const t = decidirGrupo([x, y, z], z.id, pruebas(null))
    expect([t.identicos, t.iguales, t.gemelos]).toEqual([[], [], []])
  })
  it('cada uno se compara con el que queda, no en cadena: lo que suena igual, para mirar; la otra versión, aparte', () => {
    const a = c('Descargas/Tema Uno.flac'), b = c('Otra/Tema Uno.mp3'), m = c('Mono/Tema Uno.flac', { canales: 'mono', corr: 1 })
    const d = decidirGrupo([a, b, m], a.id, { sonido: (x) => (x.id === m.id ? PARECIDO : IGUAL) })
    expect(d).toMatchObject({ keep: a.id, iguales: [], mirar: [{ id: b.id }] })
    expect(d.otras.map((o) => o.id)).toEqual([m.id])
  })
})
