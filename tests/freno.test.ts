// Arrastrar la onda de cerca frena el tema (el autor, 23/12): apretada, no suena y la onda sigue la mano para los dos lados; al soltar
// salta una sola vez y sigue si sonaba. Acá: que valga igual con el <audio> y con mpv, y que nunca quede frenado sin querer. Los dos
// reproductores son de mentira pero se portan como los de verdad (el <audio> avisa después; mpv es `MpvMotor`, el que usa la app).
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Arrastre, FINAL, Freno, type Motor } from '../apps/paila/ui/src/freno'
import { MpvMotor } from '../apps/paila/ui/src/bitperfect'

/** Un <audio> de mentira: los avisos llegan más tarde, y si le dan play en el final arranca de cero (así es el de verdad). */
class AudioFalso extends EventTarget implements Motor {
  paused = true
  duration = 100
  saltos: number[] = []
  private s = 0
  get currentTime() { return this.s }
  set currentTime(t: number) { this.s = t; this.saltos.push(t); setTimeout(() => this.dispatchEvent(new Event('timeupdate'))) }
  async play() { if (this.s >= this.duration) this.s = 0; if (this.paused) { this.paused = false; setTimeout(() => this.dispatchEvent(new Event('play'))) } }
  pause() { if (!this.paused) { this.paused = true; setTimeout(() => this.dispatchEvent(new Event('pause'))) } }
}

const g = globalThis as unknown as { window?: unknown }
let antes: unknown, saltosMpv: number[]
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] })
  antes = g.window; saltosMpv = []
  g.window = { paila: { bitPerfectLoad: async () => {}, bitPerfectSeek: async (s: number) => { saltosMpv.push(s) }, bitPerfectPause: async () => {}, bitPerfectStop: async () => {} } }
})
afterEach(() => { vi.useRealTimers(); g.window = antes })

const hacer = {
  'salida normal': () => { const a = new AudioFalso(); a.currentTime = 50; a.saltos = []; void a.play(); return { real: a as Motor & EventTarget, saltos: a.saltos } },
  'alta fidelidad': () => {
    const m = new MpvMotor()
    m.load(1, 'dac', 50); m.handle({ type: 'duration', duration: 100 }); m.handle({ type: 'playing' }); m.handle({ type: 'time', time: 50, at: Date.now() })
    return { real: m as Motor & EventTarget, saltos: saltosMpv }
  },
}

