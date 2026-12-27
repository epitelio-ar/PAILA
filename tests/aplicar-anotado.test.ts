// La ventana de Aplicar dice lo que quedó ANOTADO en la base, no lo que se propuso hacer (ronda 2 de E208: C2, C3 y C8 de la revisión).
// Con archivos de verdad: si PAILA se corta en pleno Aplicar, lo que ya se hizo sale de la lista en el momento en que se anota; si se
// cancela, para entre un archivo y el siguiente también en la papelera, en lo de Espacio y en los comprimidos; y al deshacer, el
// número es el mismo que decía el botón. En cada caso se compara con el disco.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { deshacerVarias } from '../apps/paila/ui/src/historialCadena'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import type { Avance } from '@paila/core/aplicar-avance'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { proponerComprimido, proponerLimpieza } from '@paila/core/propuestas-rutas'
import { armar, foto, type Bib } from './deshacer-borrado-base'

const RAR = path.join(__dirname, 'fixtures', 'comprimidos')
let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

const sueltos: [string, string][] = ['a', 'b', 'c', 'd'].map((n) => [`Otros/${n}.txt`, n])
const copias: [string, string][] = [1, 2, 3, 4].map((k) => ['Descargas/uno.mp3', `Descargas/uno (${k}).mp3`])
async function escena() {
  const x = await armar({ copias, sueltos }); b = x
  const db = x.lib.db, uno = x.id('Descargas/uno.mp3')
  const papelera = (ks: number[], motivo = 'Duplicados') => proponerPapelera(db, ks.map((k) => ({ id: x.id(`uno (${k}).mp3`), kept: uno })), motivo) // idioma-ok: el motivo de la tanda
  const limpieza = () => proponerLimpieza(db, sueltos.map(([rel]) => ({ rootId: x.rootId, rel })), x.rootPath, (it) => x.space.controlar(it))
  const enLista = (campo: string) => paraAplicar(db, x.changes).filter((p) => p.field === campo).map((p) => p.rel).sort()
  return { x, db, papelera, limpieza, enLista }
}
/** El programa se corta apenas empieza el archivo número `k` de ese tipo: nada de lo que viene después llega a correr. */
const corteEn = (tipo: string, k: number) => (p: Avance) => { const t = p.tipos!.find((y) => y.tipo === tipo); if (t && t.hechos === k) throw new Error('corte de luz') }
/** Cancela cuando ya van `k` hechos de ese tipo, justo al empezar el siguiente: ese termina (nada queda a medias) y no sigue. */
function cancelarEn(tipo: string, k: number) {
  let si = false
  return { onProgress: (p: Avance) => { if ((p.tipos!.find((y) => y.tipo === tipo)?.hechos ?? 0) >= k) si = true }, isCancelled: () => si }
}

describe('se cortó en pleno Aplicar: la lista ya no tiene lo que se hizo', () => {
  it('moviendo: el que llegó a su lugar salió de la lista, y al seguir no aparece como «ya estaba»', async () => {
    const { x, papelera, enLista } = await escena()
    papelera([1, 2, 3, 4]); x.mover()
    const antes = foto(x.M()), iban = enLista('mover')
    expect(iban.length).toBe(3)
    await expect(aplicarTodo(x.deps, { onProgress: corteEn('mover', 1) })).rejects.toThrow('corte')
    // en el disco, uno ya está en Biblioteca; en la lista quedan los otros dos, y son los que siguen donde estaban
    const movidos = Object.keys(foto(x.M()).archivos).filter((r) => r.startsWith('Biblioteca/'))
    expect(movidos.length).toBe(1)
    expect(enLista('mover').length).toBe(2)
    for (const rel of enLista('mover')) expect(fs.existsSync(x.M(rel)), rel).toBe(true)
    const r = await aplicarTodo(x.deps)
    expect(r.recibo).toMatchObject({ pedidos: 2, aplicados: 2 })
    expect(Object.keys(foto(x.M()).archivos).length).toBe(Object.keys(antes.archivos).length - 4)
  }, 120_000)

  it('lo de Espacio: el que llegó a la papelera salió de la lista', async () => {
    const { x, limpieza, enLista } = await escena()
    limpieza()
    await expect(aplicarTodo(x.deps, { onProgress: corteEn('papelera', 2) })).rejects.toThrow('corte')
    expect(enLista('limpieza')).toEqual(sueltos.map(([r]) => r).filter((r) => fs.existsSync(x.M(r))))
    expect(enLista('limpieza').length).toBe(2)
  }, 120_000)
})

