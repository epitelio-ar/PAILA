// Un doble clic en una fila vale por la que se tocó primero, se mueva lo que se mueva (packages/diseno/src/dobleToque.ts): hacías doble
// clic en un tema y sonaba el de al lado (26/12). Con una pantalla de mentira: filas que se corren entre un toque y el otro. En la app de
// verdad, con el mouse de Chromium: scripts/probar-doble-clic-app.ts.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { alDobleClic, cuidarDobleToque, DEJA_DOBLE } from '../packages/diseno/src/dobleToque'

/** Un elemento de mentira: etiqueta, quién lo contiene, sus marcas, si sigue en la pantalla, y qué hace con un clic y un doble clic. */
class Pieza {
  viva = true
  al: Record<string, () => void> = {}
  constructor(readonly tag: string, readonly parentElement: Pieza | null = null, readonly marcas: object = {}) {}
  get isConnected(): boolean { return this.viva && (this.parentElement?.isConnected ?? true) }
  hasAttribute(m: string) { return m in this.marcas }
  contains(x: Pieza | null): boolean { return !!x && (x === this || this.contains(x.parentElement)) }
  closest(sel: string): Pieza | null {
    if (sel.split(',').some((s) => s.trim() === this.tag || (s.trim().startsWith('[data-') && this.hasAttribute(s.trim().slice(1, -1))))) return this
    return this.parentElement?.closest(sel) ?? null
  }
  /** Como el navegador: sube desde lo tocado por todo lo que lo contiene. */
  dispatchEvent(e: Event) { for (let p: Pieza | null = this; p; p = p.parentElement) p.al[e.type]?.(); return true }
}

const oyentes = new Map<string, (e: Event) => void>()
const ventana = { addEventListener: (n: string, f: (e: Event) => void) => oyentes.set(n, f), removeEventListener: (n: string) => oyentes.delete(n) } as unknown as EventTarget
/** Un toque de verdad en `el`: `n` es el número de clic seguido (2 = el segundo de un doble clic). En una barra de desplazamiento solo llega que se apretó. */
function tocar(el: Pieza, n: number, enBarra = false) {
  for (const type of enBarra ? ['mousedown'] : ['mousedown', 'mouseup', 'click', ...(n === 2 ? ['dblclick'] : [])]) {
    let llega = true
    oyentes.get(type)?.({ type, target: el, isTrusted: true, button: 0, detail: n, preventDefault() {}, stopImmediatePropagation() { llega = false } } as unknown as Event)
    if (llega) el.dispatchEvent({ type } as Event)
  }
}

let paso: string[] = []
const lista = new Pieza('div')
const fila = (nombre: string) => {
  const doble = alDobleClic(() => paso.push(`suena ${nombre}`)) as { onDoubleClick: () => void }
  const f = new Pieza('div', lista, doble), titulo = new Pieza('span', f), ficha = new Pieza('button', f, DEJA_DOBLE), boton = new Pieza('button', f), icono = new Pieza('svg', boton)
  f.al = { click: () => paso.push(`elige ${nombre}`), dblclick: doble.onDoubleClick }
  boton.al = { click: () => paso.push(`saca ${nombre}`) }
  return { f, titulo, ficha, boton, icono }
}
const suena = () => paso.filter((p) => p.startsWith('suena')), saca = () => paso.filter((p) => p.startsWith('saca'))

const G = globalThis as { MouseEvent?: unknown }
const antes = G.MouseEvent
let apagar = () => {}
beforeAll(() => { G.MouseEvent = class { constructor(readonly type: string, o: object) { Object.assign(this, o) } }; apagar = cuidarDobleToque(ventana) })
afterAll(() => { apagar(); G.MouseEvent = antes })
beforeEach(() => { paso = [] })

