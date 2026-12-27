// Discos: bajar, abrir uno y volver deja la grilla donde estaba (apps/paila/ui/src/dondeEstabas.ts, Cajas.tsx). Revisión del 27/12: volvía
// con la pantalla en blanco, porque se bajaba antes de que hubiera renglones y la zona, vacía, no podía.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { dondeEstabas } from '../apps/paila/ui/src/dondeEstabas'

/** Una zona como la de la ventana: no baja más que lo que tiene adentro, y sin ancho no tiene nada adentro. */
class ZonaDeMentira {
  private y = 0
  constructor(public ancho: number, private alto = 5000) {}
  get scrollTop() { return this.y }
  set scrollTop(v: number) { this.y = Math.max(0, Math.min(v, this.ancho > 0 ? this.alto : 0)) }
}

describe('volver a donde estabas', () => {
  it('bajar, salir y volver: espera a tener ancho y recién ahí baja', () => {
    const antes = new ZonaDeMentira(900)
    antes.scrollTop = 1200; dondeEstabas('prueba').bajo(antes, 900)
    const z = new ZonaDeMentira(0), l = dondeEstabas('prueba') // la pantalla nueva, recién puesta
    l.volver(z, z.ancho); l.bajo(z, z.ancho)
    expect(z.scrollTop).toBe(0)
    z.ancho = 900
    l.volver(z, z.ancho)
    expect(z.scrollTop).toBe(1200)
  })
  it('cada pantalla se acuerda de lo suyo', () => {
    const z = new ZonaDeMentira(900); z.scrollTop = 300
    dondeEstabas('una').bajo(z, 900)
    const otra = new ZonaDeMentira(900); dondeEstabas('otra').volver(otra, 900)
    expect(otra.scrollTop).toBe(0)
  })
  it('la grilla no arranca creyéndose abajo: vuelve cuando hay ancho', () => {
    const cajas = fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src/Cajas.tsx'), 'utf8')
    expect(cajas).not.toContain('initialOffset')
    expect(cajas).toMatch(/useLayoutEffect\(\(\) => \{ if \(zona\.current\) lugar\.volver\(zona\.current, ancho\) \}, \[ancho > 0\]\)/)
  })
})
