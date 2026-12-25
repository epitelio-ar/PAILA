// El freno de la onda de cerca con sonido (E98): lo que el freno le dice al plato (`Sonador`, ui/src/freno.ts) y en qué orden. Acá el
// plato es de mentira y anota: lo que importa es que nunca queden dos cosas sonando (el plato calla ANTES de que el reproductor siga) y que
// no quede sonando al soltar, al cambiar de tema, al perder el foco o al cerrar la pantalla. Que sin plato todo siga como en la 1.1.14 lo
// prueba tests/freno.test.ts; el plato de verdad, tests/plato.test.ts, tests/plato-sonido.test.ts y tests/plato-sonido-salida.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Arrastre, FINAL, Freno, type Motor, type Sonador } from '../apps/paila/ui/src/freno'

/** Todo lo que pasa, en orden: lo que se le pide al reproductor y lo que se le dice al plato. */
let pasos: string[]

class Reproductor implements Motor {
  paused = false
  duration = 100
  private s = 50
  get currentTime() { return this.s }
  set currentTime(t: number) { this.s = t; pasos.push(`salta ${+t.toFixed(3)}`) }
  async play() { this.paused = false; pasos.push('play') }
  pause() { this.paused = true; pasos.push('pausa') }
}
const plato = (): Sonador => ({
  preparar: (_r, tema, lugar) => { pasos.push(`preparar ${tema} ${+lugar.toFixed(3)}`) },
  agarrar: (_r, tema, lugar) => { pasos.push(`agarrar ${tema} ${+lugar.toFixed(3)}`) },
  mano: (lugar, cuando) => { pasos.push(`mano ${+lugar.toFixed(3)}${cuando == null ? '' : ` @${cuando}`}`) },
  soltar: () => { pasos.push('soltar') },
  reproductor: (r) => { pasos.push(r ? 'suena algo' : 'no suena nada') },
})

function armar() {
  const e = { tema: 7 as unknown, real: new Reproductor() as Motor | null }
  const freno = new Freno(() => e.real, () => e.tema, () => {})
  freno.plato = plato()
  const a = new Arrastre(freno, () => 0.1) // cada píxel vale 0,1 s
  const ev = (x: number, mas = {}) => ({ button: 0, buttons: 1, pointerId: 1, clientX: x, timeStamp: 1000 + x, currentTarget: { setPointerCapture: () => {} }, ...mas })
  return { e, freno, a, ev, aprieta: (x = 0) => a.aprieta(ev(x), 100), va: (x: number) => a.mueve(ev(x)) }
}

