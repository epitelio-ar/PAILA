// La vista previa de «Pasar a tu Música» y la de «Apartar» se piden una sola vez, aunque la pantalla de atrás se redibuje. Tropiezo de
// El autor con la 1.1.9 (19/12/2026): al pasar 498 temas de la Bandeja, la ventana pidió la vista previa 396 veces en 5 minutos y se trabó.
// Va con React de verdad sobre un DOM mínimo (lo justo para montar y redibujar), sin reloj.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InboxAddPlan, InboxPlan } from '@paila/shared/types'

/** Un nodo con lo mínimo que React le pide a la página. */
class Nodo {
  childNodes: Nodo[] = []; parentNode: Nodo | null = null; style: Record<string, unknown> = { setProperty() { /* nada */ } }; attrs: Record<string, string> = {}
  namespaceURI = 'http://www.w3.org/1999/xhtml'; ownerDocument!: Nodo; nodeValue = ''; private txt = ''
  constructor(public nodeType: number, public nodeName: string) {}
  get tagName() { return this.nodeName }
  get firstChild() { return this.childNodes[0] ?? null }
  get lastChild(): Nodo | null { return this.childNodes.at(-1) ?? null }
  get nextSibling(): Nodo | null { const h = this.parentNode?.childNodes; return h?.[h.indexOf(this) + 1] ?? null }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue : this.txt + this.childNodes.map((c) => c.textContent).join('') }
  set textContent(v: string) { this.childNodes = []; if (this.nodeType === 3) this.nodeValue = v; else this.txt = v }
  appendChild(c: Nodo) { return this.insertBefore(c, null) }
  insertBefore(c: Nodo, r: Nodo | null) { c.parentNode?.removeChild(c); const i = r ? this.childNodes.indexOf(r) : -1; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, c); c.parentNode = this; return c }
  removeChild(c: Nodo) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c }
  setAttribute(k: string, v: string) { this.attrs[k] = v }
  removeAttribute(k: string) { delete this.attrs[k] }
  getAttribute(k: string) { return this.attrs[k] ?? null }
  hasAttribute(k: string) { return k in this.attrs }
  contains() { return false }
  querySelector() { return null }
  querySelectorAll() { return [] }
  addEventListener() { /* nada */ }
  removeEventListener() { /* nada */ }
  focus() { /* nada */ }
}
function pagina() {
  const doc = new Nodo(9, '#document') as Nodo & Record<string, unknown>
  const crear = (tipo: number, nombre: string) => { const x = new Nodo(tipo, nombre); x.ownerDocument = doc; return x }
  doc.createElement = (t: string) => crear(1, t.toUpperCase())
  doc.createElementNS = (_: string, t: string) => crear(1, t)
  doc.createTextNode = (t: string) => { const x = crear(3, '#text'); x.nodeValue = t; return x }
  doc.createComment = () => crear(8, '#comment')
  doc.documentElement = crear(1, 'HTML'); doc.body = crear(1, 'BODY'); doc.activeElement = doc.body
  return doc
}

const addPlan: InboxAddPlan = { root: 'C:/Musica', folder: 'Recibidos', items: [{ path: 'C:/b/a.flac', name: 'a.flac', rel: 'Recibidos/a.flac', artist: 'Uno', title: 'Tema', disco: 'El disco', decision: 'falta', why: '' }] } as unknown as InboxAddPlan
const plan = { reject: [{ path: 'C:/b/z.mp3', name: 'z.mp3', reason: 'no mejora' }], replace: [], rekordbox: 0 } as unknown as InboxPlan
const inboxAddPlan = vi.fn(async () => addPlan)
const inboxPlan = vi.fn(async () => plan)
let doc: ReturnType<typeof pagina>

