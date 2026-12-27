// "Deshacer lo último" de la barra de arriba (punto 1 real, 24/10/2026): después de mandar 1.039 duplicados a la papelera seguía
// diciendo "Deshacer lo último (2 cambios)" por una tapa de ayer. Ahora es lo último del Historial, de cualquier tipo, y dice
// qué deshace y cuándo (apps/paila/ui/src/ChangesBar.tsx, hooks/useChanges.ts).
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { HistoryEntry } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import { claveDe, cuando, fallasDeLoUltimo, ofrecerDeshacer, puedeDeshacer } from '../apps/paila/ui/src/ChangesBar'
import { comoDeshacer } from '../apps/paila/ui/src/History'
import { loUltimoDe } from '../apps/paila/ui/src/loUltimo'

const ROOT = path.join(__dirname, '..')
const entrada = (e: Partial<HistoryEntry>): HistoryEntry => ({ kind: 'tags', id: 7, at: '2026-10-23T18:05:00', files: 2, summary: 'Se cambió la tapa de 2 temas', undone: false, canUndo: true, whyNot: null, ...e } as HistoryEntry)
afterAll(() => ponerIdioma('es'))

describe('Deshacer lo último', () => {
  it('sale de lo último del Historial (cualquier tipo), no de la última tanda de tags', () => {
    const hook = fs.readFileSync(path.join(ROOT, 'apps/paila/ui/src/hooks/useChanges.ts'), 'utf8')
    expect(hook).toContain('window.paila.history()')
    expect(hook).not.toContain('changeBatches')
    // lo que va a la papelera (los duplicados) también lo pone al día
    expect(hook).toContain("'paila:papelera'")
    expect(fs.readFileSync(path.join(ROOT, 'apps/paila/ui/src/App.tsx'), 'utf8')).toContain('window.paila.historyUndo(e.kind, e.id)')
    // el cuándo va aparte del resumen, y ahí entra todo: se lee en un cuadro, no en un renglón que se corta
    expect(fs.readFileSync(path.join(ROOT, 'apps/paila/ui/src/TiraCambios.tsx'), 'utf8')).toContain('<p><Rico texto={B.ultimo(ultimo.que)} /> <span className="muted small">{ultimo.cuando}</span></p>')
  })

  it('dice cuándo fue: hoy, ayer o el día, en los dos idiomas', () => {
    const ahora = new Date('2026-10-24T12:00:00')
    ponerIdioma('es')
    expect(cuando('2026-10-24T10:42:00', ahora)).toBe('hoy a las 10:42')
    expect(cuando('2026-10-23T18:05:00', ahora)).toBe('ayer a las 18:05')
    expect(cuando('2026-10-20T09:30:00', ahora)).toBe('el 20/10 a las 09:30')
    ponerIdioma('en')
    expect(cuando('2026-10-23T18:05:00', ahora)).toMatch(/^yesterday at 6:05\sPM$/)
    expect(cuando('2026-10-20T09:30:00', ahora)).toMatch(/^on 10\/20 at 9:30\sAM$/)
    ponerIdioma('es')
  })

  it('se ofrece solo si lo último se puede deshacer y no se ocultó', () => {
    expect(puedeDeshacer(null, null)).toBe(false)
    expect(puedeDeshacer(entrada({}), null)).toBe(true)
    expect(puedeDeshacer(entrada({ undone: true }), null)).toBe(false)
    // vaciar la papelera no se deshace: el cartel no ofrece algo más viejo
    expect(puedeDeshacer(entrada({ kind: 'vaciado' as HistoryEntry['kind'], canUndo: false }), null)).toBe(false)
    expect(puedeDeshacer(entrada({}), claveDe(entrada({})))).toBe(false)
    expect(puedeDeshacer(entrada({ id: 8 }), claveDe(entrada({})))).toBe(true) // ocultar una tanda no oculta la próxima
    // con cambios pendientes no se ofrece: se confundía con descartar lo propuesto (prueba de la persona 1, 31/10)
    expect(puedeDeshacer(entrada({}), null, 5)).toBe(false)
  })

  it('con algo elegido para aplicar, «Deshacer…» pregunta qué (primero descartar); lo que Ordenar armó sola no lo tapa', () => {
    expect(ofrecerDeshacer(entrada({}), null, 0)).toBe('suelto')
    expect(ofrecerDeshacer(entrada({}), null, 3)).toBe('menu')
    expect(ofrecerDeshacer(entrada({}), null, 0, 2)).toBe(null) // solo los que no se pudieron aplicar: su «Sacarlos» se confundiría
    expect(ofrecerDeshacer(entrada({ undone: true }), null, 3)).toBe(null)
    expect(ofrecerDeshacer(entrada({}), claveDe(entrada({})), 3)).toBe(null) // oculto: sigue en el Historial
  })

  it('una falla de antes no tapa el Deshacer de lo recién aplicado; una de ese mismo Aplicar, sí', () => {
    const recien = entrada({ kind: 'aplicar', id: 8 }), ofrece = (e: HistoryEntry, limpio: number | null) => ofrecerDeshacer(e, null, 0, fallasDeLoUltimo(e, limpio, 2))
    expect(ofrece(recien, 8)).toBe('suelto') // salió entero: las 2 que no se pudieron son de antes
    expect(ofrece(recien, null)).toBe(null) // ese dejó algo sin hacer, o no se lo vio terminar
    expect(ofrece(recien, 7)).toBe(null)
  })

  it('después de aplicar con «Borrar definitivo» se ofrece deshacer ese Aplicar; si vaciaste a mano, nada más viejo (D229)', () => {
    const vaciado = entrada({ kind: 'vaciado', id: 900, canUndo: false }), otro = entrada({ kind: 'aplicar', id: 7 }), aplicar = entrada({ kind: 'aplicar', id: 8, borrados: 1 })
    // lo borró ese mismo Aplicar: el renglón de arriba es suyo y no lo tapa
    expect(loUltimoDe([vaciado, aplicar, otro], 8)).toBe(aplicar)
    expect(puedeDeshacer(loUltimoDe([vaciado, aplicar, otro], 8), null)).toBe(true)
    // se vació a mano (nadie borró al aplicar, o fue otro Aplicar, más viejo): lo último es eso
    expect(loUltimoDe([vaciado, aplicar, otro], null)).toBe(vaciado)
    expect(loUltimoDe([vaciado, aplicar, otro], 7)).toBe(vaciado)
    // borró al aplicar y DESPUÉS vació a mano: hay dos vaciados arriba, y tampoco se ofrece
    expect(loUltimoDe([entrada({ kind: 'vaciado', id: 901, canUndo: false }), vaciado, aplicar], 8)?.id).toBe(901)
    // el Aplicar solo borró: no hay nada que deshacer y no se ofrece
    expect(puedeDeshacer(loUltimoDe([vaciado, entrada({ kind: 'aplicar', id: 8, canUndo: false })], 8), null)).toBe(false)
    expect(loUltimoDe([otro, vaciado], 8)).toBe(otro)
    expect(loUltimoDe([], 8)).toBe(null)
    // quién borró lo sabe el que aplica, y lo anota antes de volver a leer el Historial
    const hook = fs.readFileSync(path.join(ROOT, 'apps/paila/ui/src/hooks/useChanges.ts'), 'utf8')
    expect(hook.indexOf('borro.current = a.batchId')).toBeGreaterThan(0)
    expect(hook.indexOf('borro.current = a.batchId')).toBeLessThan(hook.indexOf('Promise.all([loadChanges(), afterApply()])'))
  })

  it('la papelera se restaura; los tags se deshacen (lo mismo que en el Historial)', () => {
    ponerIdioma('es')
    expect(comoDeshacer(entrada({ kind: 'papelera', summary: 'Se mandaron 1.039 temas a la papelera' }))).toMatchObject({ boton: 'Restaurar', restaura: true })
    expect(comoDeshacer(entrada({}))).toMatchObject({ boton: 'Deshacer', restaura: false })
  })
})
