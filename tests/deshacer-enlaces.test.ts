// Deshacer saca las carpetas que creó PAILA, y solo esas (core/carpetas-creadas.ts, core/restos.ts; E208): lo dice quien las creó, en el momento, y
// no una cuenta de «las que faltaban». Con archivos de verdad y un enlace de carpeta (junction) a «otro disco»: con el disco desenchufado
// el enlace parecía una carpeta que faltaba, quedaba anotado como creado por PAILA, y si el disco volvía vacío, deshacer lo sacaba.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { quietosPorPares } from '@paila/core/revision-armar'
import { sacarCreadas } from '@paila/core/restos'
import { armar, REGLA, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

/** La biblioteca de siempre (3 temas que van a Biblioteca/…), con `Biblioteca` como enlace a otro disco, vacío. */
async function escena() {
  const x = await armar({ copias: [] }); b = x
  const otro = path.join(x.dir, 'otro-disco'), lejos = `${otro}-desenchufado`, enlace = x.M('Biblioteca')
  fs.mkdirSync(otro); fs.symlinkSync(otro, enlace, 'junction')
  const db = x.lib.db
  return {
    x, db, otro, desenchufar: () => fs.renameSync(otro, lejos), enchufar: () => fs.renameSync(lejos, otro),
    plan: () => x.organizer.plan(REGLA, 'elegido', quietosPorPares(db)),
    esEnlace: () => !!fs.lstatSync(enlace, { throwIfNoEntry: false })?.isSymbolicLink(),
    anotadas: () => (db.prepare("SELECT rel FROM creados WHERE rel != '' AND sacada_at IS NULL ORDER BY rel").all() as { rel: string }[]).map((r) => r.rel),
  }
}
const DE = ['Descargas/uno.mp3', 'Descargas/dos.mp3', 'Otros/tres.mp3']

describe('deshacer no saca un enlace de carpeta', () => {
  it('el disco estaba desenchufado al empezar y volvió vacío: el enlace no queda anotado como de PAILA, y al deshacer sigue ahí', async () => {
    const e = await escena(), plan = e.plan()
    expect(plan.moves.length).toBe(3)
    e.desenchufar()
    // vuelve para el segundo archivo: el primero falla, los otros dos llegan
    const r = await e.x.organizer.apply(plan, { onStep: (done) => { if (done === 1) e.enchufar() } })
    expect([r.moved, r.failed.length]).toEqual([2, 1])
    const anotadas = e.anotadas()
    expect((await e.x.hist.undo('organizar', r.batchId!)).failed).toEqual([])
    expect(e.esEnlace()).toBe(true)
    expect(anotadas).not.toContain('Biblioteca')
    expect(anotadas.length).toBeGreaterThan(0)
    expect(fs.readdirSync(e.otro)).toEqual([]) // las de adentro las creó PAILA: esas sí se van
    for (const rel of DE) expect(fs.existsSync(e.x.M(rel)), rel).toBe(true)
    expect(r.failed[0].error).toBe('El disco no está conectado')
  }, 120_000)

  it('una base de antes que ya lo tiene anotado como creado: igual no se saca; las demás, sí', async () => {
    const e = await escena(), r = await e.x.organizer.apply(e.plan())
    e.db.prepare("INSERT INTO creados (tipo, batch, root_id, rel, at) VALUES ('organizar', ?, ?, 'Biblioteca', 'x')").run(r.batchId!, e.x.rootId)
    expect((await e.x.hist.undo('organizar', r.batchId!)).failed).toEqual([])
    expect(e.esEnlace()).toBe(true)
    expect(fs.readdirSync(e.otro)).toEqual([])
  }, 120_000)

  it('y una tanda más vieja todavía, sin nada anotado: tampoco', async () => {
    const e = await escena(), r = await e.x.organizer.apply(e.plan())
    e.db.exec('DELETE FROM creados')
    expect((await e.x.hist.undo('organizar', r.batchId!)).failed).toEqual([])
    expect(e.esEnlace()).toBe(true)
    expect(fs.readdirSync(e.otro)).toEqual([])
  }, 120_000)
})

describe('lo que no se puede leer no se da por sacado', () => {
  it('con el disco desenchufado no se toca ni se tacha; cuando vuelve, se saca', async () => {
    const e = await escena(), r = await e.x.organizer.apply(e.plan()), raiz = () => e.x.M('')
    const antes = e.anotadas()
    // los temas volvieron, pero las carpetas quedaron (se cortó antes de sacarlas)
    for (const m of e.db.prepare('SELECT from_rel AS de, to_rel AS a FROM moves_log WHERE batch_id = ?').all(r.batchId!) as { de: string; a: string }[]) { fs.mkdirSync(path.dirname(e.x.M(m.de)), { recursive: true }); fs.renameSync(e.x.M(m.a), e.x.M(m.de)) }
    e.db.prepare("UPDATE moves_log SET undone_at = 'x' WHERE batch_id = ?").run(r.batchId!)
    e.desenchufar()
    expect(sacarCreadas(e.db, raiz)).toBe(0)
    expect(e.anotadas()).toEqual(antes)
    e.enchufar()
    expect(sacarCreadas(e.db, raiz)).toBe(antes.length)
    expect(e.anotadas()).toEqual([])
    expect(fs.readdirSync(e.otro)).toEqual([])
    expect(e.esEnlace()).toBe(true)
  }, 120_000)
})

describe('lo que se crea se anota con su movimiento', () => {
  it('si la tanda se corta, lo anotado es justo lo que se creó hasta ahí', async () => {
    const e = await escena()
    await expect(e.x.organizer.apply(e.plan(), { onStep: (done) => { if (done === 1) throw new Error('corte de luz') } })).rejects.toThrow('corte')
    const hay = (fs.readdirSync(e.otro, { recursive: true }) as string[]).map((r) => `Biblioteca/${r.split(path.sep).join('/')}`).filter((r) => !r.endsWith('.mp3')).sort()
    expect(hay.length).toBe(2) // artista y disco del primero
    expect(e.anotadas()).toEqual(hay)
  }, 120_000)
})
