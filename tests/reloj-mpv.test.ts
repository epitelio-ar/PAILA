// La onda y la grilla se veían a saltos con «Alta fidelidad» (el autor, 23/12): mpv avisa por dónde va unas 5 veces por segundo y la
// pantalla mostraba el último aviso. Ahora, entre aviso y aviso lo calcula un reloj (shared/reloj-mpv.ts). Acá: que avance en cada
// cuadro sin ir para atrás ni pasarse, y qué hace en cada caso raro (pausa, salto, otro tema, mpv trabado, la PC dormida). A través
// de `MpvMotor`, como lo usa el reproductor. Lo que manda el proceso principal: tests/bitperfect-avisos.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitPerfectEvent } from '@paila/shared/types'
import { MpvMotor } from '../apps/paila/ui/src/bitperfect'

const w = globalThis as unknown as { window?: unknown }
let antes: unknown
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] })
  antes = w.window
  const nada = async () => {}
  w.window = { paila: { bitPerfectLoad: nada, bitPerfectSeek: nada, bitPerfectPause: nada, bitPerfectStop: nada } }
})
afterEach(() => { vi.useRealTimers(); w.window = antes })

const pasa = (ms: number) => vi.advanceTimersByTime(ms)
/** Un reproductor con el tema ya sonando desde `t` (de 100 s). */
function sonando(t = 0) {
  const m = new MpvMotor(), hora = () => Date.now()
  const di = (e: BitPerfectEvent) => m.handle(e)
  const time = (s: number, edad = 0) => di({ type: 'time', time: s, at: hora() - edad })
  const suena = (si: boolean, edad = 0) => di({ type: 'running', running: si, at: hora() - edad })
  m.load(1, 'dac', t)
  di({ type: 'duration', duration: 100 }); di({ type: 'playing', paused: m.paused }); time(t); suena(true)
  return { m, di, time, suena }
}
/** Lo que se ve en cada cuadro (60 por segundo) durante `ms`; `alCuadro` corre antes de leer, con los ms que pasaron. */
function cuadros(m: MpvMotor, ms: number, alCuadro: (ms: number) => void = () => {}) {
  const r: number[] = []
  for (let i = 1; i <= Math.round(ms / 16); i++) { pasa(16); alCuadro(i * 16); r.push(m.currentTime) }
  return r
}
const pasos = (r: number[]) => r.slice(1).map((x, i) => x - r[i])

