// Elegir repetidos, mandarlos a la papelera y arrepentirse: al deshacer desde el Historial tienen que volver a aparecer, para poder elegir
// distinto (prueba con personas, 29/12: «No encontré ninguno», ni con «Buscar de nuevo»). Devolver UNO a mano sigue siendo «este lo quiero».
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dejadosRepetidos } from '@paila/core/identidad/base'
import { guardarRepetidos, repetidosAlDia, sumarRepetidos } from '@paila/core/repetidos-guardados'
import { decir } from '@paila/core/repetidos-dicho'
import { cartasDe, grupoDe } from './repetidos-base'
import { armar, foto, type Bib, type Foto, type Tema } from './deshacer-borrado-base'

const N = [1, 2, 3]
const TEMAS: Tema[] = N.flatMap((n): Tema[] => [
  [`Salón/0${n} - Tema ${n}.mp3`, { artist: 'Soda', title: `Tema ${n}`, album: 'Salón', track: `${n}` }, 300 + n * 50],
  [`Sueltos/Tema ${n}.flac`, { artist: 'Soda', title: `Tema ${n}` }, 300 + n * 50]])
let b: Bib, original: Foto, tanda = 0
const mp3 = (n: number) => b.id(`0${n} - Tema ${n}.mp3`), flac = (n: number) => b.id(`Sueltos/Tema ${n}.flac`)
/** Se queda con cada FLAC y manda los MP3. */
const mandar = async () => {
  for (const n of N) { decir(b.lib.db, [[flac(n), 'queda'], [mp3(n), 'va']]); sumarRepetidos(b.lib.db, [[mp3(n), flac(n)]], [mp3(n), flac(n)]) }
  tanda = (await b.aplicar()).tanda
}
beforeEach(async () => {
  b = await armar({ temas: TEMAS, copias: [] }); original = foto(b.M())
  guardarRepetidos(b.lib.db, N.map((n) => grupoDe(b.lib.db, [mp3(n), flac(n)])))
  await mandar()
})
afterEach(() => b.cerrar())
const esperan = () => cartasDe(repetidosAlDia(b.lib.db))

describe('deshacer lo mandado a la papelera', () => {
  it('la tanda entera, desde el Historial: vuelven a preguntarse los tres y se puede elegir distinto', async () => {
    expect(esperan()).toBe(0)
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    expect(foto(b.M())).toEqual(original)
    expect([dejadosRepetidos(b.lib.db).size, esperan()]).toEqual([0, 3])
    decir(b.lib.db, [[mp3(1), 'queda'], [flac(1), 'va']]); sumarRepetidos(b.lib.db, [[flac(1), mp3(1)]], [mp3(1), flac(1)])
    await b.aplicar()
    expect(Object.keys(foto(b.M()).archivos).filter((f) => f.includes('Tema 1'))).toEqual(['Salón/01 - Tema 1.mp3'])
  }, 60_000)
  it('solo la parte de la papelera: igual', async () => {
    const p = { tanda: { kind: 'aplicar' as const, id: tanda }, tipo: 'papelera' as const }
    await b.hist.partes.deshacer(p, b.hist.partes.plan(p).firma)
    expect([dejadosRepetidos(b.lib.db).size, esperan()]).toEqual([0, 3])
  }, 60_000)
  it('uno solo, elegido por su renglón: ese y el que había quedado son «los dos se quedan»; lo que falta, deshecho después, se vuelve a preguntar', async () => {
    const clave = b.hist.detail('aplicar', tanda).rows.find((r) => JSON.stringify(r).includes('02 - Tema 2'))!.clave!
    const p = { tanda: { kind: 'aplicar' as const, id: tanda }, cosas: [clave] }
    await b.hist.partes.deshacer(p, b.hist.partes.plan(p).firma)
    expect([...dejadosRepetidos(b.lib.db)].sort()).toEqual([mp3(2), flac(2)].sort())
    await b.hist.undo('aplicar', tanda)
    expect([dejadosRepetidos(b.lib.db).size, esperan()]).toEqual([2, 2])
  }, 60_000)
  it('la tanda entera con uno que ya se borró para siempre: los otros se vuelven a preguntar', async () => {
    b.lib.db.prepare("UPDATE trash_log SET purged_at = '2026-12-29' WHERE file_id = (SELECT id FROM files WHERE rel_path LIKE '%03 - Tema 3.mp3')").run()
    await b.hist.undo('aplicar', tanda)
    expect([dejadosRepetidos(b.lib.db).size, esperan()]).toEqual([0, 2])
  }, 60_000)
})
