// Después de aplicar, las cuentas cierran (E206): cada cambio que la barra decía «Para aplicar» termina en un resultado con nombre
// (todos los caminos: tests/barra-cuenta-caminos.test.ts). Antes, con dos cambios de un tema que fallaba (la falla se cuenta por tema) y un cambio de un tema que en la misma
// tanda fue a la papelera (sale de la lista sin contarse), la barra decía 5 y el resultado «2 aplicados, 1 no se pudo». Se arma con
// archivos de verdad, se aprieta el Aplicar de la barra (tests/barra-apretar.tsx) y lo que manda va al Aplicar de la app.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { trasAplicarOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { montar } from './barra-apretar'
import { armar, TEMAS, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

/** Todo elegido a mano: el repetido de «uno» a la papelera y, de ese mismo repetido, un género; dos datos de «tres»; un género de «dos». */
async function escena(o: { tocarTres?: boolean } = {}) {
  const x = await armar({ temas: TEMAS })
  b = x
  const db = x.lib.db
  proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados') // idioma-ok: el motivo de la tanda
  sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] })
  const elegir = (tema: string, campo: 'genre' | 'title', valor: string) => { x.changes.stage([x.id(tema)], campo, valor); sumadoAMano(db, { cambios: x.changes.armados }) }
  elegir('uno (1).mp3', 'genre', 'Cumbia')
  elegir('tres.mp3', 'title', 'Tres (bien)')
  elegir('tres.mp3', 'genre', 'Pop')
  elegir('Descargas/dos.mp3', 'genre', 'Folklore')
  // «tres» cambia por afuera después de armar sus dos cambios: PAILA no lo escribe (ya no es el archivo que miró)
  if (o.tocarTres) fs.appendFileSync(x.M('Otros/tres.mp3'), Buffer.alloc(64))
  const lista = () => paraAplicar(db, x.changes)
  return { x, lista }
}

describe('lo que dice la barra después de aplicar suma lo que decía antes', () => {
  it('dos cambios de un tema que falla y uno de un tema que fue a la papelera: la cuenta entera, en cambios', async () => {
    const { x, lista } = await escena({ tocarTres: true })
    let r: Awaited<ReturnType<typeof aplicarYBorrar>> | null = null
    const barra = montar({ pending: lista(), sinPropone: true, contesta: async (_ids, opts, vistos) => (r = await aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar })) })
    expect(barra.para()).toBe('5 en 3 temas')
    await barra.aplicar()
    // lo que pasó de verdad: el repetido se fue, «dos» tiene su género, «tres» quedó como estaba con sus dos cambios marcados
    expect(fs.existsSync(x.M('Descargas/uno (1).mp3'))).toBe(false)
    expect(x.dato(x.id('Descargas/dos.mp3'), 'genre')).toBe('Folklore')
    expect(x.dato(x.id('tres.mp3'), 'title')).toBe('Tres')
    expect(lista().map((p) => `${p.field} ${p.error ? 'falló' : 'pendiente'}`).sort()).toEqual(['genre falló', 'title falló'])
    // las cuentas: 5 = 2 aplicados + 2 que fallaron + 1 que salió con su tema; la lista de fallas sigue yendo por tema (1)
    expect(r!.cuenta).toMatchObject({ pedidos: 5, aplicados: 2, fallaron: 2, conSuTema: 1, sinExplicar: 0 })
    expect(r!.applied).toBe(2)
    expect(r!.failed).toHaveLength(1)
    const dijo = barra.ventana()
    expect(dijo).toContain('Listo: 2 de 5')
    expect(dijo).toContain('2 no se pudieron y quedaron como estaban. 1 ya no hacía falta.')
    expect(dijo).toMatch(/Nombres y datos 1 de 4 2 no se pudieron: .*tres\.mp3\..*1 ya no hacía falta porque el tema fue a la papelera: uno \(1\)\.mp3\./)
    // y Ordenar, que habla de «cambios marcados», dice los dos
    const ordenar = trasAplicarOrdenar(r)
    expect(ordenar.msg).toMatch(/^2 cambios quedaron marcados/)
    expect(ordenar.carteles.map((c) => c.texto).join(' ')).toMatch(/1 ya no hacía falta porque su tema fue a la papelera/)
  }, 90_000)

  it('sin fallas, lo que salió sin hacer falta se dice igual; y cuando todo suma, la barra dice lo de siempre', async () => {
    const { x, lista } = await escena()
    const barra = montar({ pending: lista(), sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) })
    await barra.aplicar()
    expect(lista()).toEqual([])
    expect(barra.ventana()).toContain('Listo: 4 de 5 1 ya no hacía falta.')
    expect(barra.ventana()).toContain('1 ya no hacía falta porque el tema fue a la papelera: uno (1).mp3.')
    // una tanda donde todo se aplica: ni cuenta ni cartel
    x.changes.stage([x.id('Descargas/dos.mp3')], 'genre', 'Rock')
    sumadoAMano(x.lib.db, { cambios: x.changes.armados })
    const otra = montar({ pending: lista(), sinPropone: true, contesta: (_ids, opts, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, borrar: !!opts?.borrar }) })
    expect(otra.para()).toBe('1 en 1 tema')
    await otra.aplicar()
    expect(otra.toasts()).toEqual([])
    expect(otra.ventana()).toContain('Listo: 1 de 1 Aplicado Se hizo el cambio.')
  }, 90_000)
})
