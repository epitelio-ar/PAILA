// El registro de uso del modo creador (el autor, 16/12: «si registraste mis clics he toqueteado... incluido un scroll innecesario»,
// «¿el modo creador?»): PAILA y NAPIA anotan cada clic y cada tramo de scroll (@paila/diseno uso.ts → @paila/shared/uso → core/uso.ts),
// solo con el modo creador, y `npm run uso` dice dónde se insistió, qué no era un botón, qué hubo que bajar a buscar y dónde se fue y
// se volvió con el scroll. Lo de antes (M28, «clics sueltos»: la manito sin control, o insistir) sigue y va también a los tropiezos.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { juzgarClic } from '../packages/diseno/src/uso'
import { limpiarUso } from '@paila/shared/uso'
import { anotarUso, leerUso, resumirUso, type Anotado } from '@paila/core/uso'
import { leerTropiezos } from '@paila/core/tropiezos'
import { ARCHIVO_CREADOR, huellaDe } from '@paila/core/creador'

const base = { esControl: false, manito: false, mismoQueAntes: false, desdeAntes: Infinity }
describe('clics sueltos (M28)', () => {
  it('un control nunca es clic suelto', () => {
    expect(juzgarClic({ ...base, esControl: true, manito: true })).toBeNull()
    expect(juzgarClic({ ...base, esControl: true, mismoQueAntes: true, desdeAntes: 800 })).toBeNull()
  })
  it('con la manito y sin ser control: parece', () => {
    expect(juzgarClic({ ...base, manito: true })).toBe('parece')
  })
  it('insistir sobre lo mismo sí; un doble clic o un clic suelto, no', () => {
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 800 })).toBe('insiste')
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 200 })).toBeNull()
    expect(juzgarClic({ ...base, mismoQueAntes: true, desdeAntes: 5000 })).toBeNull()
    expect(juzgarClic(base)).toBeNull()
  })
})

describe('lo que llega de la pantalla se limpia', () => {
  it('textos cortados, números enteros, campos de más afuera; lo que no es evento, null', () => {
    const c = limpiarUso({ tipo: 'clic', pantalla: 'x'.repeat(90), elemento: 'b «Hola»', control: null, como: 'raro', bajado: 12.7, y: '900', alto: 574, ruta: 'C:/secreto' })
    expect(c).toEqual({ tipo: 'clic', pantalla: 'x'.repeat(40), elemento: 'b «Hola»', control: null, bajado: 13, y: 900, alto: 574 })
    expect(limpiarUso({ tipo: 'scroll', pantalla: 'bajando', donde: 'main.napia-main', desde: 0, max: 800, min: 0, fin: 10, rango: 1500, alto: 500, ms: 'nada' })).toMatchObject({ ms: 0, max: 800 })
    expect(limpiarUso({ tipo: 'tecla' })).toBeNull()
    expect(limpiarUso(null)).toBeNull()
  })
})

/** Una carpeta de datos; con el modo prendido "a mano", con la huella de verdad (sin conocer la clave, como tests/creador.test.ts). */
function carpeta(creador: boolean) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-uso-'))
  const real = fs.readFileSync('packages/core/creador.ts', 'utf8').match(/HUELLA = '([0-9a-f]{64})'/)![1]
  if (creador) fs.writeFileSync(path.join(d, ARCHIVO_CREADOR), JSON.stringify({ huella: real }))
  return d
}
const unClic = { tipo: 'clic', pantalla: 'buscar', elemento: 'span «Título»', control: null, bajado: 0, y: 0, alto: 500 }

