// Lo que se cortaba o quedaba tapado en una notebook (E161, visto en la app a 1366×768 y a 1093×574): los menús detrás del
// reproductor, el botón principal de Carpetas y de la ficha, y el porqué de un nombre cortado con «…».
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { correrlo, ladoDelMenu } from '../apps/paila/ui/src/menuEntra'

const SRC = path.join(__dirname, '../apps/paila/ui/src')
const leer = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8')

describe('un menú colgado de su botón entra en lo que se ve', () => {
  const zona = { top: 88, bottom: 466 } // lo que queda entre las pestañas y el reproductor a 1093×574
  it('si entra abajo, va abajo y sin tope', () => {
    expect(ladoDelMenu(150, { top: 215, bottom: 252 }, zona)).toEqual({ arriba: false })
  })
  it('si abajo no entra y arriba sí, va arriba', () => {
    expect(ladoDelMenu(150, { top: 400, bottom: 437 }, zona)).toEqual({ arriba: true })
  })
  it('si no entra en ningún lado, va donde hay más lugar y nunca se pasa del borde', () => {
    const abajo = ladoDelMenu(340, { top: 215, bottom: 252 }, zona) // «Exportar la lista»: terminaba en 596, con el reproductor en 466
    expect(abajo.arriba).toBe(false)
    expect(252 + 4 + abajo.maxHeight!).toBeLessThanOrEqual(zona.bottom)
    const arriba = ladoDelMenu(340, { top: 350, bottom: 387 }, zona)
    expect(arriba.arriba).toBe(true)
    expect(350 - 4 - arriba.maxHeight!).toBeGreaterThanOrEqual(zona.top)
  })
  it('si se sale por la derecha se corre lo justo, y nunca se pasa del borde izquierdo', () => {
    const ancho = { left: 236, right: 1093 }
    expect(correrlo({ left: 400, right: 780 }, ancho)).toBe(0)
    expect(correrlo({ left: 800, right: 1180 }, ancho)).toBe(91)
    expect(correrlo({ left: 250, right: 1400 }, ancho)).toBe(10)
  })
  it('todo menú colgado de un botón lo usa (los que flotan sobre la ventana tienen su propia cuenta)', () => {
    const conMenu = fs.readdirSync(SRC).filter((f) => f.endsWith('.tsx') && /className=(?:"exportar-menu"|"pl-menu"|\{`pl-menu\$)/.test(leer(f)))
    expect(conMenu.sort()).toEqual(['ExportarLista.tsx', 'MenuMas.tsx'])
    for (const f of conMenu) {
      const ref = /className=(?:"exportar-menu"|"pl-menu"|\{`pl-menu\$)[^>]* ref=\{(\w+)\}/.exec(leer(f))?.[1]
      expect(ref, f).toBeTruthy(); expect(leer(f), f).toContain(`useMenuEntra(${ref})`) // el mismo menú que se dibuja
    }
  })
})

describe('a la vista en una notebook', () => {
  it('Carpetas: «Sumar N temas…» queda pegado abajo si su lugar no se ve', () => {
    expect(leer('Organize.tsx')).toMatch(/<div className="actionrow accion-a-la-vista">/)
    expect(leer('styles/pages.css')).toMatch(/\.accion-a-la-vista \{ position: sticky; bottom: calc\(-1 \* var\(--sp-6\)\);/)
  })
  it('la ficha: las medidas de ventana baja van después de las de siempre (antes no valían) y hay una para 1366×768 con más de 700 px', () => {
    const css = leer('styles/marco.css')
    const siempre = Math.max(...['.ficha-grande .ficha-titulo { font-size: 40px; }', '.ficha-grande .ficha-titulo.largo { font-size: 30px; }', '.ficha-grande .ficha-figu { width: 300px; }'].map((r) => { expect(css).toContain(r); return css.indexOf(r) }))
    const bajas = [880, 700, 640].map((h) => css.search(new RegExp(`@media \\(max-height: ${h}px\\) \\{\\s*\\.ficha-grande`)))
    expect(bajas[0]).toBeGreaterThan(siempre)
    expect(bajas).toEqual([...bajas].sort((a, b) => a - b))
  })
  it('Nombres y tags: el porqué de cada nombre no se corta', () => {
    const regla = /\.tidy-why \{[^}]*\}/.exec(leer('styles/pages.css'))![0]
    expect(regla).not.toMatch(/ellipsis|nowrap|overflow: hidden/)
  })
})
