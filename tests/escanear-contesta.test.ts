// Escanear a mano siempre contesta: sin cambios, el botón no movía nada en pantalla y parecía que no andaba (revisión del 27/12).
// Que el escaneo sepa si no había nada nuevo (`nada`) lo prueba tests/fecha-archivo.test.ts con archivos de verdad.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ScanStatus } from '@paila/shared/types'

const dichos = vi.hoisted(() => [] as [string, string][])
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (t: string, k: string) => { dichos.push([t, k]) }, avisarError: (e: Error) => { dichos.push([e.message, 'error']) } }))
const { escanear } = await import('../apps/paila/ui/src/escanear')

const oyen = new Set<(s: ScanStatus) => void>()
let contesta: () => Promise<string | null>
vi.stubGlobal('window', { paila: { scanStart: () => contesta(), onScanStatus: (f: (s: ScanStatus) => void) => { oyen.add(f); return () => { oyen.delete(f) } } } })
const llega = (o: Partial<ScanStatus>) => { for (const f of [...oyen]) f({ job: 'scan', running: false, outcome: 'ok', phase: 'Último escaneo: 3 archivos nuevos o modificados', finishedAt: Date.now() + 1, ...o } as ScanStatus) }
beforeEach(() => { dichos.length = 0; oyen.clear(); contesta = async () => null })

describe('escanear a mano dice cómo le fue', () => {
  it('sin nada nuevo lo dice, una sola vez, y deja de escuchar', async () => {
    await escanear()
    llega({ running: true, outcome: null, finishedAt: null })
    expect(dichos).toEqual([])
    llega({ nada: true }); llega({ nada: true })
    expect(dichos).toEqual([['No hay nada nuevo en tus carpetas.', 'info']])
    expect(oyen.size).toBe(0)
  })
  it('con cambios dice cuántos', async () => { await escanear(); llega({}); expect(dichos).toEqual([['Último escaneo: 3 archivos nuevos o modificados', 'info']]) })
  it('el final de un escaneo de antes, o de un análisis, no es la respuesta', async () => {
    await escanear(); llega({ finishedAt: 5, nada: true }); llega({ job: 'analysis' })
    expect(dichos).toEqual([])
  })
  it('detenido a mano no dice nada; si no pudo empezar, dice por qué y no queda esperando', async () => {
    await escanear(); llega({ outcome: 'stopped' })
    expect(dichos).toEqual([])
    contesta = async () => 'PAILA está moviendo archivos'
    await escanear()
    expect(dichos).toEqual([['PAILA está moviendo archivos', 'error']])
    expect(oyen.size).toBe(0)
  })
})