describe('se anota solo con el modo creador', () => {
  it('sin el modo (o con otra huella), nada: ni la carpeta', () => {
    const sin = carpeta(false)
    expect(anotarUso(sin, 'NAPIA', '1.1.6', unClic)).toBe(false)
    expect(fs.readdirSync(sin)).toEqual([])
    fs.writeFileSync(path.join(sin, ARCHIVO_CREADOR), JSON.stringify({ huella: huellaDe('no es la clave') }))
    expect(anotarUso(sin, 'NAPIA', '1.1.6', unClic)).toBe(false)
  })
  it('con el modo: al registro de uso del día, limpio; el clic suelto, también a los tropiezos', () => {
    const d = carpeta(true)
    const hora = new Date(2026, 11, 16, 0, 30)
    expect(anotarUso(d, 'NAPIA', '1.1.6', { ...unClic, como: 'parece', ruta: 'C:/x' }, hora)).toBe(true)
    expect(anotarUso(d, 'PAILA', '1.1.6', { tipo: 'scroll', pantalla: 'library', donde: 'div.tabla', desde: 0, max: 900, min: 0, fin: 0, rango: 5000, alto: 600, ms: 1200 }, hora)).toBe(true)
    expect(anotarUso(d, 'PAILA', '1.1.6', { tipo: 'otra cosa' }, hora)).toBe(false)
    expect(fs.existsSync(path.join(d, 'uso', '2026-12-16.jsonl'))).toBe(true)
    const u = leerUso(d, ['2026-12-16'])
    expect(u.map((e) => [e.app, e.tipo])).toEqual([['NAPIA', 'clic'], ['PAILA', 'scroll']])
    expect(u[0]).not.toHaveProperty('ruta')
    expect(leerUso(d, ['2026-12-15'])).toEqual([])
    expect(leerTropiezos(d)).toMatchObject([{ app: 'NAPIA', tipo: 'clicSuelto', pantalla: 'buscar', elemento: 'span «Título»', como: 'parece' }])
  })
  it('el pedido de cada app lo manda a core/uso.ts, y cada pantalla lo mira solo con el modo prendido', () => {
    const leer = (f: string) => fs.readFileSync(f, 'utf8')
    expect(leer('apps/paila/electron/creador.ts')).toMatch(/pedido\('creador:uso', \(_e, x: unknown\) => \{ anotarUso\(c\.userData, 'PAILA'/)
    expect(leer('apps/napia/electron/notas.ts')).toMatch(/pedido\('notas:uso', \(_e, x: unknown\) => \{ anotarUso\(datosCreador\(\), 'NAPIA'/)
    expect(leer('apps/paila/ui/src/hooks/useRegistroDeUso.ts')).toMatch(/creadorActivo\(\)\.then\(\(on\) => \{ if \(on && vivo\) parar = mirarUso\(/)
    expect(leer('apps/napia/ui/src/App.tsx')).toMatch(/useEffect\(\(\) => \(anotar \? mirarUso\(/)
  })
})

const ev = (s: number, e: Record<string, unknown>): Anotado => ({ hora: new Date(Date.UTC(2026, 11, 16, 3, 0, s)).toISOString(), app: 'NAPIA', version: '1.1.6', ...e } as Anotado)
const clic = (s: number, que: string, extra: Record<string, unknown> = {}) => ev(s, { tipo: 'clic', pantalla: 'bajando', elemento: `span «${que}»`, control: `button «${que}»`, bajado: 0, y: 100, alto: 574, ...extra })
const scroll = (s: number, desde: number, max: number, fin: number, extra: Record<string, unknown> = {}) =>
  ev(s, { tipo: 'scroll', pantalla: 'bajando', donde: 'main.napia-main', desde, max, min: Math.min(desde, fin), fin, rango: 2000, alto: 500, ms: 900, ...extra })

describe('el resumen (npm run uso)', () => {
  it('insistir: tres o más clics seguidos sobre lo mismo, aunque sea un botón', () => {
    const r = resumirUso([clic(0, 'Parar'), clic(1, 'Parar'), clic(2, 'Parar'), clic(10, 'Parar'), clic(11, 'Otra cosa')])
    expect(r.insistio).toEqual([{ app: 'NAPIA', pantalla: 'bajando', que: 'button «Parar»', veces: 3, hora: clic(0, 'x').hora }])
    expect(r.clics).toBe(5)
  })
  it('lo que no es botón, contado', () => {
    const r = resumirUso([clic(0, 'Título', { control: null, como: 'parece' }), clic(30, 'Título', { control: null, como: 'parece' })])
    expect(r.noEsBoton).toEqual([{ app: 'NAPIA', pantalla: 'bajando', que: 'span «Título»', veces: 2 }])
  })
  it('bajar para tocar: lo tocado estaba más abajo de la primera pantalla', () => {
    const r = resumirUso([clic(0, 'Guardar', { bajado: 600, y: 900 }), clic(5, 'Arriba', { bajado: 0, y: 100 }), clic(9, 'Guardar', { bajado: 700, y: 1100 })])
    expect(r.bajoParaTocar).toEqual([{ app: 'NAPIA', pantalla: 'bajando', que: 'button «Guardar»', veces: 2, px: 526 }])
  })
  it('ida y vuelta: bajó más de media pantalla y volvió sin tocar nada (en uno o en varios tramos seguidos)', () => {
    expect(resumirUso([scroll(0, 0, 800, 50)]).idaYVuelta).toHaveLength(1)
    expect(resumirUso([scroll(0, 0, 800, 800), scroll(5, 800, 800, 0)]).idaYVuelta).toEqual([{ app: 'NAPIA', pantalla: 'bajando', donde: 'main.napia-main', bajo: 800, alto: 500, hora: scroll(0, 0, 0, 0).hora }])
    // con un clic en el medio, bajó a tocar algo: no es ida y vuelta
    expect(resumirUso([scroll(0, 0, 800, 800), clic(3, 'Ver'), scroll(5, 800, 800, 0)]).idaYVuelta).toEqual([])
    // bajar poco, o quedarse abajo, tampoco
    expect(resumirUso([scroll(0, 0, 200, 0)]).idaYVuelta).toEqual([])
    expect(resumirUso([scroll(0, 0, 800, 800)]).idaYVuelta).toEqual([])
    // con más de 20 s entre los dos tramos, son dos idas distintas
    expect(resumirUso([scroll(0, 0, 800, 800), scroll(40, 800, 800, 0)]).idaYVuelta).toEqual([])
  })
  it('dónde se movió más el scroll', () => {
    const r = resumirUso([scroll(0, 0, 800, 800), scroll(60, 800, 800, 0, { pantalla: 'buscar' }), scroll(90, 0, 300, 300)])
    expect(r.masScroll).toEqual([{ app: 'NAPIA', pantalla: 'bajando', px: 1100 }, { app: 'NAPIA', pantalla: 'buscar', px: 800 }])
  })
})
