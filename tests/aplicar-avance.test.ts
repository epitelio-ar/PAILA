// El avance de un Aplicar lo cuenta el motor (core/aplicar-avance.ts), con archivos de verdad: por tipo, con el archivo de ahora, sin ir
// nunca para atrás y con el mismo total que decía el botón. Y el comprobante (core/aplicar-recibo.ts) suma lo pedido, dice por qué no
// se hizo cada uno que no, y da el mismo número que el Historial. Antes el motor solo avisaba «archivo tal de tantos» y la pantalla
// deducía el paso (el autor, 23/12: 66 clics en «Ver qué está haciendo»).
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TiraCambios } from '../apps/paila/ui/src/TiraCambios'
import { paraAplicar } from '@paila/core/aplicar'
import { Marcha, type Avance } from '@paila/core/aplicar-avance'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { proponerPapelera } from '@paila/core/propuestas'
import { proponerLimpieza } from '@paila/core/propuestas-rutas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { contarCambios, type ReciboAplicar } from '@paila/shared/aplicar-cuenta'
import type { PendingChange } from '@paila/shared/types'
import { loQueAplicaLaBarra, vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { armar, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

async function escena() {
  const x = await armar({ sueltos: [['Otros/leeme.txt', 'hola']] }); b = x
  const db = x.lib.db
  x.mover(); sumadoAMano(db, { mover: db.prepare("SELECT file_id AS f FROM propuestas WHERE tipo = 'mover'").all().map((r) => (r as { f: number }).f) })
  x.changes.stage([x.id('Descargas/dos.mp3')], 'genre', 'Folklore'); sumadoAMano(db, { cambios: x.changes.armados })
  x.changes.stage([x.id('tres.mp3')], 'genre', 'Pop'); sumadoAMano(db, { cambios: x.changes.armados })
  proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados'); sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] }) // idioma-ok: el motivo de la tanda
  proponerLimpieza(db, [{ rootId: x.lib.roots()[0].id, rel: 'Otros/leeme.txt' }], x.deps.rootPath!, (it) => x.deps.space!.controlar(it))
  const avances: Avance[] = []
  const van = loQueAplicaLaBarra(paraAplicar(db, x.changes))
  const aplicar = (ps: PendingChange[], mas: object = {}) => aplicarYBorrar(x.deps, x.roots, { vistos: vistosDe(ps), onProgress: (p) => avances.push(p), ...mas })
  return { x, db, van, avances, aplicar }
}
/** Todo suma: los tipos lo pedido, y en cada tipo lo hecho más lo que no. */
function cierra(r: ReciboAplicar) {
  expect(r.tipos.reduce((n, t) => n + t.total, 0)).toBe(r.pedidos)
  expect(r.tipos.reduce((n, t) => n + t.hechos, 0)).toBe(r.aplicados)
  for (const t of r.tipos) expect(t.hechos + t.no.reduce((n, x) => n + x.cuantos, 0), t.tipo).toBe(t.total)
}

describe('el avance de un Aplicar, con archivos', () => {
  it('por tipo, sin ir para atrás, con el total del botón y el archivo de ahora; y termina donde dice el comprobante', async () => {
    const { x, van, avances, aplicar } = await escena()
    const numero = contarCambios(van)
    const r = await aplicar(van), recibo = r.recibo!
    expect(numero.tipos.map((t) => t.tipo)).toEqual(['papelera', 'datos', 'mover'])
    let antes = 0
    for (const p of avances) {
      expect(p.total).toBe(numero.cambios)
      expect(p.tipos!.map(({ tipo, total }) => ({ tipo, total }))).toEqual(numero.tipos)
      expect(p.done).toBe(p.tipos!.reduce((n, t) => n + t.hechos + t.no, 0))
      expect(p.done).toBeGreaterThanOrEqual(antes); antes = p.done
    }
    expect(avances.at(-1)!.done).toBe(numero.cambios)
    // la papelera avisa cada archivo por su nombre (antes, solo el motivo de la tanda), y va antes que los nombres
    const actuales = avances.map((p) => p.current)
    expect(actuales).toContain('Descargas/uno (1).mp3'); expect(actuales).toContain('Otros/leeme.txt'); expect(actuales).toContain('Otros/tres.mp3')
    expect(avances.some((p) => p.tipos![0].hechos === 1 && p.tipos![1].hechos === 0), 'la papelera avanza de a uno').toBe(true)
    // el comprobante: suma, y los tipos terminaron como dijo el avance
    cierra(recibo)
    expect(recibo.pedidos).toBe(numero.cambios)
    expect(recibo.tipos.map((t) => [t.tipo, t.hechos])).toEqual(avances.at(-1)!.tipos!.map((t) => [t.tipo, t.hechos]))
    // y es el número del Historial
    const h = x.hist.list().find((e) => e.kind === 'aplicar')!
    expect(h.id).toBe(recibo.tanda)
    expect(h.summary).toMatch(new RegExp(`^Aplicaste ${recibo.aplicados} cambios:`))
  }, 120_000)

  it('lo que cambió por atrás cuenta en el total y queda dicho con su tipo; el que falla, con su motivo', async () => {
    const { x, van, avances, aplicar } = await escena()
    const viejo = van.map((p) => (p.field === 'genre' && p.rel.endsWith('dos.mp3') ? { ...p, huella: 'otra' } : p))
    fs.appendFileSync(x.M('Otros/tres.mp3'), 'x') // lo tocaron por afuera: no se escribe
    const recibo = (await aplicar(viejo)).recibo!
    cierra(recibo)
    expect(recibo.pedidos).toBe(van.length)
    expect(avances[0]).toMatchObject({ total: van.length, done: 1 })
    const datos = recibo.tipos.find((t) => t.tipo === 'datos')!
    expect(datos.hechos).toBe(0)
    expect(datos.no.map((x) => [x.resultado, x.cuantos, x.rels])).toEqual(expect.arrayContaining([['cambiaron', 1, ['Descargas/dos.mp3']], ['fallaron', 1, ['Otros/tres.mp3']]]))
    for (const n of datos.no) expect(n.motivo).toBeTruthy()
  }, 120_000)

  it('cancelar a la mitad: lo hecho queda hecho y está en el Historial, lo demás sigue en la lista, y con «borrar» no se borra nada', async () => {
    const { x, van, aplicar } = await escena()
    let cancelar = false
    const recibo = (await aplicar(van, { borrar: true, isCancelled: () => cancelar, onProgress: (p: Avance) => { if (p.tipos!.find((t) => t.tipo === 'papelera')!.hechos === 2) cancelar = true } })).recibo!
    cierra(recibo)
    expect(recibo).toMatchObject({ cancelado: true, aplicados: 2, sinBorrar: 2 })
    expect(recibo.borrado).toBeUndefined()
    expect(x.enPapelera()).toBe(2)
    const h = x.hist.list().find((e) => e.kind === 'aplicar')!
    expect(h).toMatchObject({ id: recibo.tanda, canUndo: true })
    const quedan = recibo.tipos.flatMap((t) => t.no).filter((n) => n.resultado === 'sinTocar').reduce((n, t) => n + t.cuantos, 0)
    expect(quedan).toBeGreaterThan(0)
    expect(loQueAplicaLaBarra(paraAplicar(x.lib.db, x.changes))).toHaveLength(quedan)
  }, 120_000)

  it('las marcas de Serato que un recorte deja sin valor no cuentan como aplicadas: el comprobante y el Historial dicen lo mismo', async () => {
    const x = await armar(); b = x
    const db = x.lib.db, id = x.id('tres.mp3')
    const poner = (field: string, after: string) => db.prepare('INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, ?, NULL, ?, ?)').run(id, field, after, new Date().toISOString())
    poner('trim', '{"start":1,"end":0}'); poner('serato', '{}')
    // el recorte de mentira: hace lo que hace el de verdad con las marcas (core/trim.ts), sin tocar el audio
    x.changes.trimmer = async () => { db.prepare("DELETE FROM pending_changes WHERE file_id = ? AND field = 'serato'").run(id) }
    x.changes.stage([x.id('Descargas/dos.mp3')], 'genre', 'Folklore')
    const r = await aplicarYBorrar(x.deps, x.roots, { vistos: vistosDe(paraAplicar(db, x.changes)) })
    cierra(r.recibo!)
    expect(r.recibo).toMatchObject({ pedidos: 3, aplicados: 2 })
    expect(r.recibo!.aplicados).toBe(r.applied)
    expect(r.recibo!.tipos.find((t) => t.tipo === 'dj')!.no).toMatchObject([{ resultado: 'sobraron', cuantos: 1 }])
  }, 120_000)
})

describe('la cuenta del avance', () => {
  const filas = [{ id: 1, fileId: 1, field: 'papelera' }, { id: 2, fileId: 2, field: 'papelera' }, { id: 3, fileId: 1, field: 'title' }, { id: 4, fileId: 3, field: 'replaygain' }]
  it('un renglón termina una sola vez, y el que falla mueve la barra pero no el número de hechos', () => {
    const vio: Avance[] = [], m = new Marcha(filas, [{ field: 'title', fileId: 9 }], (p) => vio.push(p))
    const paso = m.porArchivo<{ src: string; id: number }>((s) => s.id)
    paso(0, 2, { src: 'a', id: 1 }, 0); paso(1, 2, { src: 'b', id: 2 }, 1) // el primero falló
    expect(m.estado()).toMatchObject({ done: 2, total: 5, current: 'b', tipos: [{ tipo: 'papelera', total: 2, hechos: 0, no: 1 }, { tipo: 'datos', total: 2, hechos: 0, no: 1 }, { tipo: 'volumen', total: 1 }] })
    m.listo([1], true); m.listo([2], true); m.listo([2], true)
    expect(m.estado().tipos![0]).toEqual({ tipo: 'papelera', total: 2, hechos: 1, no: 1 })
    expect(vio.length).toBeGreaterThan(2)
  })
})

describe('la tira de arriba, mientras aplica', () => {
  it('el avance se lee, y tocarla abre cómo va: el botón envuelve al progreso, nunca al revés (lo de adentro no se lee)', () => {
    const html = renderToStaticMarkup(createElement(TiraCambios, { va: { hechos: 7, total: 12, pct: 58, cancelando: false }, recibo: null, cambios: 0, temas: 0, otros: 0, malos: 0, sinTildar: 0, hayBoton: false, ultimo: null, deshacer: null, problema: null, onAbrir: () => {} }))
    const progreso = /<(\w+)[^>]*role="progressbar"[^>]*aria-valuenow="58"[^>]*>.*?<\/\1>/.exec(html)?.[0]
    expect(progreso).toContain('Aplicando: 7 de 12')
    expect(progreso).not.toContain('<button')
    expect(html).toMatch(/<button[^>]*title="Ver cómo va"/)
  })
})