describe('Cancelar corta también la papelera', () => {
  it('los temas: para entre uno y otro; lo que dice el comprobante es lo que está en la papelera, y lo demás sigue en la lista', async () => {
    const { x, papelera, enLista } = await escena()
    papelera([1, 2]); papelera([3, 4], 'Otro motivo') // dos tandas de papelera: no sigue con la segunda
    const r = await aplicarTodo(x.deps, cancelarEn('papelera', 1))
    expect(x.enPapelera()).toBe(2)
    expect(r.recibo).toMatchObject({ pedidos: 4, aplicados: 2, cancelado: true })
    expect(r.partes.papelera).toBe(2)
    expect(r.failed).toEqual([])
    expect(enLista('papelera').length).toBe(2)
    for (const rel of enLista('papelera')) expect(fs.existsSync(x.M(rel)), rel).toBe(true)
  }, 120_000)

  it('con «Borrar para siempre» tildado, no se borra ninguno', async () => {
    const { x, papelera } = await escena()
    papelera([1, 2, 3, 4])
    const r = await aplicarYBorrar(x.deps, x.roots, { borrar: true, ...cancelarEn('papelera', 2) })
    expect(r.recibo).toMatchObject({ aplicados: 3, cancelado: true, sinBorrar: 3 })
    expect(r.borrado).toBeUndefined()
    expect(x.enPapelera()).toBe(3)
  }, 120_000)

  it('lo de Espacio: igual', async () => {
    const { x, limpieza, enLista } = await escena()
    limpieza()
    const r = await aplicarTodo(x.deps, cancelarEn('papelera', 1))
    expect(x.enPapelera()).toBe(2)
    expect(r.recibo).toMatchObject({ pedidos: 4, aplicados: 2, cancelado: true })
    expect(r.failed).toEqual([])
    expect(enLista('limpieza').length).toBe(2)
  }, 120_000)

  it('un comprimido en partes va entero o no va: si se cancela a mitad, las partes que ya se fueron vuelven', async () => {
    const partes = ['partes.part1.rar', 'partes.part2.rar', 'partes.part3.rar']
    const x = await armar({ copias: [], antes: (dir) => { fs.mkdirSync(path.join(dir, 'M', 'Discos'), { recursive: true }); for (const n of partes) fs.copyFileSync(path.join(RAR, n), path.join(dir, 'M', 'Discos', n)) } }); b = x
    const f = (n: string) => { const s = fs.statSync(x.M(`Discos/${n}`)); return { rel: `Discos/${n}`, size: s.size, mtime: Math.round(s.mtimeMs) } }
    const archiveId = x.archives.list().find((a) => a.name === partes[0])!.id
    const plan = { archiveId, archiveRel: 'Discos/partes.part1.rar', rootId: x.rootId, files: partes.map(f), bytes: 1, audio: 2, outside: 2 }
    x.archiveTrash.vigente = (p) => p; x.archives.faltaAfuera = () => null // que ya esté todo afuera lo cuidan tests/comprimidos-papelera.test.ts y tests/la-que-queda.test.ts
    proponerComprimido(x.lib.db, plan)
    let si = false
    const r = await aplicarTodo({ ...x.deps, archiveTrash: x.archiveTrash }, { onProgress: (p) => { if (p.current.endsWith('part2.rar')) si = true }, isCancelled: () => si })
    expect(partes.filter((n) => fs.existsSync(x.M(`Discos/${n}`)))).toEqual(partes)
    expect(x.enPapelera()).toBe(0)
    expect(r.recibo).toMatchObject({ pedidos: 1, aplicados: 0, cancelado: true })
    expect(r.failed).toEqual([])
    expect(paraAplicar(x.lib.db, x.changes).filter((p) => p.field === 'comprimido').length).toBe(1)
    // sin cancelar, va entero y sale de la lista
    expect((await aplicarTodo({ ...x.deps, archiveTrash: x.archiveTrash })).recibo).toMatchObject({ pedidos: 1, aplicados: 1 })
    expect(x.enPapelera()).toBe(3)
    expect(paraAplicar(x.lib.db, x.changes)).toEqual([])
  }, 120_000)
})