describe('por dónde va el tema con mpv', () => {
  it('se mueve en cada cuadro, no solo con cada aviso', () => {
    const { m, time } = sonando(10)
    const r = cuadros(m, 2000, (ms) => { if (ms % 240 === 0) time(10 + ms / 1000) })
    expect(new Set(r).size).toBe(r.length) // antes: 9 lugares distintos en 125 cuadros
    for (const p of pasos(r)) expect(p).toBeCloseTo(0.016, 3)
    expect(r.at(-1)).toBeCloseTo(12, 2)
  })

  it('con avisos que tiemblan (±15 ms) no retrocede ni pega saltos, y no se separa', () => {
    const { m, time } = sonando(0)
    let n = 0
    const r = cuadros(m, 5000, (ms) => { if (ms % 208 === 0) time(ms / 1000 + (n++ % 2 ? 0.015 : -0.015)) })
    for (const p of pasos(r)) { expect(p).toBeGreaterThan(0.007); expect(p).toBeLessThan(0.025) }
    r.forEach((x, i) => expect(Math.abs(x - (i + 1) * 0.016)).toBeLessThan(0.02))
  })

  it('un aviso que llegó tarde cuenta desde que salió', () => {
    const { m, time } = sonando(0)
    pasa(400); time(0.3, 100) // hace 100 ms iba por 0,3
    pasa(300)
    expect(m.currentTime).toBeCloseTo(0.7, 3)
  })

  it('pausa: queda donde estaba el sonido cuando mpv paró, aunque el aviso llegue tarde; seguir sale de ahí', () => {
    const { m, di, time, suena } = sonando(20)
    pasa(130); m.pause()
    pasa(38); di({ type: 'pause', paused: true }); suena(false, 30) // paró a los 8 ms; el aviso tardó 30 más
    expect(m.currentTime).toBeCloseTo(20.138, 3)
    time(20.05); time(20.175) // los avisos en pausa no son de fiar: uno viejo, y el corrimiento de WASAPI (medido: unos 36 ms)
    pasa(5000)
    expect(m.currentTime).toBeCloseTo(20.138, 3)
    void m.play()
    pasa(50)
    expect(m.currentTime).toBeCloseTo(20.138, 3) // todavía no suena
    di({ type: 'pause', paused: false }); suena(true)
    pasa(100)
    expect(m.currentTime).toBeCloseTo(20.238, 3)
  })

  it('salto: queda en el lugar pedido y los avisos del lugar viejo no lo devuelven', () => {
    const { m, di, time, suena } = sonando(5)
    const vio: number[] = []
    m.addEventListener('timeupdate', () => vio.push(m.currentTime))
    pasa(200); m.currentTime = 60
    expect(m.currentTime).toBe(60)
    pasa(60); time(5.26) // el que venía en camino
    expect(m.currentTime).toBe(60)
    suena(false); time(60)
    pasa(6); di({ type: 'playing', paused: m.paused }); time(60); suena(true)
    pasa(100)
    expect(m.currentTime).toBeCloseTo(60.1, 3)
    expect(vio.every((x) => x >= 60)).toBe(true) // la barra tampoco vuelve
  })

  it('arrastrar: sigue al último lugar pedido aunque se vayan cumpliendo los anteriores', () => {
    const { m, di, time } = sonando(5)
    for (const s of [30, 40, 50]) { m.currentTime = s; pasa(80); di({ type: 'playing', paused: m.paused }); time(s - 10); expect(Math.abs(m.currentTime - s)).toBeLessThan(0.1) }
    di({ type: 'playing', paused: m.paused }); time(50); pasa(16)
    expect(m.currentTime).toBeCloseTo(50, 1)
  })

  it('un salto cuyo primer aviso llega tarde (PAILA trabada más de medio segundo): toma el lugar de verdad, no espera 2 s', () => {
    const { m, di, time, suena } = sonando(5)
    m.currentTime = 60; suena(false); pasa(10); di({ type: 'playing', paused: false }); suena(true)
    pasa(580); time(60)
    expect(m.currentTime).toBeCloseTo(60, 2)
  })

  it('un salto mueve la barra en el acto, y un salto corto no vuelve atrás con el aviso que venía en camino', () => {
    const { m, di, time } = sonando(5), barra: number[] = []
    m.addEventListener('timeupdate', () => barra.push(m.currentTime))
    m.currentTime = 5.4
    expect(barra).toEqual([5.4])
    pasa(20); time(5.02); expect(m.currentTime).toBe(5.4)
    di({ type: 'playing', paused: false }); time(5.4); pasa(100)
    expect(m.currentTime).toBeCloseTo(5.5, 3)
  })

  it('un salto que mpv rechazó: a los 2 s vuelve a donde suena de verdad', () => {
    const { m, time } = sonando(5)
    m.currentTime = 60
    pasa(1000); time(6); expect(m.currentTime).toBe(60)
    pasa(1100); time(7.1); expect(m.currentTime).toBeCloseTo(7.1, 3)
  })

  it('saltar en pausa no lo pone a andar', () => {
    const { m, di, time, suena } = sonando(5)
    m.pause(); di({ type: 'pause', paused: true }); suena(false)
    m.currentTime = 40; pasa(10); di({ type: 'playing', paused: m.paused }); time(40); pasa(3000)
    expect(m.currentTime).toBe(40)
    m.currentTime = 40.1; pasa(10); di({ type: 'playing', paused: m.paused }); time(40.1); pasa(3000) // un salto corto también
    expect(m.currentTime).toBe(40.1)
  })

  it('saltar en pausa sigue en pausa: el botón no queda como si sonara, y la barra espaciadora lo pone a andar', () => {
    const { m, di, time, suena } = sonando(5)
    m.pause(); di({ type: 'pause', paused: true }); suena(false)
    const avisos: string[] = []
    for (const k of ['play', 'pause']) m.addEventListener(k, () => avisos.push(k))
    m.currentTime = 40; pasa(10); di({ type: 'playing', paused: true }); time(40)
    expect([m.paused, avisos]).toEqual([true, []]) // antes: false y «play», así que la barra espaciadora lo «pausaba» otra vez
  })

  it('al cargar un tema, el botón muestra que suena, venga mpv de una pausa o no', () => {
    for (const enPausa of [false, true]) {
      const m = new MpvMotor(); let botón = false
      m.addEventListener('play', () => { botón = true }); m.addEventListener('pause', () => { botón = false })
      m.load(1, 'dac'); m.handle({ type: 'playing', paused: enPausa })
      if (enPausa) m.handle({ type: 'pause', paused: false }) // mpv sale de la pausa un instante después de cargar
      expect([botón, m.paused]).toEqual([true, false])
    }
  })

  it('otro tema, con carga lenta: espera en 0, sin contar los avisos del anterior ni adelantarse', () => {
    const { m, di, time, suena } = sonando(80)
    pasa(100); m.load(2, 'dac'); time(80.1); suena(false)
    expect(m.currentTime).toBe(0)
    pasa(6000)
    expect(m.currentTime).toBe(0)
    di({ type: 'playing', paused: m.paused }); time(0); suena(true); pasa(250)
    expect(m.currentTime).toBeCloseTo(0.25, 3)
  })

  it('otro tema más largo: la duración del anterior no lo frena', () => {
    const { m, di, time, suena } = sonando(50) // el anterior dura 100 s
    m.load(2, 'dac', 150); suena(false); di({ type: 'playing', paused: false }); time(150); suena(true); pasa(300)
    expect(m.currentTime).toBeCloseTo(150.3, 3)
  })

  it('PAILA suelta el archivo para escribirlo y lo retoma: va derecho a donde mpv lo retomó; en pausa sigue en pausa', () => {
    const { m, di, time, suena } = sonando(10)
    pasa(200); suena(false); di({ type: 'playing', paused: false }); time(10.05); suena(true)
    expect(m.currentTime).toBeCloseTo(10.05, 3)
    m.pause(); di({ type: 'pause', paused: true }); suena(false)
    di({ type: 'playing', paused: true }); time(10.05)
    expect(m.paused).toBe(true)
  })

  it('una corrección grande frena la onda pero no la deja quieta', () => {
    const { m, time } = sonando(10)
    pasa(400); time(10.16) // va 0,24 s adelantada
    for (const p of pasos(cuadros(m, 400))) expect(p).toBeGreaterThan(0.006)
  })

  it('no pasa de la duración, ni repartiendo una corrección; al terminar queda ahí', () => {
    const { m, di, time, suena } = sonando(99.5)
    pasa(300); time(99.7)
    const r = cuadros(m, 800)
    expect(Math.max(...r)).toBeLessThanOrEqual(100)
    for (const p of pasos(r)) expect(p).toBeGreaterThanOrEqual(0)
    suena(false); di({ type: 'ended' }); pasa(1000)
    expect(m.currentTime).toBe(100)
  })

  it('mpv se queda mudo, o la PC se duerme: no se va más de 0,6 s, y al volver toma el lugar de verdad', () => {
    const { m, time } = sonando(10)
    pasa(3_600_000)
    expect(m.currentTime).toBeCloseTo(10.6, 3)
    time(10.02)
    expect(m.currentTime).toBeCloseTo(10.02, 3)
    pasa(100)
    expect(m.currentTime).toBeCloseTo(10.12, 3)
  })

  it('sin datos (mpv deja de sonar sin pausa) espera quieto; se cierra mpv y también', () => {
    const { m, di, suena } = sonando(10)
    pasa(100); suena(false); pasa(500)
    expect(m.currentTime).toBeCloseTo(10.1, 3)
    suena(true); pasa(100); di({ type: 'lost', message: 'x' }); pasa(500)
    expect(m.currentTime).toBeCloseTo(10.2, 3)
  })
})
