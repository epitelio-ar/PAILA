// Se aplica LO QUE SE VIO, o nada de ese renglón (core/lista-vista.ts; revisión de la junta, N1). La barra de arriba guarda la lista
// como estaba y manda cada renglón con su huella; si por atrás la lista cambió (Ordenar la rearma, los números se reusan), el renglón
// que ya no es el que se mostró no se aplica, no se descarta ni se borra, y se dice. Con archivos de verdad y la barra apretada, igual
// que la app (ipc/aplicar.ts). Antes: la barra decía «uno (1).mp3» y se borraba para siempre «dos (1).mp3», que nadie eligió.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { descartarVistos, paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera, sacarPropuestas } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { T } from '@paila/core/lista-vista'
import { montar } from './barra-apretar'
import { armar, foto, TEMAS, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
const DOS_COPIAS: [string, string][] = [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']]
/** La barra en una pantalla sin «Ordenar propone…», contestada por el Aplicar de verdad con lo que la barra manda. */
const barraDe = (x: Bib, lista = paraAplicar(x.lib.db, x.changes)) => ({ lista, barra: montar({ pending: lista, sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) }) })

describe('la lista cambió por atrás entre que la barra la mostró y el Aplicar', () => {
  it('un número reusado: la barra decía «uno (1)» y ese número ya es «dos (1)»: no se manda a la papelera ni se borra NADA, y se dice', async () => {
    const x = await armar({ temas: TEMAS, copias: DOS_COPIAS }); b = x
    const db = x.lib.db
    // la persona eligió en Duplicados mandar «uno (1)» a la papelera
    proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados')
    sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
    const { lista, barra } = barraDe(x) // lo que la barra tiene dibujado
    expect(barra.dice()).toContain('Para aplicar: 1 en 1 tema')
    // por atrás, sin que la barra relea: esa propuesta sale y entra otra, de PAILA sola, que toma EL MISMO número
    sacarPropuestas(db, { fileIds: [x.id('uno (1).mp3')] })
    proponerPapelera(db, [{ id: x.id('dos (1).mp3'), kept: x.id('Descargas/dos.mp3') }], 'Duplicados')
    const hoy = paraAplicar(db, x.changes)
    expect(hoy.map((p) => [p.id, p.rel, !!p.sola])).toEqual([[lista[0].id, 'Descargas/dos (1).mp3', true]])
    expect(hoy[0].huella).not.toBe(lista[0].huella) // el mismo número, otra cosa: la huella lo delata
    const original = foto(x.M())
    expect(barra.tildarBorrar()).toBe(true)
    await barra.apretar(/^Aplicar$/)
    // no se tocó ningún archivo: ni el que la barra mostraba (ya no está en la lista) ni el que nadie eligió
    expect(foto(x.M())).toEqual(original)
    expect(fs.existsSync(x.M('Descargas/dos (1).mp3'))).toBe(true)
    expect(x.enPapelera()).toBe(0)
    expect(barra.toasts().join(' ')).not.toMatch(/Se borró|Se borraron/)
    // y lo dice: con el nombre que la persona vio, no el de lo que hoy tiene ese número
    const r = barra.resultado() as { hechos: string; fallados: { rel: string; error: string }[] }
    expect(r.fallados).toEqual([{ fileId: x.id('uno (1).mp3'), rel: 'Descargas/uno (1).mp3', error: T.cambio }])
    expect(r.hechos).toBe('1 cambio no se aplicó porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.')
    // lo que Ordenar propuso sola sigue en su lista, sin marca de falla
    expect(paraAplicar(db, x.changes).map((p) => [p.rel, !!p.sola, p.error ?? null])).toEqual([['Descargas/dos (1).mp3', true, null]])
  }, 90_000)

  it('el mismo número con otro valor: la barra decía género «Cumbia» y PAILA lo pisó con «Latin»: no se escribe nada', async () => {
    const x = await armar({ temas: TEMAS, copias: [] }); b = x
    const db = x.lib.db
    x.changes.stage([x.id('Descargas/uno.mp3')], 'genre', 'Cumbia')
    sumadoAMano(db, { cambios: x.changes.armados })
    const { lista, barra } = barraDe(x)
    expect(lista.map((p) => [p.field, p.after, !!p.sola])).toEqual([['genre', 'Cumbia', false]])
    x.changes.stageMany([{ id: x.id('Descargas/uno.mp3'), field: 'genre', value: 'Latin' }]) // por atrás, como los nombres de Ordenar
    expect(paraAplicar(db, x.changes).map((p) => [p.id, p.after, !!p.sola])).toEqual([[lista[0].id, 'Latin', true]])
    const original = foto(x.M())
    await barra.apretar(/^Aplicar$/)
    expect(x.dato(x.id('Descargas/uno.mp3'), 'genre')).toBe('Rock')
    expect(foto(x.M())).toEqual(original)
    expect((barra.resultado() as { fallados: { rel: string; error: string }[] }).fallados.map((f) => [f.rel, f.error])).toEqual([['Descargas/uno.mp3', T.cambio]])
  }, 90_000)

  it('lo que NO cambió se aplica igual: solo se saltea el renglón que ya no es el que se vio', async () => {
    const x = await armar({ temas: TEMAS, copias: DOS_COPIAS }); b = x
    const db = x.lib.db
    proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados')
    sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
    x.changes.stage([x.id('tres.mp3')], 'genre', 'Cumbia'); sumadoAMano(db, { cambios: x.changes.armados })
    x.changes.stage([x.id('Descargas/dos.mp3')], 'genre', 'Tango'); sumadoAMano(db, { cambios: x.changes.armados })
    const { barra } = barraDe(x)
    expect(barra.dice()).toContain('Para aplicar: 3 en 3 temas')
    x.changes.stageMany([{ id: x.id('Descargas/dos.mp3'), field: 'genre', value: 'Latin' }]) // por atrás: ese renglón ya dice otra cosa
    expect(barra.tildarBorrar()).toBe(true)
    await barra.apretar(/^Aplicar$/)
    expect(fs.existsSync(x.M('Descargas/uno (1).mp3'))).toBe(false) // lo elegido y sin cambios: a la papelera y borrado, como se pidió
    expect(x.dato(x.id('tres.mp3'), 'genre')).toBe('Cumbia')
    expect(x.dato(x.id('Descargas/dos.mp3'), 'genre')).toBe('Rock') // el que cambió: ni «Tango» ni «Latin»
    const r = barra.resultado() as { hechos: string; fallados: { rel: string }[] }
    expect(r.fallados.map((f) => f.rel)).toEqual(['Descargas/dos.mp3'])
    expect(r.hechos).toContain('Se aplicaron 2 cambios.')
    expect(r.hechos).toContain('1 cambio no se aplicó porque la lista cambió desde que la viste.')
  }, 90_000)

  it('Descartar tampoco saca lo que nadie vio: con el número reusado no se descarta nada, y se cuenta', async () => {
    const x = await armar({ temas: TEMAS, copias: DOS_COPIAS }); b = x
    const db = x.lib.db
    proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados')
    sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
    const { barra } = barraDe(x)
    sacarPropuestas(db, { fileIds: [x.id('uno (1).mp3')] })
    proponerPapelera(db, [{ id: x.id('dos (1).mp3'), kept: x.id('Descargas/dos.mp3') }], 'Duplicados')
    await barra.apretar(/^Descartar todo$/)
    expect(descartarVistos(db, x.changes, barra.descartoVistos()[0])).toBe(1) // como lo pasa la app (changes:discard)
    expect(paraAplicar(db, x.changes).map((p) => p.rel)).toEqual(['Descargas/dos (1).mp3']) // la propuesta de Ordenar sigue ahí
  }, 90_000)

  it('«Probar de nuevo» sobre algo que falló y no cambió sigue andando (la huella no mira el motivo de la falla)', async () => {
    const x = await armar({ temas: TEMAS, copias: [] }); b = x
    const db = x.lib.db
    x.changes.stage([x.id('tres.mp3')], 'genre', 'Cumbia'); sumadoAMano(db, { cambios: x.changes.armados })
    db.prepare("INSERT INTO pending_meta (file_id, field, error, error_at) VALUES (?, 'genre', 'estaba en uso', '2026-12-01T11:00:00.000Z') ON CONFLICT (file_id, field) DO UPDATE SET error = excluded.error, error_at = excluded.error_at").run(x.id('tres.mp3'))
    const { barra } = barraDe(x)
    await barra.apretar(/^Probar de nuevo$/)
    expect(x.dato(x.id('tres.mp3'), 'genre')).toBe('Cumbia')
  }, 90_000)
})