describe('Deshacer dice el mismo número que el botón', () => {
  it('varios cambios en un mismo tema, papelera, mover, y una tapa que viaja con el disco: cuenta los cambios, no los temas ni los archivos', async () => {
    const { x, papelera, limpieza } = await escena()
    fs.writeFileSync(x.M('Descargas/cover.jpg'), 'tapa')
    const antes = foto(x.M())
    papelera([1, 2, 3, 4]); limpieza(); x.mover()
    const dos = x.id('Descargas/dos.mp3')
    x.changes.stage([dos], 'genre', 'Folklore'); x.changes.stage([dos], 'comment', 'hola')
    const r = await aplicarTodo(x.deps)
    expect(r.failed).toEqual([])
    expect(r.recibo!.aplicados).toBe(4 + 4 + 3 + 2)
    const u = await x.hist.undo('aplicar', r.tanda!)
    expect(u.failed).toEqual([])
    expect(u.cambios).toBe(r.recibo!.aplicados)
    expect(foto(x.M()).archivos).toEqual(antes.archivos)
  }, 120_000)

  it('si algo se borró para siempre, cuenta lo que volvió', async () => {
    const { x, papelera } = await escena()
    papelera([1, 2, 3, 4]); x.mover()
    const r = await aplicarYBorrar(x.deps, x.roots, { borrar: true })
    expect(r.recibo!.aplicados).toBe(7)
    const u = await x.hist.undo('aplicar', r.tanda!)
    expect(u).toMatchObject({ cambios: 3, borrados: 4 })
  }, 120_000)

  it('varias tandas elegidas en el Historial: se suman cambios, que no se repiten; los temas sí', async () => {
    const { x } = await escena()
    const antes = foto(x.M()), dos = x.id('Descargas/dos.mp3')
    x.changes.stage([dos], 'genre', 'Folklore'); x.changes.stage([dos], 'comment', 'hola')
    const uno = (await aplicarTodo(x.deps)).recibo!.aplicados
    x.mover()
    const otro = (await aplicarTodo(x.deps)).recibo!.aplicados
    // como quedan tras un corte: cada parte en su renglón, sin el «Aplicaste…» que las junta
    x.lib.db.exec('DELETE FROM tandas')
    const elegidas = x.hist.list().filter((e) => e.canUndo && !e.undone && ['tags', 'organizar'].includes(e.kind))
    expect(elegidas.length).toBe(2)
    // la misma cuenta que hace el Historial (historialCadena.tsx), con el motor de verdad
    const { hechos, fallados } = await deshacerVarias(elegidas, async (e) => { const u = await x.hist.undo(e.kind, e.id, { cadena: true }); expect(u.cambios).toBeUndefined(); return u })
    expect([hechos, fallados]).toEqual([uno + otro, []])
    expect(foto(x.M()).archivos).toEqual(antes.archivos)
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/History.tsx'), 'utf8')).toMatch(/\{ hechos, fallados[^}]*\} = await deshacerVarias\(aDeshacer[\s\S]{0,200}T\.seDeshicieron\(hechos\)/)
  }, 120_000)
})
