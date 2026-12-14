// La pantalla de carga (cuándo se muestra y su HTML) y la línea que avanza sobre el espectrograma de la ficha.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { spectroPieces } from '../packages/shared/trackinfo'
import { cargaPermitida, htmlDeCarga } from '../packages/shared/carga'
import { fraccionDeLinea, posicionDeLinea, segundoDeClic } from '../packages/shared/linea-espectro'

describe('pantalla de carga: cuándo se muestra', () => {
  it('sí en un arranque común', () => { expect(cargaPermitida({})).toBe(true) })
  it('no oculta, ni con captura, ni midiendo el arranque, ni en las pruebas', () => {
    for (const k of ['PAILA_OCULTA', 'PAILA_SNAPSHOT', 'PAILA_ARRANQUE', 'NAPIA_OCULTA', 'NAPIA_SNAPSHOT', 'PAILA_SIN_CARGA', 'VITEST']) expect(cargaPermitida({ [k]: '1' }), k).toBe(false)
    expect(cargaPermitida({ NODE_ENV: 'test' })).toBe(false)
  })
  it('no en la segunda copia ni en una ventana que no se muestra', () => {
    expect(cargaPermitida({}, { segundaCopia: true })).toBe(false)
    expect(cargaPermitida({}, { sinVentana: true })).toBe(false)
  })
  it('main de PAILA y de NAPIA la piden solo por cargaPermitida y la cierran al mostrar la ventana', () => {
    const p = fs.readFileSync(path.join(__dirname, '../apps/paila/electron/main.ts'), 'utf8')
    expect(p).toMatch(/if \(cargaPermitida\(process\.env\)\) \{ const c = abrirCarga\(\); cerrarCarga = c\.cerrar; await c\.lista \}/)
    expect(p).toMatch(/w\.show\(\); cerrarCarga\(\)/)
    const n = fs.readFileSync(path.join(__dirname, '../apps/napia/electron/main.ts'), 'utf8')
    expect(n).toMatch(/cargaPermitida\(process\.env, \{ sinVentana: bajarSola/)
    expect(n).toMatch(/w\.show\(\); cerrarCarga\(\)/)
  })
  it('el arte existe: 5 cuadros de oreja y la nariz', () => {
    for (const f of ['apps/paila/build/carga/oreja-1.png', 'apps/paila/build/carga/oreja-5.png', 'apps/napia/build/carga/nariz.png']) expect(fs.existsSync(path.join(__dirname, '..', f)), f).toBe(true)
  })
})

describe('pantalla de carga: el HTML', () => {
  const img = 'data:image/png;base64,AAAA'
  it('transparente, con el nombre y sin scripts de afuera', () => {
    const h = htmlDeCarga({ nombre: 'PAILA', color: '#ff9a3c', cuadros: [img, img, img] })
    expect(h).toContain('background:transparent')
    expect(h).toContain('>PAILA<')
    expect(h).not.toMatch(/src="https?:/)
    expect(h.match(/<img /g)).toHaveLength(3)
    expect(h).toContain('<script>') // varios cuadros: animación
  })
  it('con un solo dibujo respira con CSS, sin script', () => {
    const h = htmlDeCarga({ nombre: 'NAPIA', color: '#a78bfa', cuadros: [img] })
    expect(h).not.toContain('<script>')
    expect(h).toContain('class="dibujo uno"')
  })
  it('no deja pasar marcado en el nombre ni un color raro', () => {
    const h = htmlDeCarga({ nombre: '<b>X</b>', color: 'red;}</style><script>x', cuadros: [img] })
    expect(h).not.toContain('<b>')
    expect(h).not.toContain('<script>x')
  })
})

describe('línea sobre el espectrograma', () => {
  it('avanza con el tiempo y la duración', () => {
    expect(fraccionDeLinea(true, 0, 200)).toBe(0)
    expect(fraccionDeLinea(true, 50, 200)).toBe(0.25)
    expect(fraccionDeLinea(true, 200, 200)).toBe(1)
    expect(fraccionDeLinea(true, 250, 200)).toBe(1) // nunca se sale
    expect(fraccionDeLinea(true, -3, 200)).toBe(0)
  })
  it('no aparece si suena otro tema, no hay duración o el tema es largo', () => {
    expect(fraccionDeLinea(false, 50, 200)).toBeNull()
    expect(fraccionDeLinea(true, 50, 0)).toBeNull()
    expect(fraccionDeLinea(true, NaN, 200)).toBeNull()
  })
  it('un clic salta al segundo que corresponde', () => {
    expect(segundoDeClic(150, 300, 240)).toBe(120)
    expect(segundoDeClic(-5, 300, 240)).toBe(0)
    expect(segundoDeClic(900, 300, 240)).toBe(240)
    expect(segundoDeClic(10, 0, 240)).toBeNull()
    expect(segundoDeClic(10, 300, 0)).toBeNull()
  })
})

describe('línea en un tema largo (pedazos)', () => {
  const dur = 3600, pz = spectroPieces(dur)!
  it('va en el pedazo que corresponde', () => {
    expect(pz).toHaveLength(12)
    expect(posicionDeLinea(true, 0, dur, pz)).toEqual({ fraccion: 0, dibujado: true })
    // la mitad del 1.er pedazo (5 s) = 1/24 del ancho
    expect(posicionDeLinea(true, 5, dur, pz)!.fraccion).toBeCloseTo(0.5 / 12, 6)
    const p4 = pz[4]
    const l = posicionDeLinea(true, p4.start + 2.5, dur, pz)!
    expect(l.dibujado).toBe(true)
    expect(l.fraccion).toBeCloseTo((4 + 0.25) / 12, 6)
  })
  it('en un tramo que no se dibuja queda en la unión y lo dice', () => {
    const l = posicionDeLinea(true, pz[3].start + 300, dur, pz)!
    expect(l.dibujado).toBe(false)
    expect(l.fraccion).toBeCloseTo(4 / 12, 6)
    expect(posicionDeLinea(true, dur, dur, pz)!.fraccion).toBe(1) // después del último pedazo
  })
  it('un clic cae dentro del pedazo clicado', () => {
    expect(segundoDeClic(0, 1200, dur, pz)).toBe(0)
    const s = segundoDeClic(1200 * (4.5 / 12), 1200, dur, pz)!
    expect(s).toBeCloseTo(pz[4].start + 5, 6)
    expect(segundoDeClic(1200, 1200, dur, pz)!).toBeLessThanOrEqual(dur)
  })
  it('ida y vuelta: clic y línea coinciden', () => {
    for (const x of [10, 333, 777, 1190]) { const s = segundoDeClic(x, 1200, dur, pz)!; expect(posicionDeLinea(true, s, dur, pz)!.fraccion).toBeCloseTo(x / 1200, 4) }
  })
})
