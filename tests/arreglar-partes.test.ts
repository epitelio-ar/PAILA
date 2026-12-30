// Las partes de Arreglar (shared/arreglar-partes.ts): cada renglón de la revisión y cada pregunta está en una sola parte y ninguno
// queda afuera; el número de la parte es lo que aplica su botón, lo que espera a otra parte y lo que hay que contestar.
import { describe, expect, it } from 'vitest'
import { parteDe, repartir, soloLetras } from '@paila/shared/arreglar-partes'
import type { CartaRevision, FilaRevision, RevisionOrdenar } from '@paila/shared/types'

let id = 0
const fila = (campo: string, rel: string, x: Partial<FilaRevision> = {}): FilaRevision => { id++; return { clave: `k${id}`, fileId: id, id: campo === 'mover' ? -id : id, rel, campo, antes: null, despues: 'x', on: true, huella: `h${id}`, ...x } }
const revision = (g: Partial<RevisionOrdenar['grupos']>, decidir: CartaRevision[] = [], decidirN?: RevisionOrdenar['decidirN']) => ({ grupos: { rep: [], nom: [], net: [], tap: [], mov: [], ...g }, decidir, decidirN })
const hoyDe = (...fs: FilaRevision[]) => fs.map((f) => ({ fileId: f.fileId, despues: f.despues!, huella: `hoy${f.fileId}` }))

describe('solo mayúsculas, acentos o signos', () => {
  it.each([
    ['A/1 - cancion.mp3', 'A/1 - Canción.mp3', true], ['A/Que pasa_.mp3', 'A/¿Qué pasa.mp3', true],
    ['A/01 - Uno.mp3', 'A/Uno.mp3', false], ['a/Uno.mp3', 'A/Uno.mp3', false], ['A/Uno.mp3', 'B/Uno.mp3', false], ['A/Uno.mp3', 'A/Uno.mp3', false], ['A/Uno.mp3', 'A/Uno (2).mp3', false],
  ])('%s → %s: %s', (de, a, si) => expect(soloLetras(de, a)).toBe(si))
})

