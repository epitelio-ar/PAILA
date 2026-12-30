// Ayuda de tests: un DOM mínimo, lo justo para que React de verdad monte, redibuje y desmonte una pantalla sin navegador
// (tests/vista-previa-una-vez.test.tsx, tests/bandeja-ventana.test.tsx). Para mirar qué se vuelve a armar y qué sigue siendo lo mismo.

/** Un nodo con lo mínimo que React le pide a la página. */
export class Nodo {
  childNodes: Nodo[] = []; parentNode: Nodo | null = null; style: Record<string, unknown> = { setProperty() { /* nada */ } }; attrs: Record<string, string> = {}
  namespaceURI = 'http://www.w3.org/1999/xhtml'; ownerDocument!: Nodo; nodeValue = ''; private txt = ''
  constructor(public nodeType: number, public nodeName: string) {}
  get tagName() { return this.nodeName }
  get options() { return this.childNodes } // las de un <select>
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
  closest() { return null }
}
export function pagina() {
  const doc = new Nodo(9, '#document') as Nodo & Record<string, unknown>
  const crear = (tipo: number, nombre: string) => { const x = new Nodo(tipo, nombre); x.ownerDocument = doc; return x }
  doc.createElement = (t: string) => crear(1, t.toUpperCase())
  doc.createElementNS = (_: string, t: string) => crear(1, t)
  doc.createTextNode = (t: string) => { const x = crear(3, '#text'); x.nodeValue = t; return x }
  doc.createComment = () => crear(8, '#comment')
  doc.documentElement = crear(1, 'HTML'); doc.body = crear(1, 'BODY'); doc.activeElement = doc.body
  return doc
}
/** La ventana que React y las pantallas miran, con lo que contesta el programa en `paila`. */
export const ventanaDe = (doc: Nodo, paila: Record<string, unknown>) => Object.assign(Object.create(null), { document: doc, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ }, dispatchEvent: () => true, HTMLIFrameElement: class {}, paila, getSelection: () => null, matchMedia: () => ({ matches: false, addEventListener() { /* nada */ }, removeEventListener() { /* nada */ } }) }) as Record<string, unknown>
/** Todos los nodos de adentro, en orden. */
export const nodos = (n: Nodo): Nodo[] => n.childNodes.flatMap((c) => [c, ...nodos(c)])
/** Aprieta un botón (o una casilla: `target`, cómo queda) como lo haría React: llama a lo que ese dibujo le puso. */
export function apretar(n: Nodo | undefined, que: 'onClick' | 'onChange' = 'onClick', target: object = {}) {
  const props = n && (n as unknown as Record<string, Record<string, unknown>>)[Object.keys(n).find((k) => k.startsWith('__reactProps'))!]
  if (!props?.[que] || props.disabled) throw new Error(`no se puede apretar «${n?.textContent}»`)
  return (props[que] as (e: unknown) => unknown)({ stopPropagation() { /* nada */ }, preventDefault() { /* nada */ }, target, currentTarget: n })
}
