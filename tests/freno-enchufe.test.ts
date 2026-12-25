// Que la onda de cerca esté enchufada a lo que corta el arrastre sin avisar (`useArrastre` de ui/src/freno.ts): si la ventana pierde el
// foco, se esconde o se cierra la pantalla con el clic apretado, el tema sigue. Lo que hace cada pieza suelta: tests/freno.test.ts.
// Y lo del scratch (E98): que el reproductor le cuente al plato qué suena cada vez que se entera de algo, y que la onda de cerca, que se
// arma de nuevo en cada tema, sepa si el mouse ya estaba encima (nadie le avisa «entró» a un mouse quieto).
// Sin DOM en los tests: React es de mentira en lo justo (el efecto corre enseguida y guarda su limpieza, como al montar y desmontar).
import fs from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

/** `limpiar`: lo que devolvió cada efecto. `deQue`: de qué depende el efecto que está corriendo (sin lista: corre en cada render). */
const { limpiar, efecto } = vi.hoisted(() => ({ limpiar: [] as (() => void)[], efecto: { deQue: null as unknown } }))
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (v: unknown) => ({ current: v }),
  useState: (v: unknown) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: (f: () => void | (() => void), deQue?: unknown[]) => { efecto.deQue = deQue; const fin = f(); if (fin) limpiar.push(fin) },
}))

import { Freno, useArrastre, useFreno, type Motor, type Sonador } from '../apps/paila/ui/src/freno'

let ventana: EventTarget, documento: EventTarget & { hidden: boolean }
beforeEach(() => {
  limpiar.length = 0
  ventana = new EventTarget(); documento = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('window', ventana); vi.stubGlobal('document', documento)
})
afterEach(() => { vi.unstubAllGlobals() })

it.each([
  ['la ventana pierde el foco', () => ventana.dispatchEvent(new Event('blur'))],
  ['la ventana se esconde', () => { documento.hidden = true; documento.dispatchEvent(new Event('visibilitychange')) }],
  ['se cierra la pantalla', () => { for (const f of limpiar) f() }],
])('con la onda apretada, %s: el tema sigue', (_que, corte) => {
  const real: Motor = { paused: false, duration: 100, currentTime: 50, async play() { Object.assign(real, { paused: false }) }, pause() { Object.assign(real, { paused: true }) } }
  const mano = useArrastre(new Freno(() => real, () => 1, () => {}), 100, () => 0.1)
  mano.onPointerDown({ button: 0, buttons: 1, pointerId: 1, clientX: 0, currentTarget: { setPointerCapture: () => {} } } as never)
  expect(real.paused).toBe(true)
  corte()
  expect(real.paused).toBe(false)
})

const quieto = (): Motor => ({ paused: false, duration: 100, currentTime: 50, async play() {}, pause() {} })
/** Un aviso del mouse como los del navegador. */
const aviso = (tipo: string, mas: object) => Object.assign(new Event(tipo), mas)

it('cada vez que el reproductor se entera de algo, el freno le cuenta al plato qué es lo que suena: en cada render, no solo al armarse', () => {
  const deQue: unknown[] = [], mirar = vi.spyOn(Freno.prototype, 'mirar').mockImplementation(() => { deQue.push(efecto.deQue) })
  useFreno(() => quieto(), () => 1, () => {}, () => {})
  expect(deQue).toEqual([undefined]) // una vez por render, desde un efecto sin lista de qué depende (con lista, prender «Alta fidelidad» no llegaría al plato)
  mirar.mockRestore()
})

it('en la onda de cerca el plato se enchufa antes que el arrastre (los efectos corren en ese orden)', () => {
  // si fuera al revés, la onda que se arma con el mouse ya encima le pediría el sonido a un freno que todavía no tiene plato: el primer
  // arrastre después de cambiar de tema con el mouse quieto saldría mudo. Con React de verdad lo mira scripts/probar-scratch-app.ts.
  const codigo = fs.readFileSync(new URL('../apps/paila/ui/src/GrillaZoom.tsx', import.meta.url), 'utf8')
  const plato = codigo.indexOf('  usePlato(freno)'), arrastre = codigo.indexOf('useArrastre(freno,')
  expect([plato > 0, arrastre > plato]).toEqual([true, true])
})

it('mientras vive el reproductor se anota por dónde anda el mouse; si sale de la ventana o es un dedo, no está', () => {
  const { freno } = useFreno(() => quieto(), () => 1, () => {}, () => {})
  expect(freno.mouse.esta).toBe(false)
  ventana.dispatchEvent(aviso('pointermove', { clientX: 300, clientY: 80, pointerType: 'mouse' }))
  expect(freno.mouse).toEqual({ x: 300, y: 80, esta: true })
  ventana.dispatchEvent(aviso('mouseout', { relatedTarget: {} })) // pasó de una cosa a otra, adentro
  expect(freno.mouse.esta).toBe(true)
  ventana.dispatchEvent(aviso('mouseout', { relatedTarget: null }))
  expect(freno.mouse.esta).toBe(false)
  ventana.dispatchEvent(aviso('pointermove', { clientX: 10, clientY: 10, pointerType: 'touch' }))
  expect(freno.mouse.esta).toBe(false)
  ventana.dispatchEvent(aviso('pointermove', { clientX: 301, clientY: 81, pointerType: 'mouse' }))
  for (const f of limpiar) f() // se va el reproductor
  expect(freno.mouse.esta).toBe(false)
  ventana.dispatchEvent(aviso('pointermove', { clientX: 5, clientY: 5, pointerType: 'mouse' }))
  expect(freno.mouse).toEqual({ x: 301, y: 81, esta: false })
})

it.each([
  ['con el mouse ya encima y quieto: trae el sonido del tema nuevo sin que nadie avise que entró', { x: 300, y: 80, esta: true }, 1],
  ['con el mouse en otra parte de la ventana: nada', { x: 300, y: 400, esta: true }, 0],
  ['con el mouse fuera de la ventana (donde quedó no cuenta): nada', { x: 300, y: 80, esta: false }, 0],
])('la onda de cerca se arma de nuevo (cambió el tema) %s', (_que, mouse, veces) => {
  const pedidos: unknown[] = []
  const plato: Sonador = { preparar: (_r, tema, lugar) => { pedidos.push([tema, lugar]) }, agarrar() {}, mano() {}, soltar() {}, reproductor() {} }
  const freno = new Freno(() => quieto(), () => 8, () => {})
  freno.plato = plato; Object.assign(freno.mouse, mouse)
  const onda = { contains: (x: unknown) => x === onda, addEventListener() {}, removeEventListener() {} }
  Object.assign(documento, { elementFromPoint: (_x: number, y: number) => (y < 200 ? onda : {}) })
  useArrastre(freno, 100, () => 0.1, { current: onda as never })
  expect(pedidos).toEqual(veces ? [[8, 50]] : [])
  for (const f of limpiar) f() // y al desarmarse deja de mirar
})