beforeAll(() => {
  doc = pagina()
  const ventana = Object.assign(Object.create(null), { document: doc, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ }, HTMLIFrameElement: class {}, paila: { inboxAddPlan, inboxPlan }, getSelection: () => null, matchMedia: () => ({ matches: false, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ } }) })
  vi.stubGlobal('window', ventana); vi.stubGlobal('document', doc); vi.stubGlobal('HTMLElement', Nodo); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => { inboxAddPlan.mockClear(); inboxPlan.mockClear() })

/** Monta la ventana y la redibuja `veces` con funciones nuevas, como hace la Bandeja con cada archivo que llega. */
async function redibujar(cual: 'InboxAddModal' | 'InboxPlanModal', veces: number) {
  const { act, createElement } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const Ventana = (await import('../apps/paila/ui/src/InboxPlan'))[cual]
  const caja = (doc.createElement as (t: string) => Nodo)('div')
  const raiz = createRoot(caja as unknown as HTMLElement)
  const cerro = vi.fn()
  for (let i = 0; i <= veces; i++) await act(async () => { raiz.render(createElement(Ventana, { onClose: () => cerro(i), onDone: () => { /* nada */ } })) })
  const texto = caja.textContent + (doc.body as Nodo).textContent
  await act(async () => { raiz.unmount() })
  return { texto, cerro }
}

describe('la vista previa de la Bandeja se pide una sola vez', () => {
  it('«Pasar a tu Música»: 20 redibujos de la pantalla de atrás, un solo pedido', async () => {
    const { texto } = await redibujar('InboxAddModal', 20)
    expect(texto).toContain('Uno - Tema')
    expect(inboxAddPlan).toHaveBeenCalledTimes(1)
  })
  it('«Apartar los que no sirven»: igual', async () => {
    const { texto } = await redibujar('InboxPlanModal', 20)
    expect(texto).toContain('z.mp3')
    expect(inboxPlan).toHaveBeenCalledTimes(1)
  })
  it('si la vista previa no se puede armar, se cierra una vez y con el `onClose` de ahora', async () => {
    let falla!: (e: Error) => void
    inboxAddPlan.mockImplementationOnce(() => new Promise((_, no) => { falla = no }))
    const { act, createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { InboxAddModal } = await import('../apps/paila/ui/src/InboxPlan')
    const raiz = createRoot((doc.createElement as (t: string) => Nodo)('div') as unknown as HTMLElement)
    const cerro = vi.fn()
    for (const i of [1, 2]) await act(async () => { raiz.render(createElement(InboxAddModal, { onClose: () => cerro(i), onDone: () => { /* nada */ } })) })
    await act(async () => { falla(new Error('no se pudo')) })
    expect(cerro.mock.calls).toEqual([[2]])
    await act(async () => { raiz.unmount() })
  })
})

describe('toda la clase, en las dos apps', () => {
  it('ningún efecto que le pide algo al programa depende de una función `on…` que le pasan de afuera', () => {
    const raiz = path.join(__dirname, '..'), malos: string[] = []
    const archivos = ['apps/paila/ui/src', 'apps/napia/ui/src', 'packages/diseno'].flatMap((d) => (fs.readdirSync(path.join(raiz, d), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('node_modules')).map((f) => `${d}/${f}`))
    for (const f of archivos) {
      const s = fs.readFileSync(path.join(raiz, f), 'utf8')
      for (const m of s.matchAll(/\buse(?:Layout)?Effect\(/g)) {
        let i = m.index + m[0].length, hondo = 1
        while (hondo && i < s.length) { if (s[i] === '(') hondo++; else if (s[i] === ')') hondo--; i++ }
        const cuerpo = s.slice(m.index, i), deps = cuerpo.match(/,\s*\[([^[\]]*)\]\s*\)$/)?.[1] ?? ''
        if (/\bon[A-Z]\w*/.test(deps) && /window\.(paila|napia)\./.test(cuerpo)) malos.push(`${f}:${s.slice(0, m.index).split('\n').length} [${deps.trim()}]`)
      }
    }
    expect(archivos.length).toBeGreaterThan(200)
    expect(malos).toEqual([])
  })
})
