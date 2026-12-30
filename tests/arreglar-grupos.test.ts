// Los renglones de una puerta de Arreglar juntos por carpeta (ui/src/arreglarGrupos.ts): ninguno queda afuera ni en dos.
import { describe, expect, it } from 'vitest'
import type { FilaParte } from '@paila/shared/arreglar-partes'
import { cuentaDe, ejemploDe, esperanCopia, porCarpeta, tildeDe, variados } from '../apps/paila/ui/src/arreglarGrupos'

let id = 0
const f = (campo: string, rel: string, despues: string | null = null, fileId = ++id): FilaParte => ({ clave: `${campo}|${++id}`, fileId, id, rel, campo, antes: null, despues, on: true })

describe('por carpeta', () => {
  it('lo que se mueve va por la carpeta adonde va; el resto, por donde está; primero la que tiene más', () => {
    const filas = [f('mover', 'Recibidos/x.mp3', 'Biblioteca/Ana/2024 - Uno/x.mp3'), f('mover', 'Recibidos/y.mp3', 'Biblioteca/Beto/Dos/CD 1/y.mp3'), f('mover', 'Recibidos/z.mp3', 'Biblioteca/Beto/Dos/CD 1/z.mp3'), f('mover', 'Recibidos/w.mp3', 'Biblioteca/w.mp3'), f('title', 'Ana/Uno/a.mp3', 'A')]
    const g = porCarpeta(filas, 'Biblioteca')
    expect(g.map((x) => [x.artista, x.disco, x.filas.length])).toEqual([['Beto', 'Dos / CD 1', 2], ['Ana', 'Uno', 1], ['', '', 1], ['Ana', '2024 - Uno', 1]])
    expect(g.flatMap((x) => x.filas.map((y) => y.clave)).sort()).toEqual(filas.map((x) => x.clave).sort())
  })
  it('los temas se cuentan una vez aunque cambien en dos cosas; una carpeta que empieza igual que la principal no se corta', () => {
    const [g] = porCarpeta([f('title', 'Biblioteca 2/Ana/a.mp3', 'x', 7), f('cover', 'Biblioteca 2/Ana/a.mp3', 'x', 7)], 'Biblioteca')
    expect([g.artista, g.disco, g.filas.length, g.temas]).toEqual(['Biblioteca 2', 'Ana', 2, 1])
  })
  it('los ejemplos de nombres: de carpetas distintas, y los que vacían un dato al final', () => {
    const filas = [f('bpm', 'A/1.mp3'), f('artist', 'A/2.mp3', 'Ana'), f('title', 'A/3.mp3', 'Uno'), f('year', 'B/4.mp3', '1999')]
    expect(variados(filas).map((x) => x.campo)).toEqual(['artist', 'year', 'title', 'bpm'])
    expect(variados(filas, 1)).toHaveLength(1)
  })
  it('un tema con tres datos por cambiar es un solo ejemplo, no tres', () => {
    const filas = [f('artist', 'A/1.mp3', 'Ana', 1), f('title', 'A/1.mp3', 'Uno', 1), f('filename', 'A/1.mp3', 'Ana - Uno', 1), f('title', 'A/2.mp3', 'Dos', 2)]
    expect(variados(filas).map((x) => [x.fileId, x.campo])).toEqual([[1, 'artist'], [2, 'title']])
  })
  it('de los que esperan, cuáles esperan a su otra copia y cuáles un nombre', () => {
    const papelera = (rel: string, antes: string) => ({ ...f('papelera', rel), antes })
    const queda = f('mover', 'Recibidos/dos.mp3', 'Biblioteca/La Renga/Dos.mp3'), gemelo = f('mover', 'Sueltos/cuatro.mp3', 'Biblioteca/Virus/Cuatro.mp3'), sinNombre = f('mover', 'Recibidos/x.mp3', 'Biblioteca/Sumo/Tres.mp3')
    const copias = [papelera('biblioteca/la renga/Dos.mp3', 'Otra/cosa.mp3'), papelera('Sueltos/cuatro copia.mp3', 'Sueltos/cuatro.mp3')]
    expect([...esperanCopia([queda, gemelo, sinNombre], copias)]).toEqual([queda.clave, gemelo.clave]); expect(esperanCopia([sinNombre], []).size).toBe(0)
  })
  it('con miles, al toque', () => {
    const muchas = Array.from({ length: 20_000 }, (_, i) => f('mover', `Recibidos/${i}.mp3`, `Biblioteca/A${i % 900}/D${i % 7}/${i}.mp3`)), t = Date.now()
    expect(porCarpeta(muchas, 'Biblioteca').reduce((a, x) => a + x.filas.length, 0)).toBe(20_000)
    expect(Date.now() - t).toBeLessThan(1500)
  })
})