beforeEach(() => { pasos = []; vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('el freno con sonido', () => {
  it('apretar frena y apoya la mano; mover le pasa cada lugar con su hora; soltar calla antes de saltar y seguir', () => {
    const { a, aprieta, va } = armar()
    aprieta(); va(-10); va(-10); va(5)
    a.suelta()
    expect(pasos).toEqual(['pausa', 'agarrar 7 50', 'mano 51 @990', 'mano 49.5 @1005', 'soltar', 'salta 49.5', 'play'])
  })

  it('en pausa: el plato suena igual al mover, y al soltar queda en pausa', () => {
    const { e, a, aprieta, va } = armar()
    e.real!.pause(); pasos = []
    aprieta(); va(-10); a.suelta()
    expect(pasos).toEqual(['agarrar 7 50', 'mano 51 @990', 'soltar', 'salta 51'])
  })

  it('un clic sin mover: apoya y suelta, sin un solo aviso de la mano', () => {
    const { a, ev, aprieta } = armar()
    aprieta(5); a.mueve(ev(5)); a.suelta()
    expect(pasos).toEqual(['pausa', 'agarrar 7 50', 'soltar', 'play'])
  })

  it('el mismo movimiento avisado dos veces (el del navegador y el de React) cuenta una sola', () => {
    const { a, ev, aprieta } = armar()
    aprieta(); a.mueve(ev(-10)); a.mueve(ev(-10))
    expect(pasos.filter((p) => p.startsWith('mano'))).toEqual(['mano 51 @990'])
  })

  it('una flecha o un cue con la mano puesta también mueven el plato, y no pasa de los bordes', () => {
    const { freno, aprieta, va } = armar()
    aprieta(); freno.motor()!.currentTime += 5; va(-5000)
    expect(pasos.slice(2)).toEqual(['mano 55', `mano ${100 - FINAL} @-4000`])
  })

  it.each(['otro tema', 'otra salida', 'repetir', 'pierde el foco', 'se cierra la pantalla'] as const)('%s con la onda apretada: el plato calla y no recibe nada más', (que) => {
    const { e, freno, a, aprieta, va } = armar(), v = new EventTarget(), d = Object.assign(new EventTarget(), { hidden: false })
    const cerrar = a.vigilar(v, d)
    aprieta(); va(-10); pasos = []
    if (que === 'otro tema') e.tema = 8
    else if (que === 'otra salida') e.real = new Reproductor()
    else if (que === 'repetir') freno.dejar()
    else if (que === 'pierde el foco') v.dispatchEvent(new Event('blur'))
    else cerrar()
    va(-50); va(-90) // la mano sigue apretada y moviéndose
    a.suelta()
    expect(pasos.filter((p) => p === 'soltar')).toHaveLength(1)
    expect(pasos.some((p) => p.startsWith('mano') || p.startsWith('agarrar'))).toBe(false)
    if (que === 'pierde el foco' || que === 'se cierra la pantalla') expect(pasos).toEqual(['soltar', 'salta 51', 'play']) // calló antes de seguir
  })

  it('con el mouse sobre la onda se tiene el sonido a mano: al entrar y cada segundo, por donde va el tema; agarrada o afuera, no', () => {
    const { e, a, aprieta } = armar()
    a.cerca(true)
    e.real!.currentTime = 53; vi.advanceTimersByTime(1000)
    e.real!.currentTime = 54; vi.advanceTimersByTime(1000)
    expect(pasos.filter((p) => p.startsWith('preparar'))).toEqual(['preparar 7 50', 'preparar 7 53', 'preparar 7 54'])
    aprieta(); pasos = []
    vi.advanceTimersByTime(3000)
    expect(pasos.some((p) => p.startsWith('preparar'))).toBe(false)
    a.suelta(); a.cerca(false); pasos = []
    vi.advanceTimersByTime(3000)
    expect(pasos).toEqual([])
  })

  it('en pausa y con el mouse quieto sobre la onda 20 s se deja de mirar (la salida puede dormirse); al moverlo vuelve enseguida; sonando no se deja', () => {
    const { e, a, ev } = armar()
    e.real!.pause(); a.cerca(true); pasos = []
    vi.advanceTimersByTime(19_500)
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(19)
    vi.advanceTimersByTime(60_000)
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(19)
    a.mueve(ev(3, { buttons: 0 })) // se mueve sin apretar
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(20)
    a.mueve(ev(4, { buttons: 0 })); a.mueve(ev(5, { buttons: 0 })) // moverse no pide de más: sigue la ronda de siempre
    vi.advanceTimersByTime(3000)
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(23)
    void e.real!.play(); pasos = []
    vi.advanceTimersByTime(60_000) // sonando el tema avanza: quieto o no, el sonido de alrededor se sigue trayendo
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(60)
    a.cerca(false); a.mueve(ev(9, { buttons: 0 })) // afuera de la onda, moverse no pide nada
    expect(pasos.filter((p) => p.startsWith('preparar'))).toHaveLength(60)
  })

  it('cerrar la pantalla con el mouse encima deja de mirar', () => {
    const { a } = armar(), v = new EventTarget(), d = Object.assign(new EventTarget(), { hidden: false })
    const cerrar = a.vigilar(v, d)
    a.cerca(true); cerrar(); pasos = []
    vi.advanceTimersByTime(5000)
    expect(pasos).toEqual([])
  })

  it('otro puntero (un segundo dedo, otro mouse) no mueve la mano ni la suelta', () => {
    const { a, ev, aprieta, va } = armar()
    aprieta(); a.mueve(ev(-30, { pointerId: 2 })); a.suelta({ pointerId: 2 }); va(-10)
    expect(pasos).toEqual(['pausa', 'agarrar 7 50', 'mano 51 @990'])
  })

  it('play, pausa o la barra espaciadora con la onda apretada no callan el plato: solo cambian cómo queda al soltar', async () => {
    const { freno, a, aprieta, va } = armar()
    aprieta(); freno.motor()!.pause(); va(-10); await freno.motor()!.play(); va(-20)
    expect(pasos).toEqual(['pausa', 'agarrar 7 50', 'mano 51 @990', 'mano 52 @980'])
    freno.motor()!.pause(); a.suelta()
    expect(pasos.slice(4)).toEqual(['soltar', 'salta 52'])
  })

  it('mirar le cuenta al plato qué es lo que suena', () => {
    const { e, freno } = armar()
    freno.mirar(); e.real = null; freno.mirar()
    expect(pasos).toEqual(['suena algo', 'no suena nada'])
  })

  it('mirar con la onda apretada no suelta nada: el plato sigue con la mano (el reproductor se entera de cosas todo el tiempo)', () => {
    const { freno, aprieta, va } = armar()
    aprieta(); va(-10); freno.mirar(); va(-20)
    expect([pasos, freno.frenado()]).toEqual([['pausa', 'agarrar 7 50', 'mano 51 @990', 'suena algo', 'mano 52 @980'], true])
  })

  it('sin nada sonando (ningún reproductor) no se le pide nada al plato', () => {
    const { e, freno, aprieta } = armar()
    e.real = null
    freno.acercar(); aprieta()
    expect(pasos).toEqual([])
  })
})
