// UN SOLO NÚMERO (E208): el autor veía una cantidad y después aparecía otra más grande. Con archivos de verdad y la barra de verdad
// (tests/barra-apretar.tsx), acá se compara el mismo número en todos los lugares donde se lee: la línea, el título de la ventana, sus
// renglones, el botón, lo que se manda, el avance que cuenta el motor, el comprobante y el Historial. Cuenta cambios; al lado, en cuántos
// temas (shared/aplicar-cuenta.ts). También: «Borrar para siempre» viene siempre sin tildar, y lo que falló no queda escondido.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import type { Avance } from '@paila/core/aplicar-avance'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { contarCambios } from '@paila/shared/aplicar-cuenta'
import { ponerIdioma } from '@paila/shared/idioma'
import type { JobState, PendingChange } from '@paila/shared/types'
import { hayRitmo } from '../apps/paila/ui/src/hooks/useFalta'
import { fila, montar } from './barra-apretar'
import { armar, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null; ponerIdioma('es') })

/** 5 cambios en 3 temas: tres datos (dos de un mismo tema), una carpeta y un repetido a la papelera. */
async function escena() {
  const x = await armar(); b = x
  const db = x.lib.db, elegir = (tema: string, campo: 'genre' | 'title', valor: string) => { x.changes.stage([x.id(tema)], campo, valor); sumadoAMano(db, { cambios: x.changes.armados }) }
  elegir('tres.mp3', 'title', 'Tres (bien)'); elegir('tres.mp3', 'genre', 'Pop'); elegir('Descargas/dos.mp3', 'genre', 'Folklore')
  proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados'); sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] }) // idioma-ok: el motivo de la tanda
  return x
}
const enMarcha = (p: Avance, borrar = false) => ({ kind: 'apply', label: 'Aplicando', running: true, startedAt: Date.now(), done: p.done, total: p.total, errors: 0, problems: [], current: p.current, aplicar: { etapa: 'aplicando', tipos: p.tipos, borrar } }) as unknown as JobState

describe('un solo número, de la línea al Historial', () => {
  it('todo bien: 4 en la línea, el título, los renglones, el botón, lo mandado, el avance, el comprobante y el Historial', async () => {
    const x = await escena(), avances: Avance[] = []
    const lista = paraAplicar(x.lib.db, x.changes)
    const barra = montar({ pending: lista, contesta: (_i, _o, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos, onProgress: (p) => avances.push(p) }) })
    expect(contarCambios(lista)).toMatchObject({ cambios: 4, temas: 3, otros: 0 })
    expect(barra.para()).toBe('4 en 3 temas')
    await barra.abrir()
    expect(barra.ventana()).toContain('Vas a aplicar 4 cambios En 3 temas.')
    expect(barra.ventana()).toContain('A la papelera 1 Nombres y datos 3')
    expect(barra.ventana()).toContain('Los 4 se pueden deshacer desde el Historial.')
    await barra.apretar(/^Aplicar 4 cambios$/)
    expect(barra.aplico().map((a) => a.ids.length)).toEqual([4])
    // el avance: el mismo total de punta a punta, y nunca más hechos que el total
    expect(new Set(avances.map((p) => p.total))).toEqual(new Set([4]))
    for (const p of avances) {
      const m = montar({ pending: lista, job: enMarcha(p) }), hechos = p.tipos!.reduce((n, t) => n + t.hechos, 0)
      expect(m.dice()).toContain(`Aplicando: ${hechos} de 4`)
      expect(m.dice()).not.toMatch(/[5-9] cambios/)
    }
    expect(barra.ventana()).toContain('Listo: 4 de 4')
    expect(barra.ventana()).toMatch(/A la papelera 1 de 1 Nombres y datos 3 de 3/)
    const h = x.hist.list().find((e) => e.kind === 'aplicar')!
    expect(h.summary).toMatch(/^Aplicaste 4 cambios:/)
    // con lo que la app relee después, el Deshacer de ese mismo Aplicar está ahí, con el mismo número; y al cerrar, también en la línea
    barra.poner(paraAplicar(x.lib.db, x.changes)); barra.ponerUltimo(h)
    expect(barra.botones()).toContain('Deshacer los 4')
  }, 90_000)

  it('con una falla: el comprobante, la línea y el Historial dicen los mismos hechos, y la falla sigue a la vista después de cerrar', async () => {
    const x = await escena()
    fs.appendFileSync(x.M('Otros/tres.mp3'), Buffer.alloc(64)) // cambió por afuera: sus dos cambios no se escriben
    const barra = montar({ pending: paraAplicar(x.lib.db, x.changes), contesta: (_i, _o, vistos) => aplicarYBorrar(x.deps, x.roots, { vistos }) })
    await barra.aplicar()
    barra.poner(paraAplicar(x.lib.db, x.changes)); barra.ponerUltimo(x.hist.list()[0])
    expect(barra.ventana()).toContain('Listo: 2 de 4 2 no se pudieron y quedaron como estaban.')
    expect(barra.ventana()).toMatch(/Nombres y datos 1 de 3 2 no se pudieron: .+ tres\.mp3\./)
    expect(x.hist.list()[0].summary).toMatch(/^Aplicaste 2 cambios:/)
    expect(barra.botones()).toContain('Deshacer los 2')
    expect(barra.boton(/^Probar de nuevo$/)).toBeTruthy()
    await barra.apretar(/^Cerrar$/)
    expect(barra.abierta()).toBe(false)
    expect(barra.dice()).toContain('2 cambios no se pudieron hacer')
    // «Probar de nuevo» manda esos dos y nada más
    await barra.apretar(/^2 cambios no se pudieron hacer$/)
    await barra.apretar(/^Probar de nuevo$/)
    expect(barra.aplico().at(-1)!.ids).toHaveLength(2)
  }, 90_000)
})

