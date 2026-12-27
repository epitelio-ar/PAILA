// Lo que la tira y la ventana de Aplicar hacen solas (los efectos de ChangesBar.tsx, que tests/barra-apretar.tsx no corre; ronda 2 de
// E208): el error del pedido se dice adentro de la ventana; al cerrarla mientras aplica, el foco va a la tira; «Listo» se va solo a los 12
// segundos si salió todo, y si algo no se pudo, se queda; abrir la ficha de un tema la corre; y el respaldo se pide solo de lo que se escribe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { armarRecibo } from '@paila/core/aplicar-recibo'
import type { HistoryEntry, JobState, PendingChange } from '@paila/shared/types'
import { aMano, boton, cerrar, dibujar, respirar } from './pantalla-viva'

const m = vi.hoisted(() => ({ job: null as unknown, cerrar: () => {}, tocarTira: () => {} }))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {} }))
vi.mock('../apps/paila/ui/src/jobs', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useJob: () => m.job, JobPanel: () => null }))
vi.mock('../apps/paila/ui/src/hooks/useFalta', () => ({ useFalta: () => null }))
// la X y Escape llaman a lo mismo: queda anotado, para cerrar como la persona
vi.mock('../apps/paila/ui/src/AplicarVentana', async (orig) => { const R = await orig<typeof import('../apps/paila/ui/src/AplicarVentana')>(); return { ...R, AplicarVentana: (p: Parameters<typeof R.AplicarVentana>[0]) => { m.cerrar = p.onCerrar; return R.AplicarVentana(p) } } })
// la tira de arriba, dibujada de verdad: queda anotado lo que hace tocarla
vi.mock('../apps/paila/ui/src/TiraCambios', async (orig) => { const R = await orig<typeof import('../apps/paila/ui/src/TiraCambios')>(); return { ...R, TiraCambios: (p: Parameters<typeof R.TiraCambios>[0]) => { const d = R.queDice(p); m.tocarTira = () => p.onAbrir(...d!.abre); return R.TiraCambios(p) } } })
const { default: ChangesBar, verCambios } = await import('../apps/paila/ui/src/ChangesBar')

const LISTA: PendingChange[] = [{ id: 7, fileId: 7, rel: 'A/7.mp3', field: 'title', before: 'a', after: 'b', huella: 'h7' }, { id: -3, fileId: 3, rel: 'A/3.mp3', field: 'papelera', before: 'A/3.mp3', after: 'x', huella: 'h3' }]
const MOVER: PendingChange = { id: -9, fileId: 9, rel: 'A/9.mp3', field: 'mover', before: 'A/9.mp3', after: 'B/9.mp3', huella: 'h9' }
const paila = { dismissJob: vi.fn(async () => { m.job = null }), backupPlan: vi.fn(async (_ids: number[]) => null), moverAlDia: vi.fn(async () => 0) }
const enfocado: string[] = [], body = { focus: () => {} }
const doc = { body, activeElement: body as unknown, contains: () => false, querySelectorAll: () => [], querySelector: (s: string) => ({ focus: () => { enfocado.push(s) } }) }
beforeEach(() => {
  vi.useFakeTimers(); m.job = null; enfocado.length = 0; for (const f of Object.values(paila)) f.mockClear()
  const g = globalThis as { window?: unknown; document?: unknown; localStorage?: unknown }
  g.window = Object.assign(new EventTarget(), { paila }); g.document = doc; g.localStorage = { getItem: () => null, setItem: () => {} }
})
afterEach(() => { cerrar(); vi.useRealTimers(); const g = globalThis as Record<string, unknown>; delete g.window; delete g.document; delete g.localStorage })

const pantalla = (onApply: () => Promise<never | string> = async () => 'x', pending = LISTA) => <ChangesBar pending={pending} ultimo={null} analyzing={false} onApply={onApply} onDiscard={() => {}} onUndo={async () => ''} />
const trabajo = (mas: Partial<JobState>) => ({ kind: 'apply', label: 'Aplicando', running: false, startedAt: 1, finishedAt: 2, done: 2, total: 2, errors: 0, problems: [], current: '', failed: false, cancelling: false, waiting: null, summary: null, ...mas }) as unknown as JobState
const terminado = (falla: boolean) => trabajo({ aplicar: { etapa: 'aplicando', borrar: false, tipos: [], recibo: armarRecibo([{ id: 1, fileId: 1, rel: 'a', field: 'title', resultado: 'aplicados' }, { id: 2, fileId: 2, rel: 'b', field: 'title', resultado: falla ? 'fallaron' : 'aplicados', motivo: 'algo' }], 1) } })

