// Dos temas que irían al mismo lugar, y los discos que tienen algo sin contestar (prueba con personas, 29/12): «Las carpetas» decía
// «ninguno se mueve hasta que elijas» y movía uno de cada par (la copia de «Celular» ocupaba el lugar del disco), y «Arreglar todo junto»
// mudaba los temas 5 a 8 de un disco y dejaba los 1 a 4 donde estaban. Con archivos de verdad.
import { describe, expect, it } from 'vitest'
import { decidir, elegirCarpetas } from '@paila/core/revision-armar'
import { leerRevision } from '@paila/core/revision'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { sumarCarpetas } from '@paila/core/carpetas-cuenta'
import { armar, type Bib } from './arreglar-base'
import { grupoDe } from './repetidos-base'

const REGLA = { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca' }
type T = [string, Record<string, string>]
const disco = (carpeta: string, n: number, o: Record<string, string> = {}, desde = 1): T[] =>
  Array.from({ length: n }, (_, i): T => [`${carpeta}/0${i + desde} - Tema ${i + desde}.mp3`, { artist: 'Soda', title: `Tema ${i + desde}`, album: 'Salón', track: `${i + desde}`, ...o }])
const enBiblioteca = (b: Bib) => b.nombres().filter((x) => x.startsWith('Biblioteca/'))
const cartas = (b: Bib) => leerRevision(b.db, b.d.changes, b.d.organizer).decidir
const todoJunto = async (b: Bib) => b.aplicar(Object.values(leerRevision(b.db, b.d.changes, b.d.organizer).grupos).flat().filter((f) => f.on), { parte: false })

describe('un choque sin contestar no mueve a ninguno de los dos', () => {
  const armado = async () => {
    const b = await armar([...disco('Rock/Salón', 2), ...disco('Celular', 2), ['Sueltos/otro.mp3', { artist: 'Virus', title: 'Otro' }]])
    elegirCarpetas(b.d, REGLA)
    return b
  }
  it('ni en la puerta ni en «Arreglar todo junto»; lo demás sí se mueve', async () => {
    const b = await armado(), antes = b.nombres()
    expect(cartas(b).filter((c) => c.tipo === 'choque')).toHaveLength(2)
    expect(b.partes().carpetas.aplica.map((f) => f.rel)).toEqual(['Sueltos/otro.mp3'])
    const r = await todoJunto(b)
    expect(r.failed).toEqual([])
    expect(b.nombres().filter((x) => !x.includes('/otro') && !x.includes('/Otro'))).toEqual(antes.filter((x) => !x.includes('otro')))
  }, 60_000)
  it('al contestar «los dos» el lugar bueno es del que está con su disco, no de la copia suelta', async () => {
    const b = await armar([['Celular/Tema 1.mp3', { artist: 'Soda', title: 'Tema 1', album: 'Salón' }], ...disco('Rock/Salón', 4)])
    elegirCarpetas(b.d, REGLA)
    const c = cartas(b).find((x) => x.tipo === 'choque')!
    expect(c).toMatchObject({ rel: 'Celular/Tema 1.mp3', con: 'Rock/Salón/01 - Tema 1.mp3', conId: b.id('Rock/Salón/01 - Tema 1.mp3') })
    decidir(b.d, c.clave, 'version')
    expect(cartas(b)).toEqual([])
    const suyo = b.id('Rock/Salón/01 - Tema 1.mp3')
    await todoJunto(b)
    expect(b.id('Biblioteca/Soda/Salón/Tema 1.mp3')).toBe(suyo)
    expect(enBiblioteca(b)).toHaveLength(5)
  }, 60_000)
  it('«este no se mueve»: el otro sí', async () => {
    const b = await armar([['Celular/a.mp3', { artist: 'Soda', title: 'Uno' }], ['Rock/b.mp3', { artist: 'Soda', title: 'Uno' }]])
    elegirCarpetas(b.d, REGLA)
    const c = cartas(b)[0]; if (c.tipo !== 'choque') throw new Error('choque')
    decidir(b.d, c.clave, 'dejar')
    await todoJunto(b)
    expect(b.nombres()).toContain(c.rel)
    expect(enBiblioteca(b)).toHaveLength(1)
  }, 60_000)
  it('uno ya está en ese lugar y se iría a otro: tampoco se mueve ninguno', async () => {
    const b = await armar([['Biblioteca/Soda/Uno.mp3', { artist: 'Virus', title: 'Dos' }], ['Rock/b.mp3', { artist: 'Soda', title: 'Uno' }]])
    elegirCarpetas(b.d, REGLA)
    expect(b.partes().carpetas.aplica).toEqual([])
    expect(cartas(b)).toEqual([expect.objectContaining({ tipo: 'choque', rel: 'Rock/b.mp3', con: 'Biblioteca/Soda/Uno.mp3' })])
  }, 60_000)
  it('la pantalla Carpetas suma lo mismo; con los «(2)» aceptados, van los dos', async () => {
    const b = await armado(), plan = b.d.organizer.plan(REGLA)
    expect(sumarCarpetas(b.db, plan, false)).toHaveLength(1)
    expect(sumarCarpetas(b.db, plan, true)).toHaveLength(5)
    const r = await todoJunto(b)
    expect([r.failed, enBiblioteca(b).length]).toEqual([[], 5])
  }, 60_000)
})

describe('un disco se muda entero o espera entero', () => {
  it('4 de 8 tienen una copia sin decidir: esperan los 8, y se dice; al contestar, van todos', async () => {
    const b = await armar([...disco('Rock/Salón', 8), ...disco('Celular', 4), ['Rock/Salón/otro.mp3', { artist: 'Virus', title: 'Suelto en la carpeta' }]])
    guardarRepetidos(b.db, [1, 2, 3, 4].map((n) => grupoDe(b.db, [b.id(`Rock/Salón/0${n} - Tema ${n}.mp3`), b.id(`Celular/0${n} - Tema ${n}.mp3`)])))
    elegirCarpetas(b.d, REGLA)
    expect(b.partes().carpetas.aplica.map((f) => f.rel)).toEqual(['Rock/Salón/otro.mp3']) // lo que no es del disco no espera
    expect(leerRevision(b.db, b.d.changes, b.d.organizer).esperan).toMatchObject({ temas: 4, discos: [{ disco: 'Salón', carpeta: 'Rock/Salón', ids: { length: 4 }, faltan: 4 }] })
    for (const c of cartas(b)) if (c.tipo === 'par') decidir(b.d, c.clave, { quedaId: c.items.find((i) => i.rel.startsWith('Rock'))!.id })
    expect(leerRevision(b.db, b.d.changes, b.d.organizer).esperan).toBeUndefined()
    await todoJunto(b)
    expect(enBiblioteca(b).filter((x) => x.includes('/Salón/'))).toHaveLength(8)
    expect(b.nombres().filter((x) => x.startsWith('Rock/') || x.startsWith('Celular/'))).toEqual([])
  }, 60_000)
  it('un choque en un disco frena a ese disco y no a otro de la misma carpeta', async () => {
    const b = await armar([...disco('Bajadas', 3), ...disco('Bajadas', 3, { album: 'Otro disco', artist: 'Virus' }, 4), ['Celular/x.mp3', { artist: 'Soda', title: 'Tema 2', album: 'Salón' }]])
    elegirCarpetas(b.d, REGLA)
    await todoJunto(b)
    expect(enBiblioteca(b).map((x) => x.split('/')[1])).toEqual(['Virus', 'Virus', 'Virus'])
  }, 60_000)
  it('la copia de un tema que ya está en su lugar no frena: el disco queda entero igual', async () => {
    const b = await armar([['Biblioteca/Soda/Salón/Tema 1.mp3', { artist: 'Soda', title: 'Tema 1', album: 'Salón' }], ...disco('Bajadas', 3)])
    elegirCarpetas(b.d, REGLA)
    expect(b.partes().carpetas.aplica.map((f) => f.rel)).toEqual(['Bajadas/02 - Tema 2.mp3', 'Bajadas/03 - Tema 3.mp3'])
  }, 60_000)
  it('un tema sin título de ese disco también lo frena; «dejarlo así» lo suelta', async () => {
    const b = await armar([...disco('Rock/Salón', 3), ['Rock/Salón/pista.mp3', { album: 'Salón' }]])
    elegirCarpetas(b.d, REGLA)
    expect(b.partes().carpetas.aplica).toEqual([])
    const c = cartas(b).find((x) => x.tipo === 'quien')!
    decidir(b.d, c.clave, 'dejar')
    expect(b.partes().carpetas.aplica).toHaveLength(3)
  }, 60_000)
  it('solo cambiar el nombre adentro de su carpeta no es mudarse: no espera', async () => {
    const b = await armar([...disco('Biblioteca/Soda/Salón', 3), ['Celular/x.mp3', { artist: 'Soda', title: 'Tema 2', album: 'Salón' }]])
    elegirCarpetas(b.d, REGLA)
    expect(b.partes().carpetas.aplica.map((f) => f.despues)).toEqual(['Biblioteca/Soda/Salón/Tema 1.mp3', 'Biblioteca/Soda/Salón/Tema 3.mp3'])
  }, 60_000)
})
