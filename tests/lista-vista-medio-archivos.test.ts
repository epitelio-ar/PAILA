// La lista cambia por atrás MIENTRAS corre el Aplicar, con archivos de verdad (core/aplicar.ts; revisión de los arreglos de la junta,
// N1). Se vio género «Cumbia»; justo cuando termina el paso de la papelera, lo que haría Ordenar por atrás lo pasa a «Latin». Antes el
// archivo quedaba con «Latin», que nadie vio, y sin aviso. Sin audio y con los demás casos: tests/lista-vista-medio.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar, type AplicarDeps } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { T } from '@paila/core/lista-vista'
import { proponerPapelera } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { readTags } from '@paila/core/tagio'
import { armar, foto, TEMAS, type Bib } from './deshacer-borrado-base'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

describe('la lista cambia mientras corre el Aplicar, con archivos', () => {
  it('el archivo no queda ni con «Cumbia» ni con «Latin»: no se toca y se avisa; lo que no cambió (papelera y otro género) se hace', async () => {
    const x = await armar({ temas: TEMAS }); b = x // con la copia «uno (1).mp3»
    const db = x.lib.db
    proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados')
    sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
    x.changes.stage([x.id('tres.mp3')], 'genre', 'Cumbia'); sumadoAMano(db, { cambios: x.changes.armados })
    x.changes.stage([x.id('dos.mp3')], 'genre', 'Tango'); sumadoAMano(db, { cambios: x.changes.armados })
    x.changes.stage([x.id('uno (1).mp3')], 'genre', 'Salsa') // también lo tenía el repetido: se va con él, y eso no es «cambió»
    const lista = paraAplicar(db, x.changes)
    const antes = foto(x.M()).archivos['Otros/tres.mp3']
    // la papelera de verdad y, apenas termina, lo que haría Ordenar por atrás
    const trash = { trash: async (...a: Parameters<typeof x.deps.trash.trash>) => { const r = await x.deps.trash.trash(...a); x.changes.stageMany([{ id: x.id('tres.mp3'), field: 'genre', value: 'Latin' }]); return r } }
    const r = await aplicarYBorrar({ ...x.deps, trash } as unknown as AplicarDeps, x.roots, { vistos: vistosDe(lista) })
    expect(r.failed).toEqual([{ fileId: x.id('tres.mp3'), rel: 'Otros/tres.mp3', error: T.cambio }])
    expect(r.cambiaron).toBe(1)
    expect(r.partes).toMatchObject({ papelera: 1, tags: 1 })
    expect(foto(x.M()).archivos['Otros/tres.mp3']).toBe(antes) // byte a byte como estaba
    expect(x.dato(x.id('tres.mp3'), 'genre')).toBe('Rock')
    expect(readTags(x.M('Descargas/dos.mp3')).genre).toBe('Tango')
    expect(paraAplicar(db, x.changes).map((p) => [p.rel, p.after, p.error ?? null])).toEqual([['Otros/tres.mp3', 'Latin', null]]) // lo nuevo queda para mirarlo
  }, 90_000)
})
