// E206: «Mejorar calidad» (WantedList.tsx) dibujada de verdad, sin ventana. El autor: «siento que no me permite ir moviendo y no se
// actualizó desde que empecé a mejorarlos; pareciese que repite la lista». Abría en «Todos los estados», con los ya cambiados adentro, y no se
// enteraba de que se había aplicado algo. Cómo se dibuja: tests/pantalla-viva.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InboxWatchState, WantedItem, WantedStatus } from '@paila/shared/types'
import { aMano, alEmpezar, cerrar, dibujar as dibujarA, respirar } from './pantalla-viva'

// las partes que tienen su propio recuerdo no hacen falta acá
vi.mock('../apps/paila/ui/src/ExportarLista', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/NotaDesde', () => ({ NotaDesdeAjuste: () => null, EscalaNotas: () => null }))
const avisos = vi.hoisted(() => [] as string[])
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (t: string) => { avisos.push(t) } }))
vi.mock('../apps/paila/ui/src/ficha', () => ({ TemaFicha: (p: { children: unknown }) => p.children }))
const { WantedList } = await import('../apps/paila/ui/src/WantedList')

const tema = (id: number, status: WantedStatus, mas: Partial<WantedItem> = {}): WantedItem => ({ key: `f${id}`, fileId: id, rel: `A/${id}.mp3`, refRel: null, artist: 'Artista', title: `Tema ${id}`, album: null, duration: 200, ext: 'mp3',
  grade: 'D', effKbps: 128, quality: 'MP3 128 kbps', want: 'FLAC', reasons: ['nota'], status, note: '', arrivedPath: null, requests: [], ...mas })
const falta = (id: number, status: WantedStatus) => tema(id, status, { key: `w${id}`, fileId: null, rel: null, reasons: ['falta_disco'] })

let lista: WantedItem[], pedidos: number, alBandeja: (s: InboxWatchState) => void
const ventana = new EventTarget()
const dibujar = () => dibujarA(<WantedList />)

/** El desplegable del estado de un tema, como está dibujado ahora: qué muestra, y elegir otro. */
function estadoDe(id: number): { value: string; elegir: (s: WantedStatus) => void } {
  alEmpezar()
  type E = { key?: string; type?: unknown; props?: Record<string, unknown> }
  const buscar = (x: unknown, es: (e: E) => boolean): E | null => {
    if (Array.isArray(x)) { for (const h of x) { const r = buscar(h, es); if (r) return r } return null }
    const e = x as E | null
    return !e || typeof e !== 'object' || !e.props ? null : es(e) ? e : buscar(e.props.children, es)
  }
  const fila = buscar(WantedList(), (e) => e.key === `f${id}`), s = buscar(fila, (e) => e.type === 'select')!.props!
  return { value: String(s.value), elegir: (v) => (s.onChange as (e: unknown) => void)({ target: { value: v } }) }
}
beforeEach(() => {
  vi.useFakeTimers()
  pedidos = 0
  lista = [tema(1, 'llego'), tema(2, 'pendiente'), tema(3, 'pedido'), tema(4, 'pedido', { noSeManda: true }), tema(5, 'reemplazado', { reasons: [] }), tema(6, 'reemplazado', { reasons: [] }), tema(7, 'ignorar'),
    falta(8, 'pedido'), falta(9, 'llego'), falta(10, 'reemplazado')]
  const nada = () => () => {}
  const paila = { playlists: async () => [], wantedCriteria: async () => ({ fakes: true, rekordbox: false }), notaDesde: async () => 'D', onWantedLimpios: nada,
    wanted: async () => { pedidos++; return lista }, onInboxUpdate: (f: typeof alBandeja) => { alBandeja = f; return () => {} } }
  ;(globalThis as { window?: unknown }).window = Object.assign(ventana, { paila })
})
afterEach(() => { cerrar(); vi.useRealTimers() })