describe('la ventana de Aplicar, con sus efectos', () => {
  it('C7: si el pedido entero falla, la ventana lo dice adentro, con la lista; al volver a abrirla ya no está', async () => {
    const p = pantalla(async () => 'El disco no está conectado')
    await dibujar(p); m.tocarTira(); await dibujar(p)
    boton(/^Aplicar 2 cambios$/)!.apretar(); await respirar()
    const dice = await dibujar(p)
    expect(dice).toMatch(/Vas a aplicar 2 cambios.*No se pudo aplicar: El disco no está conectado\. Lo que está en esta lista no se hizo\./)
    verCambios()
    expect(await dibujar(p)).not.toContain('No se pudo aplicar')
  })
  it('C7: lo mismo si se cortó y la ventana se abre después: lo dice con el resumen del motor', async () => {
    m.job = trabajo({ failed: true, summary: 'disk I/O error' })
    await dibujar(pantalla()); verCambios()
    // abrir limpia el error de la vez anterior, pero el del motor sigue hasta que lo cierres
    expect(await dibujar(pantalla())).toContain('No se pudo aplicar: disk I/O error.')
  })
  it('al terminar, con el Historial demorado: «Deshacer» ya está, apagado, y se prende cuando se relee; si no se puede, se va y «Cerrar» queda', async () => {
    for (const canUndo of [true, false]) {
      const historial = aMano<never>(), con = (ultimo: HistoryEntry | null) => <ChangesBar pending={LISTA} ultimo={ultimo} analyzing={false} onApply={() => historial.p} onDiscard={() => {}} onUndo={async () => ''} />
      await dibujar(con(null)); m.tocarTira(); await dibujar(con(null))
      boton(/^Aplicar 2 cambios$/)!.apretar(); m.job = terminado(false); await dibujar(con(null))
      expect(boton(/^Cerrar$/)!.disabled).toBeFalsy(); expect(boton(/^Deshacer/)?.disabled).toBe(true)
      historial.listo({} as never); await respirar()
      await dibujar(con({ kind: 'aplicar', id: 1, at: new Date().toISOString(), summary: '2 cambios', canUndo, undone: false } as HistoryEntry))
      expect(boton(/^Cerrar$/)!.disabled).toBeFalsy(); const d = boton(/^Deshacer/)
      expect(d ? (d.disabled ? 'apagado' : 'prendido') : 'hueco').toBe(canUndo ? 'prendido' : 'hueco')
      cerrar(); m.job = null
    }
  })
  it('C9: al cerrarla mientras aplica, el foco va al botón de la tira (o al del pie de Arreglar)', async () => {
    m.job = trabajo({ running: true, aplicar: { etapa: 'aplicando', borrar: false, tipos: [{ tipo: 'datos', total: 2, hechos: 1, no: 0 }] } })
    const p = pantalla(); await dibujar(p); m.tocarTira(); await dibujar(p)
    expect(enfocado).toEqual([])
    m.cerrar(); await dibujar(p)
    expect(enfocado).toEqual(['.tira-cambios .tira-boton, .columna-pie .btn'])
  })
  it('«Listo» se va solo a los 12 segundos con la ventana cerrada; si algo no se pudo, espera a que lo mires', async () => {
    m.job = terminado(false); await dibujar(pantalla(undefined, []))
    vi.advanceTimersByTime(11_900); expect(paila.dismissJob).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200); expect(paila.dismissJob).toHaveBeenCalledWith('apply')
    cerrar(); paila.dismissJob.mockClear(); m.job = terminado(true); await dibujar(pantalla(undefined, []))
    vi.advanceTimersByTime(60_000); expect(paila.dismissJob).not.toHaveBeenCalled()
  })
  it('con la ventana abierta no se va, y abrir la ficha de un tema corre la ventana', async () => {
    m.job = terminado(false); const p = pantalla(undefined, []); await dibujar(p); m.tocarTira()
    expect(await dibujar(p)).toContain('Aplicado')
    vi.advanceTimersByTime(60_000); expect(paila.dismissJob).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('paila:ficha'))
    expect(await dibujar(p)).not.toContain('Aplicado')
  })
  it('el respaldo se pide al abrir y solo de lo que se escribe; y el lugar de lo que se mueve, si hay algo para mover', async () => {
    const p = pantalla(); await dibujar(p); expect(paila.backupPlan).not.toHaveBeenCalled()
    m.tocarTira(); await dibujar(p)
    expect(paila.backupPlan.mock.calls).toEqual([[[7]]])
    expect(paila.moverAlDia).not.toHaveBeenCalled()
    const q = pantalla(undefined, [...LISTA, MOVER]); await dibujar(q)
    expect(paila.moverAlDia).toHaveBeenCalledTimes(1)
    await dibujar(pantalla(undefined, [LISTA[0], MOVER])) // la papelera salió de la lista: se mira de nuevo
    expect(paila.moverAlDia).toHaveBeenCalledTimes(2)
  })
})
