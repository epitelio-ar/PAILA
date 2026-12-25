// El sonido del scratch del lado de la pantalla (ui/src/platoSonido.ts), con una salida de sonido y un proceso principal de mentira
// (tests/plato-sonido-ayuda.ts): qué audio pide y cuándo, cómo le llega al plato, y que jamás le llegue el audio de otro tema.
// La salida (volumen, aparato, «Alta fidelidad», fallas, dormir): tests/plato-sonido-salida.test.ts. El motor: tests/plato.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../apps/paila/ui/src/plato.worklet?worker&url', () => ({ default: 'plato.js' }))

import { PlatoSonido } from '../apps/paila/ui/src/platoSonido'
import { armarFalsos, audio, ctxs, listos, mensajes, partes, pedidos, respiro, soltados, tipos, tramoDe } from './plato-sonido-ayuda'

beforeEach(armarFalsos)
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('el sonido del scratch, del lado de la pantalla', () => {
  it('con el mouse sobre la onda abre la salida y trae 40 s de alrededor de lo que suena; cuando llegan, se los pasa al plato', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100.7); await respiro()
    expect(ctxs).toHaveLength(1)
    expect(ctxs[0].opciones.latencyHint).toBe('interactive')
    expect(pedidos.map(({ id, desde, segundos, hz }) => ({ id, desde, segundos, hz }))).toEqual([{ id: 7, desde: 80, segundos: 40, hz: 48000 }])
    expect(mensajes).toEqual([])
    pedidos[0].llega(tramoDe(40)); await respiro()
    expect(tipos()).toEqual(['tramo 80'])
  })

  it('el audio viene de a partes de un segundo y recién entero se le pasa al plato, igual al que salió', async () => {
    const p = new PlatoSonido(), a = audio(), sonido = tramoDe(40).map((_, i) => Math.sin(i))
    p.preparar(a, 7, 100); await respiro()
    pedidos[0].llega(sonido.slice()); await respiro()
    expect(partes).toHaveLength(40)
    expect(partes.every(([llave, desde, cuantos], i) => llave === 1 && desde === i * 96000 && cuantos === 96000)).toBe(true)
    expect(mensajes).toHaveLength(1)
    expect(mensajes[0].tramo!.datos).toEqual(sonido)
  })

  it('uno más corto (el tema termina) también llega entero; si una parte no viene, no se le pasa nada al plato', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 290); await respiro()
    pedidos[0].llega(tramoDe(29.3)); await respiro()
    expect(partes.at(-1)).toEqual([1, 29 * 96000, Math.round(0.3 * 96000)])
    expect(mensajes[0].tramo!.datos.length).toBe(Math.round(29.3 * 96000))
    mensajes.length = 0
    p.preparar(a, 8, 100); pedidos[1].llega(tramoDe(40)); listos.delete(2) // el proceso principal ya lo soltó: lo pisó otro pedido
    await respiro()
    expect(mensajes).toEqual([])
  })

  it('mientras lo que tiene alcance no pide más; cuando al tema le quedan menos de 8 s de tramo, pide el que sigue (uno solo)', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    for (const s of [101, 105, 111.9]) p.preparar(a, 7, s)
    expect(pedidos).toHaveLength(1)
    p.preparar(a, 7, 112.5); p.preparar(a, 7, 113)
    expect(pedidos.map((x) => x.desde)).toEqual([80, 92])
  })

  it('al principio y al final del tema no pide de más: el tramo que llega hasta el borde alcanza', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 3); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    p.preparar(a, 7, 0); p.preparar(a, 7, 1)
    expect(pedidos.map((x) => x.desde)).toEqual([0])
    p.preparar(a, 7, 290); pedidos[1].llega(tramoDe(30)); await respiro() // el tema dura 300: salieron 30 s y no 40
    p.preparar(a, 7, 296); p.preparar(a, 7, 299.8)
    expect(pedidos.map((x) => x.desde)).toEqual([0, 270])
  })

  it('agarrar apoya la mano en el plato, cada movimiento le llega con la hora de la PC, y soltar lo calla', async () => {
    vi.setSystemTime(Date.now() + 5000) // el reloj de los avisos del mouse y la hora de la PC no coinciden: se mide la diferencia
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro(); mensajes.length = 0
    p.agarrar(a, 7, 100.5)
    p.mano(100.6, performance.now() - 4); p.mano(100.7)
    p.soltar(); p.mano(100.8); p.soltar()
    expect(tipos()).toEqual(['agarrar 100.5', 'mano 100.6', 'mano 100.7', 'soltar'])
    expect(Math.abs(mensajes[1].hora! - (Date.now() - 4))).toBeLessThan(2)
    expect(mensajes[2].hora).toBeNull()
  })

  it('con la onda agarrada, cuando la mano llega a 5 s del borde del tramo pide el que sigue, alrededor de la mano', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    p.agarrar(a, 7, 100)
    p.mano(110); p.mano(114.9); p.mano(86)
    expect(pedidos).toHaveLength(1)
    p.mano(84.5)
    expect(pedidos.map((x) => x.desde)).toEqual([80, 64])
  })

  it('agarrar sin que el mouse haya pasado antes: frena mudo, y el sonido entra cuando llega el tramo', async () => {
    const p = new PlatoSonido(), a = audio()
    p.agarrar(a, 7, 100); p.mano(100.2) // la salida todavía se está abriendo
    expect(mensajes).toEqual([])
    await respiro()
    expect(tipos()).toEqual(['agarrar 100.2'])
    pedidos[0].llega(tramoDe(40)); await respiro()
    expect(tipos()).toEqual(['agarrar 100.2', 'tramo 80'])
  })

  it('jamás suena el audio de otro tema: al agarrar otro se lo saca al plato antes de apoyar la mano, y el tramo viejo que llega tarde se tira', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro(); mensajes.length = 0
    p.preparar(a, 7, 113) // quedó pedido otro del tema 7…
    p.agarrar(a, 8, 20) // …y cambió el tema
    expect(tipos()).toEqual(['tramo nada', 'agarrar 20'])
    pedidos[1].llega(tramoDe(40)); await respiro() // el del tema 7, tarde
    expect(tipos()).toEqual(['tramo nada', 'agarrar 20'])
    expect(pedidos[2]).toMatchObject({ id: 8, desde: 0 })
    pedidos[2].llega(tramoDe(40)); await respiro()
    expect(tipos()).toEqual(['tramo nada', 'agarrar 20', 'tramo 0'])
  })

  it('el audio de otro tema no sirve aunque cubra el mismo lugar: con el mouse encima de otro tema, pide el suyo', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro(); pedidos[0].llega(tramoDe(40)); await respiro()
    p.preparar(a, 8, 100)
    expect(pedidos.map(({ id, desde }) => [id, desde])).toEqual([[7, 80], [8, 80]])
  })

  it('cerrar la onda de cerca con un tramo a medio traer: no se trae lo que falta y se avisa que no quede guardado', async () => {
    const p = new PlatoSonido(), a = audio()
    p.preparar(a, 7, 100); await respiro()
    pedidos[0].llega(tramoDe(40)); p.cerrar(); await respiro()
    expect([partes.length, soltados, mensajes.length]).toEqual([0, [1], 0])
  })

})