describe('«Mejorar calidad»: lo que falta mejorar, y se mueve', () => {
  it('abre en lo que falta mejorar: los ya cambiados no están en la lista ni en su número, y dice cuántos van', async () => {
    const t = await dibujar()
    expect(['Tema 2', 'Tema 3', 'Tema 4'].every((x) => t.includes(x))).toBe(true)
    expect(t).not.toMatch(/Tema [1567]\b/)
    expect(t).toMatch(/^.*?Por mejorar \(3\)/)
    expect(t).toContain('Todos los estados (7)') // sigue estando, al final
    expect(t).toContain('Ya cambiaste 2 temas. ')
    expect(t).toContain('1 llegó y no está aplicado.')
  })

  it('lo que dice al lado de «Bajar con NAPIA» es lo que se le manda', async () => {
    expect(await dibujar()).toContain('A NAPIA van 2 de 3')
  })

  it('«Anotados para conseguir» no cuenta los que ya llegaron ni los ya reemplazados', async () => {
    expect(await dibujar()).toContain('Anotados para conseguir (1)')
  })

  it('se pone al día sola después de aplicar o deshacer', async () => {
    await dibujar()
    const antes = pedidos
    vi.advanceTimersByTime(5000)
    lista = lista.map((i) => (i.fileId === 3 ? { ...i, status: 'reemplazado' as const } : i))
    ventana.dispatchEvent(new Event('paila:cambios'))
    vi.advanceTimersByTime(5000)
    const t = await dibujar()
    expect(pedidos).toBe(antes + 1)
    expect(t).toMatch(/Por mejorar \(2\)/)
  })

  it('cambiar un estado se ve al toque, sin pedir la lista entera de nuevo', async () => {
    await dibujar()
    const antes = pedidos, guardar = aMano<void>(), mandados: unknown[] = []
    ;(window.paila as unknown as Record<string, unknown>).setWantedStatus = (k: string, s: string) => { mandados.push([k, s]); return guardar.p }
    estadoDe(3).elegir('ignorar')
    expect(mandados).toEqual([['f3', 'ignorar']])
    expect(await dibujar()).toMatch(/Por mejorar \(2\)/) // todavía se está guardando
    guardar.listo(); await respirar()
    expect(await dibujar()).toMatch(/Por mejorar \(2\)/)
    expect(pedidos).toBe(antes)
  })

  it('si no se pudo guardar el estado, lo dice y la lista vuelve a lo que es', async () => {
    await dibujar()
    ;(window.paila as unknown as Record<string, unknown>).setWantedStatus = async () => { throw new Error('la base está ocupada') }
    estadoDe(3).elegir('ignorar'); await respirar()
    expect(avisos).toContain('la base está ocupada')
    expect(await dibujar()).toMatch(/Por mejorar \(3\)/)
  })

  it('una lista que se había pedido antes de cambiar el estado no lo pisa', async () => {
    await dibujar()
    const vieja = aMano<WantedItem[]>(), foto = lista
    ;(window.paila as unknown as Record<string, unknown>).wanted = () => vieja.p
    ventana.dispatchEvent(new Event('paila:cambios')); vi.advanceTimersByTime(5000) // la está pidiendo
    ;(window.paila as unknown as Record<string, unknown>).wanted = async () => { pedidos++; return lista }
    ;(window.paila as unknown as Record<string, unknown>).setWantedStatus = async () => { lista = lista.map((i) => (i.fileId === 3 ? { ...i, status: 'ignorar' as const } : i)) }
    const antes = pedidos
    estadoDe(3).elegir('ignorar'); await respirar()
    vieja.listo(foto); await respirar()
    expect(await dibujar()).toMatch(/Por mejorar \(2\)/)
    expect(pedidos).toBe(antes + 1) // y se pidió de nuevo, por lo demás que traía
  })

  it('algo que se aplica apenas entrás también la pone al día; el aviso de cambiar de pantalla no la pide dos veces', async () => {
    await dibujar()
    const antes = pedidos
    ventana.dispatchEvent(new CustomEvent('paila:cambios', { detail: 'pasar' }))
    vi.advanceTimersByTime(5000); await respirar()
    expect(pedidos).toBe(antes)
    // la pantalla recién abierta: el Aplicar termina antes del segundo y medio
    cerrar()
    await dibujar()
    lista = lista.map((i) => (i.fileId === 3 ? { ...i, status: 'reemplazado' as const } : i))
    ventana.dispatchEvent(new Event('paila:cambios')); vi.advanceTimersByTime(5000)
    expect(await dibujar()).toMatch(/Por mejorar \(2\)/)
  })

  it('de dos pedidos en camino vale el último, conteste cuando conteste', async () => {
    await dibujar()
    const vieja = aMano<WantedItem[]>(), nueva = aMano<WantedItem[]>(), cola = [vieja, nueva], foto = lista
    ;(window.paila as unknown as Record<string, unknown>).wanted = () => cola.shift()!.p
    for (let k = 0; k < 2; k++) { ventana.dispatchEvent(new Event('paila:cambios')); vi.advanceTimersByTime(5000) }
    expect(cola).toHaveLength(0)
    nueva.listo(foto.map((i) => (i.fileId === 3 ? { ...i, status: 'reemplazado' as const } : i))); await respirar()
    vieja.listo(foto); await respirar()
    expect(await dibujar()).toMatch(/Por mejorar \(2\)/)
  })

  it('y cuando la Bandeja termina de revisar archivos: muchos avisos juntos son un solo pedido', async () => {
    await dibujar()
    const antes = pedidos
    for (let k = 1; k <= 20; k++) alBandeja({ processed: k, autoHechos: 0 } as InboxWatchState)
    vi.advanceTimersByTime(5000); await respirar()
    expect(pedidos).toBe(antes + 1)
    // un aviso de «estoy mirando tal archivo», sin haber terminado ninguno, no pide nada
    alBandeja({ processed: 20, autoHechos: 0, current: 'x.mp3' } as InboxWatchState)
    vi.advanceTimersByTime(5000); await respirar()
    expect(pedidos).toBe(antes + 1)
  })
})
