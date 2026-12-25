// Soltar la onda de cerca (`useArrastre` y `Freno` de ui/src/freno.ts) y quién maneja lo que suena: cada manera de soltar, el orden en
// que el freno le pide las cosas al reproductor al soltar, y que el reproductor de abajo (Player.tsx) maneje lo que suena a través del
// freno. Son las roturas que ningún test notaba (E212). Lo que corta el arrastre sin avisar: tests/freno-enchufe.test.ts; lo que hace
// cada pieza suelta: tests/freno.test.ts.
// Sin DOM en los tests: React es de mentira en lo justo (el efecto corre enseguida y guarda su limpieza, como al montar y desmontar).
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const limpiar = vi.hoisted(() => [] as (() => void)[])
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useRef: (v: unknown) => ({ current: v }),
  useState: (v: unknown) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: (f: () => void | (() => void)) => { const fin = f(); if (fin) limpiar.push(fin) },
}))

import { Freno, useArrastre, type Motor } from '../apps/paila/ui/src/freno'

beforeEach(() => {
  limpiar.length = 0
  vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
})
afterEach(() => { vi.unstubAllGlobals() })

/** Un reproductor que suena en 50 s de 100, con lo que le piden anotado en orden. */
function sonando() {
  const hecho: string[] = []
  let en = 50
  const real: Motor = {
    paused: false, duration: 100,
    get currentTime() { return en }, set currentTime(s: number) { en = s; hecho.push(`salto ${s}`) },
    async play() { Object.assign(real, { paused: false }); hecho.push('play') }, pause() { Object.assign(real, { paused: true }); hecho.push('pause') },
  }
  const mano = useArrastre(new Freno(() => real, () => 1, () => {}), 100, () => 0.1)
  const aprieta = () => mano.onPointerDown({ button: 0, buttons: 1, pointerId: 1, clientX: 0, currentTarget: { setPointerCapture: () => {} } } as never)
  const mueve = (clientX: number, buttons = 1) => mano.onPointerMove({ pointerId: 1, buttons, clientX } as never)
  return { real, hecho, mano, aprieta, mueve }
}

it.each(['onPointerUp', 'onPointerCancel', 'onLostPointerCapture'] as const)('soltar la onda por %s: el tema sigue (cada aviso suelta por su cuenta, no hace falta que lleguen los tres)', (aviso) => {
  const { real, mano, aprieta } = sonando()
  aprieta()
  expect(real.paused).toBe(true)
  mano[aviso]({ pointerId: 1 } as never)
  expect(real.paused).toBe(false)
})

it('soltar el botón izquierdo con el derecho todavía apretado también suelta; con los dos apretados sigue frenado', () => {
  const { real, aprieta, mueve } = sonando()
  aprieta(); mueve(-10, 3)
  expect(real.paused).toBe(true)
  mueve(-10, 2) // queda solo el derecho: el izquierdo se soltó donde no nos enteramos
  expect(real.paused).toBe(false)
})

it('al soltar, primero el salto y después el play: al revés se oye un instante del lugar viejo (y con mpv, el salto va después de arrancar)', () => {
  const { hecho, mano, aprieta, mueve } = sonando()
  aprieta(); mueve(-100)
  expect(hecho).toEqual(['pause'])
  mano.onPointerUp({ pointerId: 1 } as never)
  expect(hecho).toEqual(['pause', 'salto 60', 'play'])
})

describe('el reproductor de abajo (Player.tsx) maneja lo que suena a través del freno', () => {
  const player = fs.readFileSync('apps/paila/ui/src/Player.tsx', 'utf8')
  it('play y pausa (el botón y la barra espaciadora): con la onda apretada cambian cómo queda al soltar, no hacen sonar el tema debajo de la mano', () => {
    expect(player).toMatch(/const toggle = useCallback\(\(\) => \{\s*const a = motor\(\)/)
    expect(player).toMatch(/useTeclasReproductor\(\{[^}]*\btoggle\b/)
  })
  it('la onda dibuja por dónde va la mano, no por dónde quedó el reproductor', () => {
    expect(player).toContain('ahora={freno.ahora}')
    expect(player).toContain('ahora: () => freno.ahora()') // también con mpv: lo que hace con ese lugar, tests/alta-fidelidad-vuelve.test.ts
  })
  it('repetir el mismo tema le saca el mando al freno: vuelve a empezar y suena, aunque la onda esté apretada', () => {
    expect(player).toMatch(/\/\/ repetir un tema[^\n]*\n[^\n]*const a = freno\.dejar\(\); if \(bpRef\.current\.active\) mpv\.load\(r\.id, bpRef\.current\.device!\); else if \(a\) \{ a\.currentTime = 0; void a\.play\(\)/)
  })
  it('nada le pide play, pausa o un salto derecho al <audio> o a mpv salteando el freno (cargar un tema es aparte: lo hace el efecto de carga)', () => {
    expect(player.match(/\b(audio\.current|mpv)\??\.(play|pause|currentTime)\b/g) ?? []).toEqual([])
    expect(player.match(/\ba\.play\(\)/g)).toHaveLength(3) // al cargar un tema, al repetir y en play/pausa
  })
})
