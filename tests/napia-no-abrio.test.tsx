// E211: si NAPIA no se abre, se dice y se puede abrir de nuevo con la misma lista (los temas ya quedaron «pedido»: no hay que marcarlos otra
// vez). Y una lista que no se pudo escribir entera no pisa la anterior. Antes: nadie avisaba, y con el disco lleno quedaba una cortada.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { guardarLista } from '@paila/core/guardar-lista'
import { ponerIdioma } from '@paila/shared/idioma'

const h = vi.hoisted(() => ({ anda: true, lanzados: [] as string[][], items: [] as unknown[] }))
vi.mock('electron', () => ({ app: { isPackaged: true, getPath: () => '' } }))
vi.mock('node:child_process', async (orig) => {
  const real = await orig<typeof import('node:child_process')>()
  const spawn = (_c: string, args: string[]) => {
    h.lanzados.push(args)
    const p = Object.assign(new EventEmitter(), { unref: () => {} }), anda = h.anda
    setImmediate(() => (anda ? p.emit('spawn') : p.emit('error', Object.assign(new Error('spawn EPERM'), { code: 'EPERM' }))))
    return p
  }
  return { ...real, default: { ...real, spawn }, spawn }
})
// los avisos en pantalla, sin ventana: lo que ToastHost recuerda queda acá, y su efecto corre al dibujarlo
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), useState: () => [h.items, (v: (x: unknown[]) => unknown[]) => { h.items = v(h.items) }], useEffect: (f: () => void) => f() }))
const { abrirNapia } = await import('../apps/paila/electron/abrirnapia')
const { ToastHost, toast } = await import('../apps/paila/ui/src/toast')

describe('NAPIA no se abre', () => {
  beforeEach(() => { h.anda = true; h.lanzados = []; h.items = [] })
  afterEach(() => { ponerIdioma('es'); vi.useRealTimers() })

  it('falla diciendo por qué y que la lista quedó guardada; la próxima vez va con la misma lista, y una sola vez', async () => {
    h.anda = false
    await expect(abrirNapia(['C:/lista.csv', '--bajar'])).rejects.toThrow(/^NAPIA no se abrió: .+\. La lista quedó guardada\.$/)
    h.anda = true
    await abrirNapia() // «Abrir de nuevo», o «Ver NAPIA»
    await abrirNapia()
    expect(h.lanzados).toEqual([['--napia', 'C:/lista.csv', '--bajar'], ['--napia', 'C:/lista.csv', '--bajar'], ['--napia']])
  })

  it('si después se abre con otra lista, la que no llegó sigue esperando: no se pierde', async () => {
    h.anda = false
    await abrirNapia(['a.csv']).catch(() => {})
    h.anda = true
    await abrirNapia(['b.csv']); await abrirNapia(); await abrirNapia()
    expect(h.lanzados.slice(1)).toEqual([['--napia', 'b.csv'], ['--napia', 'a.csv'], ['--napia']])
  })

  it('sin lista, no habla de ninguna', async () => {
    h.anda = false
    await expect(abrirNapia()).rejects.toThrow(/^NAPIA no se abrió: [^.]+\.$/)
  })

  it('el aviso trae «Abrir de nuevo», en los dos idiomas; un error de otra cosa, no', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const traer = vi.fn(async () => {})
    ;(globalThis as { window?: unknown }).window = { paila: { traerNapia: traer } }
    h.anda = false
    renderToStaticMarkup(<ToastHost />)
    for (const l of ['es', 'en'] as const) {
      ponerIdioma(l); h.items = []
      const e = await abrirNapia(['x.csv']).then(() => '', (x: Error) => x.message)
      toast(e, 'error')
      const html = renderToStaticMarkup(<ToastHost />)
      expect(html).toContain(l === 'es' ? 'Abrir de nuevo</button>' : 'Open again</button>')
      ;(h.items[0] as { boton: { hacer: () => void } }).boton.hacer()
    }
    expect(traer).toHaveBeenCalledTimes(2)
    h.items = []; toast('No hay lugar en el disco', 'error')
    expect(renderToStaticMarkup(<ToastHost />)).not.toContain('<button')
  })
})

describe('guardar una lista', () => {
  let dir: string
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-lista-')) })
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('con el disco lleno a mitad, la anterior queda entera y no sobra ningún archivo', () => {
    const f = path.join(dir, 'lista.csv')
    guardarLista(f, 'la de antes, entera')
    const escribir = fs.writeFileSync.bind(fs)
    vi.spyOn(fs, 'writeFileSync').mockImplementation((a, t) => { escribir(a as string, String(t).slice(0, 5)); throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) })
    expect(() => guardarLista(f, 'la nueva, que no entra')).toThrow(/No se guardó la lista/)
    vi.restoreAllMocks()
    expect(fs.readFileSync(f, 'utf8')).toBe('la de antes, entera')
    expect(fs.readdirSync(dir)).toEqual(['lista.csv'])
    guardarLista(f, 'la nueva')
    expect(fs.readFileSync(f, 'utf8')).toBe('la nueva')
    expect(fs.readdirSync(dir)).toEqual(['lista.csv'])
  })

  it('la carpeta de NAPIA se crea; la que elegiste vos, si no está, no se inventa', () => {
    guardarLista(path.join(dir, 'napia', 'a.csv'), 'x', { carpeta: true })
    expect(fs.readFileSync(path.join(dir, 'napia', 'a.csv'), 'utf8')).toBe('x')
    expect(() => guardarLista(path.join(dir, 'no-esta', 'a.csv'), 'x')).toThrow(/Esa carpeta no está/)
    expect(fs.existsSync(path.join(dir, 'no-esta'))).toBe(false)
  })
})