describe('«Borrar para siempre»', () => {
  const LISTA = [fila(-1, 'papelera', { bytes: 1_000_000 }), fila(-2, 'papelera', { bytes: 1_000_000 }), fila(10, 'title')]
  it('viene sin tildar siempre: al abrir, al volver a abrir, después de aplicar y si cambia lo que iba a la papelera', async () => {
    const barra = montar({ pending: LISTA })
    await barra.abrir()
    expect(barra.borrarTildado()).toBe(false)
    expect(barra.boton(/^Aplicar 3 cambios$/)).toBeTruthy()
    await barra.tildarBorrar()
    expect(barra.borrarTildado()).toBe(true)
    expect(barra.ventana()).toContain('1 se puede deshacer desde el Historial. 2 no vuelven.')
    expect(barra.ventana()).toMatch(/Libera [\d,.]+ MB ya\. Esos 2 archivos no vuelven, ni con Deshacer\./)
    expect(barra.boton(/^Aplicar 3 cambios y borrar 2 para siempre$/)).toBeTruthy()
    // cerrar y volver
    await barra.apretar(/^Todavía no$/); await barra.abrir()
    expect(barra.borrarTildado()).toBe(false)
    // entra otro a la papelera con la ventana abierta: la tilde era para los dos de antes
    await barra.tildarBorrar()
    barra.poner([...LISTA, fila(-3, 'papelera')])
    expect(barra.borrarTildado()).toBe(false)
    // después de aplicar
    await barra.tildarBorrar(); await barra.aplicar()
    expect(barra.aplico().at(-1)!.opts).toEqual({ borrar: true })
    await barra.apretar(/^Cerrar$/); await barra.abrir()
    expect(barra.borrarTildado()).toBe(false)
    await barra.aplicar()
    expect(barra.aplico().at(-1)!.opts).toBeUndefined()
  })
  it('sin nada para la papelera, no está', async () => {
    const barra = montar({ pending: [fila(10, 'title')] })
    expect(await barra.tildarBorrar()).toBe(false)
  })
})

describe('mientras aplica', () => {
  const p = (hechos: number, no = 0): Avance => ({ done: hechos + no, total: 12, current: 'Discos/Humo en la terraza.flac', errors: 0, tipos: [{ tipo: 'papelera', total: 2, hechos: 2, no: 0 }, { tipo: 'datos', total: 10, hechos: hechos - 2, no }] })
  const LISTA: PendingChange[] = [fila(-1, 'papelera'), ...Array.from({ length: 10 }, (_, i) => fila(10 + i, 'title'))]
  it('cerrada, la tira es la barra: dice cuántos y se abre la misma ventana, con el archivo de ahora y cada tipo', async () => {
    const barra = montar({ pending: LISTA, job: enMarcha(p(7, 1)) })
    expect(barra.dice()).toBe('Aplicando: 7 de 12')
    await barra.apretar(/^Aplicando: 7 de 12$/)
    expect(barra.ventana()).toContain('Ahora: Humo en la terraza.flac')
    expect(barra.ventana()).toMatch(/A la papelera 2 de 2 Nombres y datos 1 no 5 de 10/)
    expect(barra.ventana()).toContain('Si cancelás, lo que ya se hizo queda hecho y se puede deshacer. Lo demás sigue en la lista.')
    expect(barra.botones()).not.toContain('Aplicar 11 cambios') // no se puede apretar dos veces
  })
  it('apenas se aprieta ya dice 0 de N, y sigue al motor aunque su reloj vaya atrás del de la ventana (quedaba en «Preparando»)', async () => {
    let terminar = () => {}
    const barra = montar({ pending: LISTA, contesta: () => new Promise((r) => { terminar = () => r({ batchId: 1, applied: 11, failed: [] }) }) })
    await barra.abrir()
    const apretado = barra.apretar(/^Aplicar 11 cambios$/)
    await new Promise((r) => setTimeout(r, 5))
    barra.ponerJob(null)
    expect(barra.ventana()).toContain('Aplicando: 0 de 11 Preparando')
    barra.ponerJob({ ...enMarcha(p(7, 1)), startedAt: Date.now() - 500 })
    expect(barra.ventana()).toContain('Aplicando: 7 de 12')
    terminar(); await apretado
    expect(barra.ventana()).toContain('Listo: 11 de 11')
  })
  it('cuánto falta se mide desde el primer cambio terminado: lo que tarda en arrancar no es ritmo (decía 17 minutos y faltaban 3)', () => {
    const job = (done: number, mas: object = {}) => ({ ...enMarcha(p(7, 1)), done, ...mas }) as JobState
    expect(hayRitmo(job(0))).toBe(false)
    expect(hayRitmo(job(1))).toBe(true)
    expect(hayRitmo(job(1, { running: false }))).toBe(false)
    expect(hayRitmo(null)).toBe(false)
  })
  it('en inglés', async () => {
    ponerIdioma('en')
    const barra = montar({ pending: LISTA, job: enMarcha(p(7)) })
    expect(barra.dice()).toContain('Applying: 7 of 12')
  })
})
