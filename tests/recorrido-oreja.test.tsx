// El recorrido de la oreja (ui/src/Recorrido.tsx): nunca arranca solo, el Inicio lo ofrece, y cambia de pantalla solo con un clic que
// dice adónde va. Y dos cosas del marco: el buscador, fuera de Temas, busca en toda tu música; y una ventana confirma con un solo «no».
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) })
vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 1366, innerHeight: 768 }))
vi.stubGlobal('document', { querySelector: () => null, querySelectorAll: () => [] })
const { default: Recorrido, OfrecerRecorrido, pedirRecorrido, verRecorrido } = await import('../apps/paila/ui/src/Recorrido')
afterEach(() => { cerrar(); ponerIdioma('es'); guardado.clear() })

describe('el recorrido', () => {
  it('pedido la primera vez, no arranca solo: el Inicio lo ofrece hasta que se contesta', async () => {
    pedirRecorrido()
    vi.useFakeTimers()
    let fue = 0
    expect(await dibujar(<Recorrido page="home" onPage={() => { fue++ }} />)).toBe('')
    vi.advanceTimersByTime(10_000); vi.useRealTimers(); await respirar()
    expect([fue, boton(/Siguiente|Seguir/)]).toEqual([0, undefined])
    cerrar(); expect(await dibujar(<OfrecerRecorrido />)).toMatch(/Te muestro PAILA en 8 pasos.*Ver el recorrido.*No, gracias/)
    void boton(/^Ver el recorrido$/)!.apretar()
    cerrar(); expect(await dibujar(<OfrecerRecorrido />)).toBe('')
  })
  it('sin haberlo pedido no se ofrece', async () => { expect(await dibujar(<OfrecerRecorrido />)).toBe('') })
  it('cambia de pantalla solo con el botón que dice adónde va', async () => {
    const fue: string[] = []
    const r = <Recorrido page="home" onPage={(p) => fue.push(p)} />
    await dibujar(r); verRecorrido(); await dibujar(r)
    expect(fue).toEqual([]) // ya estaba en el Inicio
    window.dispatchEvent(Object.assign(new Event('keydown'), { key: 'ArrowRight' }))
    expect(await dibujar(r)).toMatch(/1 de 8/); expect(fue).toEqual([])
    void boton(/^Seguir en /)!.apretar()
    expect(fue).toEqual(['library'])
  })
})

it('el buscador: fuera de Temas no dice el filtro ni la playlist que quedó puesta, y al escribir los saca', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/App.tsx'), 'utf8')
  expect(app).toMatch(/const enTemas = page === 'library'\n\s*const donde = !enTemas \? null : dondeBusca/)
  expect(app).toMatch(/query=\{enTemas \? query : ''\}[^\n]*onQuery=\{\(q\) => \{ if \(!enTemas\) showLibrary\('musica'\); setQuery\(q\) \}\}/)
})

it('al pie de una ventana, mientras se confirma, queda un solo «no»', () => {
  expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/styles/ventana.css'), 'utf8')).toContain('.modal-pie:has(> .confirmar) > .btn { display: none; }')
})