describe('un doble clic en una fila vale por la que se tocó primero', () => {
  it('nada se movió: suena esa, una sola vez', () => {
    const a = fila('A')
    tocar(a.titulo, 1); tocar(a.titulo, 2)
    expect(suena()).toEqual(['suena A'])
  })
  it('la lista se corrió y el segundo toque cae en otra fila: suena la primera, y la otra no se entera', () => {
    const a = fila('A'), b = fila('B')
    tocar(a.titulo, 1); tocar(b.titulo, 2)
    expect(paso).toEqual(['elige A', 'suena A'])
  })
  it('se tocó el nombre, que con un clic abre la ficha: también vale por esa fila', () => {
    const a = fila('A'), b = fila('B')
    tocar(a.ficha, 1); tocar(b.ficha, 2)
    expect(suena()).toEqual(['suena A'])
  })
  it('se abrió la ficha abajo del mouse: el segundo toque no aprieta su botón, y suena el tema', () => {
    const a = fila('A'), reemplazar = new Pieza('button', new Pieza('aside'))
    reemplazar.al = { click: () => paso.push('abre Reemplazar') }
    tocar(a.titulo, 1); tocar(reemplazar, 2)
    expect(paso).toEqual(['elige A', 'suena A'])
  })
  it('el segundo cae en una barra de desplazamiento, que nunca avisa que se soltó: suena igual, y el toque que sigue anda', () => {
    const a = fila('A'), b = fila('B'), pagina = new Pieza('div')
    tocar(a.titulo, 1); tocar(pagina, 2, true); tocar(b.titulo, 1)
    expect(paso).toEqual(['elige A', 'suena A', 'elige B'])
  })
  it('cae en el botón de la misma fila (se corrieron las columnas): suena, y el botón no se aprieta', () => {
    const a = fila('A')
    tocar(a.titulo, 1); tocar(a.boton, 2)
    expect(paso).toEqual(['elige A', 'suena A'])
  })
  it('esa fila ya no está: no suena ninguna', () => {
    const a = fila('A'), b = fila('B')
    tocar(a.titulo, 1); a.f.viva = false; tocar(b.titulo, 2)
    expect(suena()).toEqual([])
  })
  it('el primero fue en un botón que se cerró (el menú): la fila que quedó abajo se elige, pero no suena', () => {
    const menu = new Pieza('button', new Pieza('menu')), b = fila('B')
    menu.al = { click: () => { paso.push('menú'); menu.viva = false } }
    tocar(menu, 1); tocar(b.titulo, 2)
    expect(paso).toEqual(['menú', 'elige B'])
  })
  it('dos clics sueltos en filas distintas eligen cada uno la suya', () => {
    const a = fila('A'), b = fila('B')
    tocar(a.titulo, 1); tocar(b.titulo, 1)
    expect(paso).toEqual(['elige A', 'elige B'])
  })
})

describe('en los botones no se mete', () => {
  it('seis X seguidas, con las filas subiendo, sacan seis (también si se toca el dibujo)', () => {
    for (let k = 1; k <= 6; k++) { const x = fila(String(k)); tocar(k % 2 ? x.boton : x.icono, k); x.f.viva = false }
    expect(saca()).toHaveLength(6)
  })
  it('sin filas de por medio, el segundo toque llega a donde cae', () => {
    const uno = new Pieza('button'), otro = new Pieza('button')
    otro.al = { click: () => paso.push('saca otro') }
    tocar(uno, 1); tocar(otro, 2)
    expect(paso).toEqual(['saca otro'])
  })
})

describe('está prendido', () => {
  const UI = 'apps/paila/ui/src', leer = (f: string) => fs.readFileSync(path.join(UI, f), 'utf8')
  it('en PAILA, y el nombre del tema deja pasar el doble clic', () => {
    expect(leer('main.tsx')).toContain('cuidarDobleToque()')
    expect(leer('ficha.tsx')).toMatch(/<button type="button" \{\.\.\.DEJA_DOBLE\}/)
  })
  it('todo doble clic va con alDobleClic, que deja marcada la fila (salvo el que solo lo frena)', () => {
    const todos = (fs.readdirSync(UI, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'))
    const sueltos = todos.flatMap((f) => leer(f).split('\n').filter((l) => /onDoubleClick=/.test(l) && !/onDoubleClick=\{\(e\) => e\.stopPropagation\(\)\}/.test(l)).map((l) => `${f}: ${l.trim()}`))
    expect(sueltos).toEqual([])
    expect(todos.filter((f) => leer(f).includes('{...alDobleClic(')).length).toBeGreaterThanOrEqual(5)
  })
})
