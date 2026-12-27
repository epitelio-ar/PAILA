// La barra de arriba apretada de verdad, con archivos (E200): en una pantalla donde no va el renglón «Ordenar propone…» (Duplicados,
// Géneros, Sonido…), con cosas que Ordenar armó sola y otras elegidas, Aplicar con «Borrar definitivo» tildado borra para siempre
// SOLO lo elegido; el repetido que Ordenar propuso sola sigue en su lugar y en su lista. Y Descartar saca solo lo elegido. Se dibuja
// la barra (tests/barra-apretar.tsx), se aprieta, y lo que manda va al Aplicar de verdad como lo pasa la app (ipc/aplicar.ts).
// Y si ese Aplicar se cancela con la casilla tildada, no se borra nada y la barra lo dice (E192).
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { descartarVistos, paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { montar } from './barra-apretar'
import { armar, foto, sin, TEMAS, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

/** Dos repetidos: el de «uno» lo eligió la persona en Duplicados; el de «dos» lo armó Ordenar sola, igual que un título de «tres». */
async function escena() {
  const x = await armar({ temas: TEMAS, copias: [['Descargas/uno.mp3', 'Descargas/uno (1).mp3'], ['Descargas/dos.mp3', 'Descargas/dos (1).mp3']] })
  b = x
  const db = x.lib.db
  // lo que hace Ordenar al entrar: propone, y nadie lo elige
  proponerPapelera(db, [{ id: x.id('dos (1).mp3'), kept: x.id('Descargas/dos.mp3') }], 'Duplicados') // idioma-ok: el motivo de la tanda
  x.changes.stage([x.id('tres.mp3')], 'title', 'Tres (arreglado)')
  // lo que hace Duplicados con «Sumar a lo que vas a aplicar», y Géneros con un género (ipc/aplicar.ts, ipc/genres.ts)
  proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados') // idioma-ok: el motivo de la tanda
  sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
  x.changes.stage([x.id('Descargas/uno.mp3')], 'genre', 'Cumbia')
  sumadoAMano(db, { cambios: x.changes.armados })
  const lista = () => paraAplicar(db, x.changes)
  const que = () => lista().map((p) => `${p.sola ? 'sola' : 'elegido'} ${p.field} ${p.rel}`).sort()
  return { x, lista, que }
}
const TODO = ['elegido genre Descargas/uno.mp3', 'elegido papelera Descargas/uno (1).mp3', 'sola papelera Descargas/dos (1).mp3', 'sola title Otros/tres.mp3']

describe('la barra de arriba, apretada, con archivos de verdad', () => {
  it('Aplicar con «Borrar definitivo» borra para siempre solo lo elegido: lo que Ordenar armó sola no se toca', async () => {
    const { x, lista, que } = await escena()
    const original = foto(x.M())
    expect(que()).toEqual(TODO)
    // como lo pasa la app: los renglones (con su huella) y la casilla, tal cual salen del botón (ipc/aplicar.ts, changes:apply)
    const barra = montar({ pending: lista(), sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) })
    expect(barra.para()).toBe('2 en 2 temas')
    expect(await barra.tildarBorrar()).toBe(true)
    await barra.aplicar()
    expect(barra.aplico()).toHaveLength(1)
    expect(barra.ventana()).toMatch(/Se borró para siempre 1 archivo/)
    // lo elegido se hizo: el repetido de «uno» ya no está en ningún lado y «uno» tiene su género
    expect(fs.existsSync(x.M('Descargas/uno (1).mp3'))).toBe(false)
    expect(x.enPapelera()).toBe(0)
    expect(x.dato(x.id('Descargas/uno.mp3'), 'genre')).toBe('Cumbia')
    // lo que nadie eligió sigue igual, byte a byte, y sigue propuesto en Ordenar
    const hoy = foto(x.M())
    for (const rel of ['Descargas/dos (1).mp3', 'Descargas/dos.mp3', 'Otros/tres.mp3']) expect(hoy.archivos[rel], rel).toBe(original.archivos[rel])
    expect(Object.keys(hoy.archivos).sort()).toEqual(Object.keys(sin(original, 'Descargas/uno (1).mp3').archivos).sort())
    expect(x.dato(x.id('tres.mp3'), 'title')).toBe('Tres')
    expect(que()).toEqual(TODO.filter((t) => t.startsWith('sola')))
  }, 90_000)

  it('si se cancela con «Borrar definitivo» tildado no se borra nada: el archivo queda en la papelera y la barra lo dice', async () => {
    const { x, lista } = await escena()
    // se cancela mientras aplica: lo que fue a la papelera ya fue, y lo demás no se hace
    const barra = montar({ pending: lista(), sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar, isCancelled: () => x.enPapelera() > 0 }) })
    expect(await barra.tildarBorrar()).toBe(true)
    await barra.aplicar()
    expect(barra.aplico().map((a) => a.opts)).toEqual([{ borrar: true }])
    expect(barra.ventana()).toContain('Cancelaste: el archivo que fue a la papelera no se borró, sigue ahí.')
    expect(barra.ventana()).not.toMatch(/para siempre \d/)
    expect(fs.existsSync(x.M('Descargas/uno (1).mp3'))).toBe(false)
    expect(x.enPapelera()).toBe(1) // está en la papelera, entero: se puede restaurar
    expect(fs.existsSync(x.M('Descargas/dos (1).mp3'))).toBe(true) // y lo de Ordenar, ni eso
  }, 90_000)

  it('Descartar saca solo lo elegido: lo que propone Ordenar sigue en su lista, y no se toca ningún archivo', async () => {
    const { x, lista, que } = await escena()
    const original = foto(x.M())
    const barra = montar({ pending: lista(), sinPropone: true })
    await barra.sacarTodo()
    expect(barra.descarto()).toHaveLength(1)
    expect(descartarVistos(x.lib.db, x.changes, barra.descartoVistos()[0])).toBe(0) // como lo pasa la app (ipc/aplicar.ts, changes:discard)
    expect(que()).toEqual(TODO.filter((t) => t.startsWith('sola')))
    expect(foto(x.M())).toEqual(original)
  }, 90_000)
})
