// La salida del sonido del scratch (ui/src/platoSonido.ts), con una salida y un proceso principal de mentira (tests/plato-sonido-ayuda.ts):
// que copie el volumen y el aparato del reproductor, que con «Alta fidelidad» no haga nada y se duerma en el momento, que si algo
// falla se quede callada sin romper ni insistir, y que se duerma sola. Qué audio pide y cuándo: tests/plato-sonido.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../apps/paila/ui/src/plato.worklet?worker&url', () => ({ default: 'plato.js' }))

import { PlatoSonido } from '../apps/paila/ui/src/platoSonido'
import { armarFalsos, audio, ctxs, fallas, ganancia, mensajes, mpv, pedidos, respiro, tipos, tramoDe } from './plato-sonido-ayuda'

beforeEach(armarFalsos)
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('el sonido del scratch, del lado de la pantalla: la salida', () => {
  it('al prender «Alta fidelidad» con la salida abierta y la onda agarrada: calla, le saca el audio y la salida se duerme en el momento, sin esperar', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    p.agarrar(a, 7, 100); p.mano(116); mensajes.length = 0 // quedó pedido el que sigue
    p.reproductor(mpv)
    expect([tipos(), ctxs[0].state]).toEqual([['soltar', 'tramo nada'], 'suspended'])
    pedidos[1].llega(tramoDe(40)); await respiro(); p.reproductor(mpv); p.mano(117)
    expect(tipos()).toEqual(['soltar', 'tramo nada']) // lo pedido se tira, y avisarle de nuevo no hace nada
    p.reproductor(a) // volvió la salida normal: sigue dormida hasta que el mouse vuelva a la onda
    expect(ctxs[0].state).toBe('suspended')
    p.preparar(a, 7, 100)
    expect([ctxs[0].state, pedidos.length, ctxs.length]).toEqual(['running', 3, 1])
  })

  it('también si se entera recién por el mouse o por un agarre: con «Alta fidelidad» la salida que estaba abierta se duerme ya', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro()
    p.preparar(mpv, 7, 100)
    expect(ctxs[0].state).toBe('suspended')
    p.preparar(a, 7, 100)
    expect(ctxs[0].state).toBe('running')
    p.agarrar(mpv, 7, 100)
    expect(ctxs[0].state).toBe('suspended')
    p.reproductor(a); p.preparar(a, 7, 100); p.reproductor(null) // sin nada que suene, tampoco queda abierta
    expect(ctxs[0].state).toBe('suspended')
  })

  it('si la salida se estaba abriendo cuando se prendió «Alta fidelidad»: apenas abre se duerme, y no pide audio', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); p.reproductor(mpv); await respiro()
    expect([ctxs.length, ctxs[0].state, pedidos.length, mensajes.length]).toEqual([1, 'suspended', 0, 0])
  })

  it('con «Alta fidelidad» (mpv) no hace nada: ni abre la salida ni pide audio', async () => {
    const p = new PlatoSonido()
    p.preparar(mpv, 7, 100); p.agarrar(mpv, 7, 100); p.mano(101, 5); p.soltar(); await respiro()
    expect([ctxs.length, pedidos.length, mensajes.length]).toEqual([0, 0, 0])
  })

  it('pasar a «Alta fidelidad» con la onda agarrada: el agarre siguiente ya no le habla al plato', async () => {
    const p = new PlatoSonido(), a = audio()
    p.agarrar(a, 7, 100); await respiro(); p.soltar(); mensajes.length = 0
    p.agarrar(mpv, 7, 100); p.mano(101)
    expect(mensajes).toEqual([])
  })

  it('suena con el volumen del reproductor, y lo sigue si cambia o se silencia', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro()
    expect(ganancia.value).toBe(0.6)
    a.volume = 0.25; a.dispatchEvent(new Event('volumechange'))
    expect(ganancia.value).toBe(0.25)
    a.muted = true; a.dispatchEvent(new Event('volumechange'))
    expect(ganancia.value).toBe(0)
  })

  it('si el reproductor cambia de <audio>, sigue el volumen del nuevo y deja de escuchar al viejo', async () => {
    const p = new PlatoSonido(), viejo = audio(), nuevo = audio()
    p.preparar(viejo, 7, 100); await respiro()
    nuevo.volume = 0.9; p.preparar(nuevo, 7, 100)
    expect(ganancia.value).toBe(0.9)
    const toca = vi.spyOn(ganancia, 'setTargetAtTime')
    viejo.volume = 0.1; viejo.dispatchEvent(new Event('volumechange'))
    expect([ganancia.value, toca.mock.calls.length]).toEqual([0.9, 0]) // ni lo copia ni lo escucha más
    nuevo.volume = 0.4; nuevo.dispatchEvent(new Event('volumechange'))
    expect(ganancia.value).toBe(0.4)
  })

  it('suena por la salida elegida para el reproductor, y la sigue si se cambia', async () => {
    const p = new PlatoSonido(), a = audio()
    a.sinkId = 'auriculares'
    p.preparar(a, 7, 100); await respiro()
    expect(ctxs[0].opciones.sinkId).toBe('auriculares')
    a.sinkId = 'parlantes'; p.preparar(a, 7, 100)
    a.sinkId = ''; p.agarrar(a, 7, 100)
    expect(ctxs[0].salidas).toEqual(['parlantes', ''])
  })

  it('si el tramo no se pudo traer, queda mudo y no insiste con ese tema por 10 s', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(null); await respiro()
    p.preparar(a, 7, 101); p.agarrar(a, 7, 101); p.mano(102)
    expect(pedidos).toHaveLength(1)
    expect(tipos()).toEqual(['agarrar 101', 'mano 102'])
    p.soltar(); p.preparar(a, 8, 5) // otro tema sí
    expect(pedidos).toHaveLength(2)
    vi.advanceTimersByTime(10_001); p.preparar(a, 7, 101)
    expect(pedidos).toHaveLength(3)
  })

  it('si no se puede abrir la salida, no rompe nada ni insiste enseguida', async () => {
    fallas.salida = true
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); p.agarrar(a, 7, 100); p.mano(101); p.soltar(); await respiro()
    expect([ctxs.length, pedidos.length, mensajes.length]).toEqual([0, 0, 0])
    fallas.salida = false
    p.preparar(a, 7, 100); await respiro()
    expect(ctxs).toHaveLength(0)
    vi.advanceTimersByTime(10_001); p.preparar(a, 7, 100); await respiro()
    expect(ctxs).toHaveLength(1)
  })

  it('una salida que abrió pero no pudo cargar el plato se cierra (no queda una abierta por intento), y recién a los 10 s prueba de nuevo', async () => {
    fallas.plato = true
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); p.agarrar(a, 7, 100); p.mano(101); p.soltar(); await respiro()
    expect([ctxs.map((c) => c.state), pedidos.length, mensajes.length]).toEqual([['closed'], 0, 0])
    p.preparar(a, 7, 100); await respiro()
    expect(ctxs).toHaveLength(1)
    fallas.plato = false
    vi.advanceTimersByTime(10_001); p.preparar(a, 7, 100); await respiro()
    expect(ctxs.map((c) => c.state)).toEqual(['closed', 'running'])
  })

  it('sin usarse 30 s la salida se duerme, y despierta cuando el mouse vuelve; agarrada no se duerme', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro()
    vi.advanceTimersByTime(30_001)
    expect(ctxs[0].state).toBe('suspended')
    p.agarrar(a, 7, 100)
    expect(ctxs[0].state).toBe('running')
    vi.advanceTimersByTime(120_000)
    expect(ctxs[0].state).toBe('running')
    p.soltar(); vi.advanceTimersByTime(30_001)
    expect(ctxs[0].state).toBe('suspended')
  })

  it('al cerrarse la onda de cerca: calla, le saca el audio al plato, tira lo pedido y duerme la salida', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    p.agarrar(a, 7, 100); p.mano(116); mensajes.length = 0 // quedó pedido el que sigue
    p.cerrar()
    expect(tipos()).toEqual(['soltar', 'tramo nada'])
    pedidos[1].llega(tramoDe(40)); await respiro()
    expect(tipos()).toEqual(['soltar', 'tramo nada'])
    vi.advanceTimersByTime(301)
    expect(ctxs[0].state).toBe('suspended')
  })
})
