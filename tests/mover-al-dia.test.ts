// El lugar de lo que elegiste mover sigue a lo demás de la lista (core/mover-al-dia.ts; C1 de la revisión de E208), con archivos de verdad.
// Sumás mover un tema en Organizar; después, en Duplicados, mandás la otra copia a la papelera. Ese disco eran las dos copias: sin una,
// queda de un tema suelto y no lleva carpeta de disco. Antes, al aplicar, «va a otro lugar que el que viste», y «Probar de nuevo» igual.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import { moverAlDia } from '@paila/core/mover-al-dia'
import { proponerMover, proponerPapelera } from '@paila/core/propuestas'
import { quietosPorPares } from '@paila/core/revision-armar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { armar, foto, REGLA, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })

const AFUERA = 'Varios/Siesta.mp3', EN_LUGAR = 'Biblioteca/DJ Persiana/2016 - Suelto/01 - Siesta.mp3'
const siesta = { artist: 'DJ Persiana', title: 'Siesta', album: 'Suelto', date: '2016', track: '1' }
/** Organizar (aceptando el «(2)») y después Duplicados, como lo hacen esas pantallas (ipc/aplicar.ts). */
async function escena() {
  const x = await armar({ temas: [[AFUERA, siesta, 300], [EN_LUGAR, { ...siesta, comment: 'otra' }, 310]], copias: [] }); b = x
  const db = x.lib.db, plan = () => x.organizer.plan(REGLA, 'elegido', quietosPorPares(db))
  const p = plan(), choque = new Map((p.clashes ?? []).map((c) => [c.fileId, c.with]))
  sumadoAMano(db, { mover: proponerMover(db, p.moves.map((m) => ({ ...m, ...(choque.has(m.fileId) ? { choque: choque.get(m.fileId) } : {}) }))) })
  sumadoAMano(db, { papelera: proponerPapelera(db, [{ id: x.id(EN_LUGAR), kept: x.id(AFUERA) }], 'Duplicados') }) // idioma-ok: el motivo de la tanda
  const mover = () => paraAplicar(db, x.changes).filter((y) => y.field === 'mover')
  return { x, db, plan, mover }
}

describe('el lugar de lo que se mueve, cuando cambia lo que va a la papelera', () => {
  it('al abrir la ventana, el renglón pasa a decir el lugar de ahora, sigue elegido, y al aplicar va ahí', async () => {
    const { x, db, plan, mover } = await escena()
    const viejo = mover()[0].after
    expect(viejo).toContain('2016 - Suelto')
    expect(moverAlDia(db, plan())).toBe(1)
    const [p] = mover()
    expect(p.after).not.toBe(viejo)
    expect(p.after).not.toMatch(/2016 - Suelto|\(2\)/)
    expect(p.sola).toBeUndefined()
    expect(moverAlDia(db, plan())).toBe(0) // ya está: no se toca de nuevo
    const r = await aplicarTodo(x.deps)
    expect(r.failed).toEqual([])
    expect(r.partes).toMatchObject({ papelera: 1, mover: 1 })
    expect(Object.keys(foto(x.M()).archivos)).toEqual([p.after])
  }, 60_000)

  it('si se aplica sin haberlo puesto al día, no se mueve a un lugar que no se vio: queda en la lista con el lugar nuevo, y ese sí anda', async () => {
    const { x, mover } = await escena()
    const r = await aplicarTodo(x.deps)
    expect(r.partes).toMatchObject({ papelera: 1, mover: 0 })
    expect(r.failed.map((f) => f.error).join()).toMatch(/quedó en la lista con el lugar nuevo/)
    expect(r.recibo).toMatchObject({ pedidos: 2, aplicados: 1 })
    expect(Object.keys(foto(x.M()).archivos)).toEqual([AFUERA])
    const [p] = mover()
    expect(p.error).toBeUndefined() // no es para «Probar de nuevo» lo mismo: es un cambio para mirar y aplicar
    expect(p.sola).toBeUndefined()
    expect((await aplicarTodo(x.deps)).recibo).toMatchObject({ pedidos: 1, aplicados: 1 })
    expect(Object.keys(foto(x.M()).archivos)).toEqual([p.after])
  }, 60_000)

  it('si el lugar de ahora choca con otro tema y nadie aceptó el «(2)», no se cambia solo', async () => {
    const { x, db } = await escena()
    const id = x.id(AFUERA)
    proponerMover(db, [{ fileId: id, rootId: x.rootId, from: AFUERA, to: 'Biblioteca/Otro.mp3' }]); sumadoAMano(db, { mover: [id] })
    db.exec("DELETE FROM propuestas WHERE tipo = 'papelera'")
    expect(moverAlDia(db, x.organizer.plan(REGLA, 'elegido', quietosPorPares(db)))).toBe(0)
    expect(paraAplicar(db, x.changes).find((p) => p.field === 'mover')!.after).toBe('Biblioteca/Otro.mp3')
  }, 60_000)

  it('la ventana lo pide al abrirse y cuando cambia su lista, y la app lo calcula en el hilo', () => {
    const leer = (f: string) => readFileSync(path.join(__dirname, '..', f), 'utf8')
    expect(leer('apps/paila/ui/src/ChangesBar.tsx')).toContain('window.paila.moverAlDia()')
    expect(leer('apps/paila/electron/ipc/aplicar.ts')).toMatch(/propuestas:mover-al-dia[\s\S]{0,300}await planes\(/)
  })
})
