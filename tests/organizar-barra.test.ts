// Organizar promete lo que la barra de arriba cumple (revisión de E200, F2). La vista previa de Organizar calcula las carpetas «sobre
// cómo van a quedar los nombres», pero la barra, fuera de Ordenar, ya no escribe los nombres que Ordenar armó sola. Si la vista previa
// los contaba, mostraba una carpeta que no se podía cumplir: el nombre no se escribía, el tema no se movía y salía como falla.
// Ahora Organizar cuenta solo lo que la barra va a aplicar ('elegido'); Ordenar sigue contando todo. Con archivos de verdad.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerMover } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { montar } from './barra-apretar'
import { armar, foto, REGLA, TEMAS, type Bib } from './deshacer-borrado-base'
import { moverEnLista } from '../apps/paila/ui/src/organizarSumado'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
const enBiblioteca = (x: Bib) => Object.keys(foto(x.M()).archivos).filter((r) => r.startsWith('Biblioteca/')).sort()

describe('Organizar + la barra de arriba, con un nombre que Ordenar armó sola', () => {
  it('la vista previa no cuenta ese nombre: la barra dice «3», mueve los 3 a donde se mostró y no falla ninguno', async () => {
    const x = await armar({ temas: TEMAS, copias: [] }); b = x
    const db = x.lib.db
    // Ordenar, al entrar, arma sola un título arreglado para «tres» (nadie lo eligió)
    x.changes.stage([x.id('tres.mp3')], 'title', 'Tres Arreglado')
    // Ordenar sigue contando todo lo suyo: ahí el nombre y la carpeta se aplican juntos
    expect(x.organizer.plan(REGLA, true).moves.find((m) => m.fileId === x.id('tres.mp3'))!.to).toContain('Tres Arreglado')
    // Organizar (org:plan y propuestas:mover): solo con lo que la barra de arriba va a aplicar
    const plan = x.organizer.plan(REGLA, 'elegido')
    const deTres = plan.moves.find((m) => m.fileId === x.id('tres.mp3'))!
    expect(deTres.to).toBe('Biblioteca/Soda/Tres.mp3')
    sumadoAMano(db, { mover: proponerMover(db, plan.moves) }) // el botón «Sumar»
    const lista = paraAplicar(db, x.changes)
    expect(lista.map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field}`).sort()).toEqual(['elegido mover', 'elegido mover', 'elegido mover', 'sola title'])
    // lo que dice la pantalla: ya está (los 3), y no promete escribir ningún nombre antes
    expect(moverEnLista(lista, plan.moves)).toEqual({ elegidos: 3, deOrdenar: 0, sumado: 'elegido', otraForma: 0, nombres: 0 })
    const barra = montar({ pending: lista, sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) })
    expect(barra.dice()).toContain('Para aplicar: 3 en 3 temas')
    await barra.apretar(/^Aplicar$/)
    expect(barra.aplico()[0].ids).toHaveLength(3)
    // los tres están donde se mostró; «tres» con su nombre de antes (el título de Ordenar sigue ahí, sin aplicar)
    expect(enBiblioteca(x)).toEqual(['Biblioteca/La Renga/1996 - Disco A/01 - Uno.mp3', 'Biblioteca/La Renga/1996 - Disco A/02 - Dos.mp3', 'Biblioteca/Soda/Tres.mp3'])
    expect(fs.existsSync(x.M('Otros/tres.mp3'))).toBe(false)
    expect(x.dato(x.id('tres.mp3'), 'title')).toBe('Tres')
    expect((barra.resultado() as { fallados: unknown[] } | null)?.fallados ?? []).toEqual([])
    expect(paraAplicar(db, x.changes).map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field}`)).toEqual(['sola title'])
  }, 90_000)

  it('un nombre que SÍ elegiste cuenta: la pantalla lo dice, la barra lo escribe primero y después mueve a la carpeta del nombre nuevo', async () => {
    const x = await armar({ temas: TEMAS, copias: [] }); b = x
    const db = x.lib.db, tres = x.id('tres.mp3')
    x.changes.stage([tres], 'title', 'Tres Arreglado')
    sumadoAMano(db, { cambios: x.changes.armados }) // elegido en Arreglar nombres o en la ficha
    const plan = x.organizer.plan(REGLA, 'elegido')
    expect(plan.moves.find((m) => m.fileId === tres)!.to).toBe('Biblioteca/Soda/Tres Arreglado.mp3')
    sumadoAMano(db, { mover: proponerMover(db, plan.moves) })
    const lista = paraAplicar(db, x.changes)
    expect(moverEnLista(lista, plan.moves)).toMatchObject({ elegidos: 3, sumado: 'elegido', nombres: 1 })
    const barra = montar({ pending: lista, sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) })
    expect(barra.dice()).toContain('Para aplicar: 4 en 3 temas')
    await barra.apretar(/^Aplicar$/)
    expect(enBiblioteca(x)).toContain('Biblioteca/Soda/Tres Arreglado.mp3')
    expect(x.dato(tres, 'title')).toBe('Tres Arreglado')
    expect((barra.resultado() as { fallados: unknown[] } | null)?.fallados ?? []).toEqual([])
  }, 90_000)

  it('lo que va a la papelera propuesto por Ordenar sola sigue ocupando su lugar en la vista previa de Organizar', async () => {
    const x = await armar({ temas: TEMAS }); b = x // con la copia «uno (1).mp3»
    const db = x.lib.db
    const copia = x.id('uno (1).mp3')
    db.prepare("INSERT INTO propuestas (tipo, file_id, antes, despues, dato, size, mtime, error, creada) SELECT 'papelera', id, rel_path, NULL, '{}', size, mtime, NULL, '2026-12-01T10:00:00.000Z' FROM files WHERE id = ?").run(copia)
    // Ordenar: la copia se va, no ocupa lugar; Organizar: nadie la eligió, sigue ahí (choca con el original o se mueve con «(2)»)
    const mueve = (futuro: true | 'elegido') => { const p = x.organizer.plan(REGLA, futuro); return [...p.moves.map((m) => m.fileId), ...(p.clashes ?? []).map((c) => c.fileId)].includes(copia) }
    expect(mueve(true)).toBe(false)
    expect(mueve('elegido')).toBe(true)
    sumadoAMano(db, { papelera: [copia] })
    expect(mueve('elegido')).toBe(false)
  }, 90_000)
})