describe('repartir', () => {
  const rep = fila('papelera', 'Recibidos/copia.mp3', { despues: null })
  const nom = fila('title', 'Recibidos/a.mp3'), sinTildar = fila('year', 'B/b.mp3', { on: false }), tapa = fila('cover', 'B/c.mp3'), rota = fila('genre', 'B/d.mp3', { error: 'no se pudo' })
  const llego = fila('mover', 'Recibidos/a.mp3', { despues: 'Biblioteca/A/a nuevo.mp3' })
  const otra = fila('mover', 'B/b.mp3', { despues: 'Biblioteca/B/b.mp3' }), espera = fila('mover', 'B/sin.mp3', { despues: 'Biblioteca/B/con.mp3' })
  const letra = fila('mover', 'B/uno.mp3', { despues: 'B/Uno.mp3', on: false })
  const cartas: CartaRevision[] = [
    { tipo: 'par', clave: 'par|1,2', items: [], keep: null, porQue: '' }, { tipo: 'quien', clave: 'quien|3', fileId: 3, rel: 'Recibidos/x.mp3', sugerido: null },
    { tipo: 'choque', clave: 'choque|4', fileId: 4, rel: 'Recibidos/y.mp3', conId: null, con: '', destino: '' }, { tipo: 'choque', clave: 'choque|5', fileId: 5, rel: 'B/z.mp3', conId: null, con: '', destino: '' },
  ]
  const r = revision({ rep: [rep], nom: [nom, sinTildar], net: [rota], tap: [tapa], mov: [llego, otra, espera, letra] }, cartas, { par: 22, quien: 1, choque: 2 })
  const p = repartir(r, [{ fileId: llego.fileId, despues: 'Biblioteca/A/a.mp3', huella: 'hoy' }, ...hoyDe(otra, letra)])

  it('cada renglón y cada pregunta, en una sola parte; ninguno afuera', () => {
    const claves = Object.values(p).flatMap((x) => [...x.filas, ...x.letras].map((f) => f.clave))
    expect([...claves].sort()).toEqual(Object.values(r.grupos).flat().map((f) => f.clave).sort())
    expect(Object.values(p).flatMap((x) => x.cartas.map((c) => c.clave)).sort()).toEqual(cartas.map((c) => c.clave).sort())
    expect(parteDe(rep)).toBe('repetidos') // un repetido que está en Recibidos es un repetido
    expect(p.carpetas.letras.map((f) => f.clave)).toEqual([letra.clave])
  })
  it('el número: lo que aplica, lo que espera y lo que hay que contestar; lo sin tildar y lo que falló no cuentan', () => {
    expect([p.llego.aplica.length, p.llego.decidir, p.llego.n]).toEqual([1, 1, 2])
    expect([p.repetidos.aplica.length, p.repetidos.decidir, p.repetidos.n]).toEqual([1, 22, 23]) // llegan las primeras; cuentan todas
    expect([p.nombres.aplica.map((f) => f.campo), p.nombres.n]).toEqual([['title', 'cover'], 3])
    expect([p.carpetas.aplica.length, p.carpetas.esperan, p.carpetas.decidir, p.carpetas.n]).toEqual([1, 1, 1, 3])
  })
  it('lo que se mueve va con el lugar de hoy y su huella, no con el que cuenta los nombres de otra parte', () => {
    expect(p.llego.aplica[0]).toMatchObject({ clave: llego.clave, id: llego.id, despues: 'Biblioteca/A/a.mp3', huella: 'hoy' })
    expect(p.carpetas.filas.find((f) => f.clave === espera.clave)?.espera).toBe(true)
  })
  it('con cualquier mezcla: ninguno se pierde ni se repite, y lo que aplica está tildado, sin falla y con lugar', () => {
    let x = 7; const azar = (k: number) => (x = (x * 48271) % 2147483647) % k
    const rutas = ['Recibidos/a.mp3', 'recibidos/B.mp3', 'Biblioteca/X/uno.mp3', 'suelto.mp3', 'Recibidos.mp3'], van = ['Biblioteca/X/Uno.mp3', 'Biblioteca/Y/Uno.mp3', 'Recibidos/A.mp3', 'Suelto.mp3', null]
    for (let vuelta = 0; vuelta < 200; vuelta++) {
      const fs = Array.from({ length: 12 }, () => fila(['papelera', 'mover', 'mover', 'title', 'cover', 'bpm'][azar(6)], rutas[azar(5)], { despues: van[azar(5)], on: azar(3) > 0, ...(azar(5) ? {} : { error: 'x' }) }))
      const hoy = fs.filter((f) => f.campo === 'mover' && azar(4)).map((f) => ({ fileId: f.fileId, despues: van[azar(4)]!, huella: 'hoy' }))
      const ps = Object.values(repartir(revision({ rep: fs.filter((f) => f.campo === 'papelera'), mov: fs.filter((f) => f.campo === 'mover'), nom: fs.filter((f) => !['papelera', 'mover'].includes(f.campo)) }), hoy))
      expect(ps.flatMap((q) => [...q.filas, ...q.letras].map((f) => f.clave)).sort()).toEqual(fs.map((f) => f.clave).sort())
      expect(ps.reduce((n, q) => n + q.aplica.length + q.esperan, 0)).toBe(fs.filter((f) => f.on && !f.error).length)
      for (const f of ps.flatMap((q) => q.aplica)) expect([f.on, !!f.error, !!f.espera, f.campo !== 'mover' || f.huella === 'hoy']).toEqual([true, false, false, true])
    }
  })
  it('sin nada, todo en 0', () => { for (const x of Object.values(repartir(revision({}), []))) expect(x.n).toBe(0) })
})
