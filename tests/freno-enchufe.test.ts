// Que la onda de cerca esté enchufada a lo que corta el arrastre sin avisar (`useArrastre` de ui/src/freno.ts): si la ventana pierde el
// foco, se esconde o se cierra la pantalla con el clic apretado, el tema sigue. Lo que hace cada pieza suelta: tests/freno.test.ts.
// Sin DOM en los tests: React es de mentira en lo justo (el efecto corre enseguida y guarda su limpieza, como al montar y desmontar).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const limpiar = vi.hoisted(() => [] as (() => void)[])
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (v: unknown) => ({ current: v }),
  useState: (v: unknown) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: (f: () => void | (() => void)) => { const fin = f(); if (fin) limpiar.push(fin) },
}))

import { Freno, useArrastre, type Motor } from '../apps/paila/ui/src/freno'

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
