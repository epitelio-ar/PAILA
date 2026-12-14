// Las cuentas de las ondas dibujadas en canvas (shared/onda-dibujo.ts): el zoom de la rueda, una columna por píxel sin huecos,
// qué marcas entran según el lugar y los colores. Sin reloj ni pantalla.
import { describe, it, expect } from 'vitest'
import { golpes } from '@paila/shared/grilla'
import { VENTANA_MIN, VENTANA_MAX, VENTANA_INICIAL, zoomVentana, columnas, cadaNumero, marcasZoom, marcasBajo, columnasHechas, degrade, hexRgb } from '@paila/shared/onda-dibujo'
import { picosDe } from '@paila/shared/onda-fina'

const gs = golpes([{ start: 0.5, bpm: 120, beat: 1 }], 300) // un golpe cada 0,5 s, un compás cada 2 s

describe('el zoom con la rueda', () => {
  it('girar hacia abajo aleja y hacia arriba acerca, siempre entre los dos topes', () => {
    expect(zoomVentana(8, 100)).toBeGreaterThan(8)
    expect(zoomVentana(8, -100)).toBeLessThan(8)
    expect(zoomVentana(VENTANA_MAX, 500)).toBe(VENTANA_MAX)
    expect(zoomVentana(VENTANA_MIN, -500)).toBe(VENTANA_MIN)
    expect(zoomVentana(NaN, 0)).toBe(VENTANA_INICIAL)
  })
  it('un clic de rueda cambia cerca del 15 % y ir y volver deja lo mismo', () => {
    expect(zoomVentana(10, 100) / 10).toBeGreaterThan(1.1); expect(zoomVentana(10, 100) / 10).toBeLessThan(1.2)
    expect(zoomVentana(zoomVentana(10, 100), -100)).toBeCloseTo(10, 1)
  })
})

describe('columnas: una por píxel, sin huecos', () => {
  it('al alejar toma el pico de cada columna (un golpe corto no se pierde)', () => {
    const d = new Uint8Array(1000); d[503] = 255
    const c = columnas(d, 100, 0, 10, 50) // 20 muestras por columna
    expect(c[25]).toBe(1); expect(c[24]).toBe(0); expect(c.filter((v) => v > 0).length).toBe(1)
  })
  it('al acercar interpola: ninguna columna cae a cero entre dos muestras altas', () => {
    const d = new Uint8Array(1500).fill(200)
    const c = columnas(d, 100, 10, 12, 400) // 0,5 muestras por columna
    for (const v of c) expect(v).toBeCloseTo(200 / 255, 2)
  })
  it('fuera del tema es 0 y sin datos no revienta', () => {
    const d = new Uint8Array(100).fill(255)
    const c = columnas(d, 100, -1, 1, 10) // la mitad antes del principio
    expect(c[0]).toBe(0); expect(c[9]).toBeCloseTo(1, 1)
    expect(columnas(undefined, 100, 0, 1, 5).length).toBe(5)
  })
})

describe('qué marcas se dibujan según el lugar', () => {
  it('con 8 s en 1000 px: cada golpe fino, el 1 de cada compás y el número solo cada 4 compases', () => {
    const m = marcasZoom(gs, 0, 8, 1000)
    expect(m.filter((x) => x.tipo === 'golpe').length).toBeGreaterThan(m.filter((x) => x.tipo === 'compas').length * 2)
    const compases = m.filter((x) => x.tipo === 'compas')
    expect(compases.map((x) => x.numero).filter((n) => n != null)).toEqual([1]) // 4 compases entran justo en 8 s: solo el 1
    expect(m.find((x) => x.tipo === 'compas')!.t).toBe(0.5)
  })
  it('al alejar se apagan los golpes finos y después los compases; los números se espacian', () => {
    const lejos = marcasZoom(gs, 0, 40, 1000) // un golpe cada 12,5 px
    expect(lejos.some((x) => x.tipo === 'golpe')).toBe(true)
    const mas = marcasZoom(gs, 0, 120, 900) // un golpe cada 3,75 px
    expect(mas.some((x) => x.tipo === 'golpe')).toBe(false)
    expect(mas.some((x) => x.tipo === 'compas')).toBe(true)
    expect(marcasZoom(gs, 0, 280, 400).length).toBe(0) // un compás cada 2,9 px: nada
    expect(marcasZoom([], 0, 8, 1000)).toEqual([])
  })
  it('cada cuántos compases va un número: 4 cuando hay lugar, 8, 16… cuando no, y nunca cada compás', () => {
    expect(cadaNumero(100)).toBe(4); expect(cadaNumero(10)).toBe(8); expect(cadaNumero(5)).toBe(16); expect(cadaNumero(0)).toBeGreaterThanOrEqual(4)
  })
  it('los números marcan el compás 1, 5, 9… y las marcas quedan dentro de la ventana', () => {
    const m = marcasZoom(gs, 10, 40, 1500)
    for (const x of m) { expect(x.t).toBeGreaterThanOrEqual(10); expect(x.t).toBeLessThanOrEqual(40) }
    for (const x of m) if (x.numero != null) expect((x.numero - 1) % 4).toBe(0)
  })
  it('la onda de abajo insinúa un compás de cada 16', () => {
    const b = marcasBajo(gs)
    expect(b[0]).toBe(0.5); expect(b[1]).toBeCloseTo(0.5 + 32, 5) // 16 compases de 2 s
    expect(columnasHechas(50, 200, 1000)).toBe(250); expect(columnasHechas(5, 0, 1000)).toBe(0); expect(columnasHechas(999, 200, 100)).toBe(100)
  })
})

describe('colores', () => {
  it('el degradé va del oscuro al claro y no se sale de rango', () => {
    expect(degrade(0, [10, 20, 30], [250, 240, 230])).toBe('rgb(10,20,30)')
    expect(degrade(1, [10, 20, 30], [250, 240, 230])).toBe('rgb(250,240,230)')
    expect(degrade(7, [10, 20, 30], [250, 240, 230])).toBe('rgb(250,240,230)')
  })
  it('lee colores hex de las variables del tema', () => {
    expect(hexRgb('#ff9a3c')).toEqual([255, 154, 60]); expect(hexRgb(' #f80 ')).toEqual([255, 136, 0]); expect(hexRgb('rojo')).toBeNull()
  })
})

describe('las tres bandas de la onda (picosDe)', () => {
  it('un bombo cae en graves, una voz en medios y un platillo en agudos', () => {
    const sr = 11025, pcm = new Int16Array(sr * 3)
    const tono = (seg: number, hz: number) => { for (let i = 0; i < 0.1 * sr; i++) pcm[Math.round(seg * sr) + i] = Math.round(20000 * Math.sin((2 * Math.PI * hz * i) / sr)) }
    tono(0.5, 60); tono(1.5, 600); tono(2.5, 4000)
    const o = picosDe(pcm, sr), med = o.medios!, agu = o.agudos!
    expect(o.graves[0]).toBe(0)
    expect(o.graves[55]).toBeGreaterThan(med[55]); expect(o.graves[55]).toBeGreaterThan(agu[55])
    expect(med[155]).toBeGreaterThan(o.graves[155]); expect(med[155]).toBeGreaterThan(agu[155])
    expect(agu[255]).toBeGreaterThan(o.graves[255]); expect(agu[255]).toBeGreaterThan(med[255])
  })
})