describe('lo que recién llegó no lleva de disco la carpeta en la que bajó', () => {
  it('va por el disco de sus tags y, sin disco, junto como recién llegado', () => {
    const filas = [f('year', 'Recibidos/PAILA - lo que falta/a.mp3', '1999', 1), f('genre', 'Recibidos/otra/b.mp3', 'Pop', 2), f('year', 'Recibidos/PAILA - lo que falta/c.mp3', '2001', 3)]
    const g = porCarpeta(filas, 'Biblioteca', new Map([[1, { album: 'Sweetener', artist: 'Ariana Grande', albumArtist: null }], [2, { album: 'sweetener', artist: 'Ariana Grande', albumArtist: null }]]))
    expect(g.map((x) => [x.disco, x.artista, !!x.recien, x.filas.length])).toEqual([['Sweetener', 'Ariana Grande', false, 2], ['', '', true, 1]])
  })
  it('lo que se mueve sigue yendo por la carpeta adonde va', () => {
    expect(porCarpeta([f('mover', 'Recibidos/a.mp3', 'Biblioteca/Ana/Uno/a.mp3', 1)], 'Biblioteca', new Map([[1, { album: 'Otro', artist: 'X', albumArtist: null }]]))[0]).toMatchObject({ disco: 'Uno', artista: 'Ana' })
  })
})

describe('la tilde de un renglón', () => {
  const tres = [f('album', 'A/1.mp3', 'x'), f('year', 'A/1.mp3', '1'), f('track', 'A/1.mp3', '2')], dudas = [f('year', 'A/2.mp3', '3'), f('year', 'A/3.mp3', '4')].map((x) => ({ ...x, on: false }))
  const filas = [...tres, ...dudas], net = new Set(filas.map((x) => x.clave)), nada: ReadonlySet<string> = new Set()
  it('los que PAILA dejó para mirar se cuentan aparte y no la dejan a medias; tocarla no los tilda', () => {
    expect(cuentaDe(filas, net)).toEqual({ on: 3, mirar: 2, fuera: 0 })
    expect(tildeDe(filas, net)).toMatchObject({ todos: true, medio: false, alTocar: { on: false, claves: tres.map((x) => x.clave) } })
    const sin = filas.map((x) => ({ ...x, on: false }))
    expect(tildeDe(sin, net, tres.map((x) => x.clave)).alTocar).toEqual({ on: true, claves: tres.map((x) => x.clave) })
    expect(tildeDe(sin, net).alTocar.claves).toHaveLength(5)
  })
  it('lo que destildó la persona sí la deja a medias', () => {
    expect(cuentaDe(filas, nada)).toEqual({ on: 3, mirar: 0, fuera: 2 })
    expect(tildeDe(filas, nada)).toMatchObject({ todos: false, medio: true, alTocar: { on: true } })
  })
  it('lo que hay que mirar de a uno no se tilda de una', () => {
    const uno = [{ ...f('title', 'A/9.mp3', 'x'), on: false, mirar: 'letras' as const }]
    expect(tildeDe(uno, new Set([uno[0].clave])).apagada).toBe(true)
  })
})

describe('qué cambia, sin abrir', () => {
  it('la corrección más importante, lo que completa y lo que borra; de lo tildado', () => {
    const filas = [f('year', 'A/1.mp3', '1999'), { ...f('year', 'A/2.mp3', '2001'), antes: '2008' }, { ...f('artist', 'A/2.mp3', 'Léo Jaime'), antes: 'Leo Jaime' }, f('genre', 'A/1.mp3', 'Pop'), { ...f('bpm', 'A/1.mp3', null), antes: '0' }, { ...f('album', 'A/1.mp3', 'No'), on: false }]
    const e = ejemploDe(filas)
    expect([e.corrige?.despues, e.masCorrige, e.completa, e.borra]).toEqual(['Léo Jaime', 1, ['year', 'genre'], ['bpm']])
    expect(ejemploDe([filas[5]]).completa).toEqual(['album'])
    const tapa = (antes: string) => { const x = ejemploDe([{ ...f('cover', 'A/1.mp3', 'tapa nueva'), antes }]); return [x.completa, x.cambiaTapa] }
    expect([tapa('sin tapa'), tapa('con tapa')]).toEqual([[['cover'], false], [[], true]]) // la que ya tiene no «falta»
  })
})