describe.each(Object.entries(hacer))('arrastrar la onda de cerca, con %s', (_n, nuevo) => {
  /** El reproductor armado como en Player.tsx, y una mano. Cada píxel vale 0,1 s. */
  function armar(enPausa = false) {
    const { real, saltos } = nuevo()
    if (enPausa) real.pause()
    const e = { tema: 1, cual: real as Motor | null, boton: !enPausa, botones: [] as boolean[], lugar: 0, zoom: 0.1 }
    const alDia = () => { e.boton = !(freno.motor()?.paused ?? true); e.botones.push(e.boton); e.lugar = freno.ahora() }
    const freno: Freno = new Freno(() => e.cual, () => e.tema, alDia)
    for (const k of ['play', 'pause']) real.addEventListener(k, alDia)
    const a = new Arrastre(freno, () => e.zoom)
    const capturar = vi.fn()
    const ev = (x: number, mas = {}) => ({ button: 0, buttons: 1, pointerId: 7, clientX: x, currentTarget: { setPointerCapture: capturar }, ...mas })
    vi.advanceTimersByTime(20); e.botones = []
    return { real, saltos, e, freno, a, ev, capturar, aprieta: (x = 0) => a.aprieta(ev(x), 100), va: (x: number) => a.mueve(ev(x)) }
  }
  const pasa = (ms: number) => vi.advanceTimersByTime(ms)

  it('apretar frena; la onda va y vuelve con la mano sin pedirle nada al reproductor; soltar salta una vez y sigue', () => {
    const { real, saltos, e, freno, a, aprieta, va } = armar()
    aprieta()
    expect(real.paused).toBe(true)
    pasa(1000) // la mano quieta: no avanza (antes la música seguía)
    expect(freno.ahora()).toBeCloseTo(50, 5)
    va(-100); expect(freno.ahora()).toBeCloseTo(60, 5)
    va(200); expect(freno.ahora()).toBeCloseTo(30, 5)
    for (let x = 200; x > -50; x--) { va(x); pasa(16) }
    expect(saltos).toEqual([])
    expect(e.lugar).toBeCloseTo(freno.ahora(), 0) // el tiempo escrito también sigue la mano
    a.suelta()
    expect(saltos).toHaveLength(1)
    expect(saltos[0]).toBeCloseTo(54.9, 5)
    expect(real.paused).toBe(false)
    expect(freno.frenado()).toBe(false)
  })

  it('el botón no parpadea: el freno no se ve como una pausa', () => {
    const { e, a, aprieta, va } = armar()
    aprieta(); pasa(500); va(-30); pasa(500); a.suelta(); pasa(500)
    expect(e.botones.every(Boolean)).toBe(true)
  })

  it('en pausa: queda en pausa, en el lugar nuevo', () => {
    const { real, saltos, e, a, aprieta, va } = armar(true)
    aprieta(); va(-100); a.suelta(); pasa(500)
    expect([real.paused, e.boton]).toEqual([true, false])
    expect(saltos).toHaveLength(1)
    expect(real.currentTime).toBeCloseTo(60, 5)
  })

  it('clic sin mover: sigue, sin saltar', () => {
    const { real, saltos, a, ev, aprieta } = armar()
    aprieta(5); a.mueve(ev(5)); a.suelta(ev(5))
    expect(real.paused).toBe(false)
    expect(saltos).toEqual([])
  })

  it('soltar fuera de la ventana: el mouse queda tomado, y si el aviso no llegó, el primer movimiento sin botón suelta', () => {
    const { real, a, ev, capturar, aprieta, va } = armar()
    aprieta(); expect(capturar).toHaveBeenCalledWith(7)
    va(-10); a.mueve(ev(-500, { buttons: 0 }))
    expect(real.paused).toBe(false)
    expect(real.currentTime).toBeCloseTo(51, 5) // lo que se movió ya sin el botón no cuenta
  })

  it('perder el foco, esconder la ventana o cerrar la pantalla con el clic apretado: suelta y sigue', () => {
    for (const corte of ['blur', 'oculta', 'cierre'] as const) {
      const { real, a, aprieta, va } = armar(), v = new EventTarget(), d = Object.assign(new EventTarget(), { hidden: false })
      const cerrar = a.vigilar(v, d)
      aprieta(); va(-10); expect(real.paused).toBe(true)
      if (corte === 'blur') v.dispatchEvent(new Event('blur'))
      else if (corte === 'oculta') { d.hidden = true; d.dispatchEvent(new Event('visibilitychange')) } else cerrar()
      expect([corte, real.paused]).toEqual([corte, false])
      va(-90) // la mano sigue apretada: ya no manda
      expect(real.currentTime).toBeCloseTo(51, 5)
    }
  })

  it('barra espaciadora o play en el medio: cambia cómo queda al soltar, y el botón lo muestra; nunca suena con la mano puesta', () => {
    const { real, e, freno, a, aprieta } = armar()
    const espacio = () => { const m = freno.motor()!; if (m.paused) void m.play(); else m.pause() } // como toggle() de Player.tsx
    aprieta(); espacio(); expect([e.boton, real.paused]).toEqual([false, true])
    a.suelta(); pasa(100); expect([e.boton, real.paused]).toEqual([false, true])
    aprieta(); espacio(); expect([e.boton, real.paused]).toEqual([true, true])
    a.suelta(); pasa(100); expect([e.boton, real.paused]).toEqual([true, false])
  })

  it('una flecha o un cue en el medio mueve desde donde está la mano, y la mano sigue desde ahí', () => {
    const { real, saltos, freno, a, aprieta, va } = armar()
    aprieta(); va(-10); freno.motor()!.currentTime += 5; expect(freno.ahora()).toBeCloseTo(56, 5)
    va(-20); expect(freno.ahora()).toBeCloseTo(57, 5)
    a.suelta(); expect(real.currentTime).toBeCloseTo(57, 5); expect(saltos).toHaveLength(1)
  })

  it('la rueda acerca o aleja en el medio: la onda no pega un salto', () => {
    const { e, freno, aprieta, va } = armar()
    aprieta(); va(-100); e.zoom = 0.4; va(-101)
    expect(freno.ahora()).toBeCloseTo(60.4, 5)
  })

  it('cambia el tema (o la salida) con el clic apretado: el freno se olvida, no salta ni pausa lo nuevo, y se puede volver a apretar', () => {
    for (const que of ['tema', 'salida'] as const) {
      const { real, saltos, e, freno, a, aprieta, va } = armar()
      aprieta(); va(-10)
      const otro = new AudioFalso()
      if (que === 'tema') e.tema = 2; else e.cual = otro
      const suena = e.cual!
      void suena.play()
      va(-50); a.suelta()
      expect([que, suena.paused, freno.frenado(), saltos.length, otro.saltos.length]).toEqual([que, false, false, 0, 0])
      aprieta(); expect(suena.paused).toBe(true)
      a.suelta(); expect(suena.paused).toBe(false)
      expect(real).toBeTruthy()
    }
  })

  it('repetir el mismo tema con el clic apretado: vuelve a empezar y suena', () => {
    const { real, saltos, freno, a, aprieta, va } = armar()
    aprieta(); va(-10)
    const m = freno.dejar()!; m.currentTime = 0; void m.play()
    a.suelta()
    expect([real.paused, saltos]).toEqual([false, [0]])
  })

  it('no pasa del principio ni llega al final justo: al soltar termina solo, y vuelve apenas vuelve la mano', () => {
    const { real, freno, a, aprieta, va } = armar()
    aprieta(); va(5000); expect(freno.ahora()).toBe(0)
    va(4990); expect(freno.ahora()).toBeCloseTo(1, 5)
    va(-5000); expect(freno.ahora()).toBeCloseTo(100 - FINAL, 5)
    a.suelta()
    expect(real.paused).toBe(false)
    expect(real.currentTime).toBeCloseTo(100 - FINAL, 2) // en 100 justo, un <audio> arranca de cero
  })

  it('el otro botón, otro dedo o un tema sin duración no frenan', () => {
    const { real, a, ev, aprieta } = armar()
    a.aprieta(ev(0, { button: 2 }), 100); a.aprieta(ev(0), 0)
    expect(real.paused).toBe(false)
    aprieta(); a.suelta({ pointerId: 9 }); a.mueve(ev(-50, { pointerId: 9 }))
    expect(real.paused).toBe(true)
    a.suelta({ pointerId: 7 }); expect(real.paused).toBe(false)
  })
})

describe('en la app', () => {
  const lee = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')
  it('el reproductor se maneja siempre a través del freno, y la onda de cerca ya no salta por su cuenta', () => {
    const player = lee('Player.tsx')
    expect(player).toMatch(/const \{ freno, motor, alDia \} = useFreno\(\(\) => \(bpRef\.current\.active \? mpv : audio\.current\)/)
    // el botón sale de lo que diga el freno (`alDia`), también cuando además se anota lo pedido (ui/src/sigueSolo.ts: tests/sigue-solo.test.ts)
    expect(player).toContain("useSigueSolo(state === 'error', goNext, alDia)")
    expect(player).toContain('onPause={(e) => !bp.active && pausaDelAudio(e.currentTarget)}')
    expect(lee('GrillaZoom.tsx')).toContain('{...arrastre}')
    expect(lee('GrillaZoom.tsx')).not.toContain('onSeek')
  })
})
