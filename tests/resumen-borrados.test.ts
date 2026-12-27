// El resumen de un Aplicar no miente sobre lo que se borró para siempre (revisión de E192; core/history-cadena.ts, `agrupar`). Con
// «Borrar definitivo» seguía diciendo «2 a la papelera» de dos archivos que ya no existían: en la barra de arriba («Lo último:
// Aplicaste 5 cambios: 2 a la papelera y 3 de nombres y tags») y en el renglón del Historial. Ahora lo borrado se resta de su parte y
// se dice «N borrados para siempre», en castellano y en inglés; también si la papelera se vació después. Con archivos de verdad.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import { paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { proponerComprimido, proponerLimpieza } from '@paila/core/propuestas-rutas'
import { makeZip } from '@paila/core/zip'
import { loUltimoDe } from '../apps/paila/ui/src/loUltimo'
import { TEMAS, armar, tono, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => {
  ponerIdioma('es')
  b?.cerrar()
  b = null
})

const COPIAS: [string, string][] = [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']]
const repetido = (x: Bib, cual: string) => proponerPapelera(x.lib.db, [{ id: x.id(`${cual} (1).mp3`), kept: x.id(`Descargas/${cual}.mp3`) }], 'Duplicados') // idioma-ok: el motivo de la tanda
const generos = (x: Bib) => x.changes.stage(['Descargas/uno.mp3', 'Descargas/dos.mp3', 'tres.mp3'].map((n) => x.id(n)), 'genre', 'Cumbia')
const resumen = (x: Bib, tanda: number) => x.entrada(tanda).summary

describe('el resumen de un Aplicar que borró algo para siempre', () => {
  for (const [idioma, dice] of [['es', 'Aplicaste 5 cambios: 2 borrados para siempre y 3 de nombres y tags'], ['en', 'Applied 5 changes: 2 deleted for good and 3 names and tags']] as const) {
    it(`con «Borrar definitivo»: «2 borrados para siempre», no «2 a la papelera»; en la barra de arriba y en el Historial (${idioma})`, async () => {
      const x = b = await armar({ temas: TEMAS, copias: COPIAS })
      ponerIdioma(idioma)
      repetido(x, 'uno'); repetido(x, 'dos'); generos(x)
      const r = await x.aplicar(true)
      expect(r.borrado).toMatchObject({ deleted: 2 })
      expect(resumen(x, r.tanda)).toBe(dice)
      // «Lo último», lo que muestra la barra de arriba después de ese Aplicar (apps/paila/ui/src/loUltimo.ts)
      expect(loUltimoDe(x.hist.list(), r.tanda)?.summary).toBe(dice)
    }, 120_000)
  }

  it('sin la casilla dice «a la papelera», que es donde están; si después se vacía la papelera, pasa a «borrado para siempre»', async () => {
    const x = b = await armar({ temas: TEMAS })
    repetido(x, 'uno'); generos(x)
    const r = await x.aplicar()
    expect(resumen(x, r.tanda)).toBe('Aplicaste 4 cambios: 1 a la papelera y 3 de nombres y tags')
    ponerIdioma('en') // (la lista del Historial se rearma cuando cambia algo: el vaciado de abajo)
    expect(x.vaciar().failed).toEqual([])
    expect(resumen(x, r.tanda)).toBe('Applied 4 changes: 1 deleted for good and 3 names and tags')
  }, 120_000)

  it('si se cancela con la casilla tildada no se borró nada, y el resumen dice «a la papelera»', async () => {
    const x = b = await armar({ temas: TEMAS })
    repetido(x, 'uno'); generos(x)
    // se cancela cuando la papelera ya se hizo (mirado en la base: cancelar antes también frena la papelera)
    const r = await aplicarYBorrar(x.deps, x.roots, { borrar: true, isCancelled: () => x.enPapelera() > 0 })
    expect(r.sinBorrar).toBe(1)
    expect(resumen(x, r.tanda!)).toBe('Aplicaste 1 cambio: 1 a la papelera')
  }, 120_000)

  it('si se cancela antes de empezar, con la casilla tildada: ni se borra ni va a la papelera, y todo sigue en la lista', async () => {
    const x = b = await armar({ temas: TEMAS })
    repetido(x, 'uno'); generos(x)
    const antes = paraAplicar(x.lib.db, x.changes).length
    const r = await aplicarYBorrar(x.deps, x.roots, { borrar: true, isCancelled: () => true })
    expect(r.borrado).toBeUndefined(); expect(r.sinBorrar).toBeUndefined()
    expect(x.enPapelera()).toBe(0); expect(fs.existsSync(x.M('Descargas/uno (1).mp3'))).toBe(true)
    expect(paraAplicar(x.lib.db, x.changes).length).toBe(antes)
  }, 120_000)

  it('una parte restaurada y otra borrada: cada una con su cuenta, y la suma sigue dando el total', async () => {
    const x = b = await armar({ temas: TEMAS, copias: COPIAS })
    repetido(x, 'uno'); repetido(x, 'dos')
    const r = await x.aplicar()
    // se restaura uno desde la Papelera y después se vacía: de los 2, uno volvió y el otro se borró para siempre
    const fila = x.lib.db.prepare("SELECT batch_id AS tanda, file_id AS tema FROM trash_log WHERE orig_rel LIKE '%uno (1).mp3'").get() as { tanda: number; tema: number }
    expect((await x.trash.restore(fila.tanda, [fila.tema])).failed).toEqual([])
    expect(x.vaciar().failed).toEqual([])
    expect(resumen(x, r.tanda)).toBe('Aplicaste 2 cambios: 1 a la papelera y 1 borrado para siempre')
  }, 120_000)

  it('lo que no es música (Espacio) y un comprimido ya abierto (ZIP) también: se suman a lo borrado, cada uno contado como en su parte', async () => {
    const x = b = await armar({ temas: TEMAS, sueltos: [['Restos/basura.tmp', 'temporal']], antes: (dir) => {
      const D = path.join(dir, 'M', 'Discos')
      tono(path.join(D, 'afuera', 'EnM.mp3'), { title: 'EnM' }, 1700)
      fs.writeFileSync(path.join(D, 'EnM.zip'), makeZip([{ name: 'EnM.mp3', data: fs.readFileSync(path.join(D, 'afuera', 'EnM.mp3')) }]))
    } })
    const con = { ...x.deps, archiveTrash: x.archiveTrash }
    const proponer = () => {
      proponerLimpieza(x.lib.db, [{ rootId: x.rootId, rel: 'Restos/basura.tmp' }], x.rootPath, (it) => x.space.controlar(it))
      proponerComprimido(x.lib.db, x.archiveTrash.plan(x.archives.list().find((a) => a.name === 'EnM.zip')!.id))
    }
    repetido(x, 'uno'); proponer(); x.changes.stage([x.id('tres.mp3')], 'genre', 'Cumbia')
    const sin = await aplicarYBorrar(con, x.roots, {})
    expect(sin.failed).toEqual([])
    expect(resumen(x, sin.tanda!)).toBe('Aplicaste 4 cambios: 1 a la papelera, 1 archivo que no es música a la papelera, 1 comprimido ya abierto a la papelera, 1 de nombres y tags y 1 carpeta vacía sacada')
    expect(x.vaciar().failed).toEqual([])
    expect(resumen(x, sin.tanda!)).toBe('Aplicaste 4 cambios: 3 borrados para siempre, 1 de nombres y tags y 1 carpeta vacía sacada')
  }, 120_000)

  it('si se cancela con la casilla tildada, «no se borró» cuenta TODO lo que fue a la papelera: el tema, lo que no es música y el comprimido', async () => {
    const x = b = await armar({ temas: TEMAS, sueltos: [['Restos/basura.tmp', 'temporal']], antes: (dir) => {
      const D = path.join(dir, 'M', 'Discos')
      tono(path.join(D, 'afuera', 'EnM.mp3'), { title: 'EnM' }, 1700)
      fs.writeFileSync(path.join(D, 'EnM.zip'), makeZip([{ name: 'EnM.mp3', data: fs.readFileSync(path.join(D, 'afuera', 'EnM.mp3')) }]))
    } })
    repetido(x, 'uno')
    proponerLimpieza(x.lib.db, [{ rootId: x.rootId, rel: 'Restos/basura.tmp' }], x.rootPath, (it) => x.space.controlar(it))
    proponerComprimido(x.lib.db, x.archiveTrash.plan(x.archives.list().find((a) => a.name === 'EnM.zip')!.id))
    // se cancela recién cuando los tres ya salieron de su lugar
    const enSuLugar = () => ['Descargas/uno (1).mp3', 'Restos/basura.tmp', 'Discos/EnM.zip'].filter((f) => fs.existsSync(x.M(f)))
    const r = await aplicarYBorrar({ ...x.deps, archiveTrash: x.archiveTrash }, x.roots, { borrar: true, isCancelled: () => enSuLugar().length === 0 })
    expect(enSuLugar()).toEqual([])
    expect(r.partes).toMatchObject({ papelera: 1, limpieza: 1, comprimidos: 1 })
    expect(r.sinBorrar).toBe(3)
    expect(r.borrado).toBeUndefined()
    expect(x.enPapelera()).toBeGreaterThanOrEqual(3) // siguen en la papelera: no se borró nada
  }, 120_000)
})
