// El plato del scratch (packages/shared/plato.ts), solo: lo que tiene que cumplir para que arrastrar la onda de cerca suene como un disco
// (E98, 24/12). A velocidad normal sale lo mismo que entra; para atrás, lo mismo al revés; quieta la mano, cero exacto; ningún salto entre
// muestras al empezar, frenar, invertir, salir del tramo, cambiarlo o soltar; y va detrás de la mano el rato pedido, ni más ni menos.
import { describe, expect, it } from 'vitest'
import { PLATO, Plato, RelojSonido, type Tramo } from '@paila/shared/plato'

const HZ = 48000, BLOQUE = 128

/** Números al azar repetibles (de −1 a 1). */
function azar(semilla: number) {
  let s = semilla
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1 }
}
/** Un tramo de `seg` segundos que empieza en `desde`: `f(i)` da la muestra `i` de cada canal. */
function tramo(desde: number, seg: number, f: (i: number, canal: number) => number): Tramo {
  const n = Math.round(seg * HZ), datos = new Float32Array(2 * n)
  for (let i = 0; i < n; i++) { datos[2 * i] = f(i, 0); datos[2 * i + 1] = f(i, 1) }
  return { desde, datos }
}
const ruido = (desde: number, seg: number) => { const r = azar(7); return tramo(desde, seg, () => r() * 0.8) }
/** Un tono con un piso: cortado en seco en cualquier momento, pega un salto de 0,1 o más. */
const tono = (desde: number, seg: number, signo = 1) => tramo(desde, seg, (i, c) => signo * (0.4 + 0.3 * Math.sin((2 * Math.PI * 110 * (desde * HZ + i)) / HZ + c)))
const parejo = (desde: number, seg: number) => tramo(desde, seg, () => 0.5)

/**
 * Corre el plato como lo corre el navegador: de a bloques de 128 muestras, y cada aviso de la mano le llega recién cuando su hora ya pasó.
 * `mano(t)` dice dónde está la mano; `cada`, cada cuántos ms avisa el mouse. Devuelve lo que salió por cada canal.
 */
function correr(p: Plato, desde: number, hasta: number, mano: ((t: number) => number) | null, cada = 4, alBloque?: (t: number) => void) {
  const n0 = Math.round((desde * HZ) / BLOQUE), n1 = Math.round((hasta * HZ) / BLOQUE)
  const izq = new Float32Array((n1 - n0) * BLOQUE), der = new Float32Array(izq.length)
  let aviso = Math.ceil((desde * 1000) / cada)
  for (let k = n0; k < n1; k++) {
    const t = (k * BLOQUE) / HZ
    if (mano) for (; (aviso * cada) / 1000 <= t; aviso++) p.mano((aviso * cada) / 1000, mano((aviso * cada) / 1000))
    alBloque?.(t)
    const o = (k - n0) * BLOQUE
    p.procesar(izq.subarray(o, o + BLOQUE), der.subarray(o, o + BLOQUE), t)
  }
  return { izq, der }
}
const salto = (x: Float32Array, desde = 1) => { let m = 0; for (let i = Math.max(1, desde); i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m }
const pico = (x: Float32Array, desde = 0, hasta = x.length) => { let m = 0; for (let i = Math.round(desde); i < Math.round(hasta); i++) m = Math.max(m, Math.abs(x[i])); return m }
/** Lo más que puede cambiar de una muestra a la otra el tono de arriba a la velocidad `v`, más lo que suma un fundido. */
const TOPE_SALTO = (v: number) => (0.3 * 2 * Math.PI * 110 * v) / HZ + (0.7 * 1000) / (PLATO.fundidoMs * HZ) + 1e-4

describe('el plato del scratch', () => {
  it('a velocidad normal sale lo mismo que entra, en los dos canales, y va 25 ms detrás de la mano', () => {
    const t = ruido(10, 4), p = new Plato(HZ)
    p.ponerTramo(t); p.agarrar(0, 11)
    const { izq, der } = correr(p, 0, 1.5, (s) => 11 + s)
    const ult = izq.length - 1, enTema = Math.round(p.lugar * HZ) - 10 * HZ // la muestra del tramo que salió última
    expect(p.velocidad).toBeCloseTo(1, 9)
    let dif = 0
    for (let i = ult - HZ / 2; i <= ult; i++) dif = Math.max(dif, Math.abs(izq[i] - t.datos[2 * (enTema - (ult - i))]), Math.abs(der[i] - t.datos[2 * (enTema - (ult - i)) + 1]))
    expect(dif).toBeLessThan(1e-6)
    // la mano, en el momento de esa última muestra, menos por dónde va el plato
    const atraso = (11 + ult / HZ - p.lugar) * 1000
    expect(atraso).toBeGreaterThan(PLATO.seguirMs - 0.05)
    expect(atraso).toBeLessThan(PLATO.seguirMs + 0.05)
  })

  it('para atrás sale lo mismo, dado vuelta', () => {
    const t = ruido(10, 4), p = new Plato(HZ)
    p.ponerTramo(t); p.agarrar(0, 13)
    const { izq, der } = correr(p, 0, 1.5, (s) => 13 - s)
    const ult = izq.length - 1, enTema = Math.round(p.lugar * HZ) - 10 * HZ
    expect(p.velocidad).toBeCloseTo(-1, 9)
    let dif = 0
    for (let i = ult - HZ / 2; i <= ult; i++) dif = Math.max(dif, Math.abs(izq[i] - t.datos[2 * (enTema + (ult - i))]), Math.abs(der[i] - t.datos[2 * (enTema + (ult - i)) + 1]))
    expect(dif).toBeLessThan(1e-6)
  })

  it('a otra velocidad pareja va a esa velocidad, sin bailar', () => {
    for (const vel of [0.5, -2, 4]) {
      const p = new Plato(HZ)
      p.ponerTramo(ruido(0, 20)); p.agarrar(0, 10)
      correr(p, 0, 1, (s) => 10 + vel * s)
      expect(p.velocidad).toBeCloseTo(vel, 6)
    }
  })

  it('mano quieta: cero exacto, y ningún salto al frenar', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 11)
    const quieta = correr(p, 0, 0.3, null) // apoyada sin mover: ni una muestra
    expect(pico(quieta.izq)).toBe(0)
    const { izq, der } = correr(p, 0.3, 1.2, (s) => 11 + Math.min(s, 0.7) - 0.3) // se mueve hasta los 0,7 s y frena
    expect(pico(izq, 0, 0.4 * HZ)).toBeGreaterThan(0.6) // sonaba
    expect(pico(izq, 0.55 * HZ)).toBe(0) // 150 ms después de frenar, cero de verdad
    expect(pico(der, 0.55 * HZ)).toBe(0)
    expect(salto(izq)).toBeLessThan(TOPE_SALTO(1.2))
    expect(p.velocidad).toBe(0)
    expect(p.lugar).toBeCloseTo(11.4, 9) // y quedó justo donde está la mano
  })

  it('ningún salto entre muestras al empezar, invertir, pasarse del tramo, volver, soltar en movimiento y agarrar otra vez enseguida', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 12)
    // adelante a 1×, atrás a 2×, adelante a 3× hasta salirse del tramo (termina en 14) y de vuelta para adentro
    const mano = (s: number) => (s < 0.4 ? 12 + s : s < 0.8 ? 12.4 - 2 * (s - 0.4) : s < 1.8 ? 11.6 + 3 * (s - 0.8) : 14.6 - 3 * (s - 1.8))
    const a = correr(p, 0, 2.2, mano)
    expect(salto(a.izq)).toBeLessThan(TOPE_SALTO(3.2))
    expect(salto(a.der)).toBeLessThan(TOPE_SALTO(3.2))
    const en = (s0: number, s1: number) => pico(a.izq, Math.round(s0 * HZ), Math.round(s1 * HZ))
    expect([en(0.2, 0.4), en(0.6, 0.8), en(1.2, 1.5), en(2.05, 2.2)].every((x) => x > 0.6)).toBe(true) // sonó en cada parte
    expect(en(1.7, 1.85)).toBe(0) // afuera del tramo, silencio
    // suelta en pleno movimiento y, 5 ms después (todavía se oye la cola), agarra en otro lugar y mueve
    p.soltar()
    const b = correr(p, 2.2, 2.205, mano)
    expect(pico(b.izq)).toBeGreaterThan(0.01)
    p.agarrar(2.205, 10.5)
    const c = correr(p, 2.205, 2.7, (s) => 10.5 + 1.5 * (s - 2.205))
    const todo = Float32Array.from([...a.izq.subarray(a.izq.length - 2), ...b.izq, ...c.izq])
    expect(salto(todo)).toBeLessThan(TOPE_SALTO(3.2))
    expect(pico(c.izq, 0.3 * HZ)).toBeGreaterThan(0.6)
    expect(p.lugar).toBeGreaterThan(10.5) // fue al lugar nuevo, no siguió desde el viejo
    expect(p.lugar).toBeLessThan(11.3)
  })

  it('agarrar en otro lado con la cola del anterior todavía sonando: primero termina de callar y recién después va al lugar nuevo', () => {
    // medio tramo vale +0,5 y el otro medio −0,5: saltar de uno al otro con la cola sonando sería un escalón enorme
    const p = new Plato(HZ)
    p.ponerTramo(tramo(10, 4, (i) => (i < 2 * HZ ? 0.5 : -0.5))); p.agarrar(0, 12.5)
    const a = correr(p, 0, 0.4, (s) => 12.5 + s)
    expect(pico(a.izq, 0.3 * HZ)).toBeCloseTo(0.5, 3)
    p.soltar()
    const b = correr(p, 0.4, 0.404, null)
    expect(p.volumen).toBeGreaterThan(0.1) // la cola todavía se oye
    p.agarrar(0.404, 10.5)
    const c = correr(p, 0.404, 0.8, (s) => 10.5 + (s - 0.404))
    const todo = Float32Array.from([...a.izq.subarray(a.izq.length - 2), ...b.izq, ...c.izq])
    expect(salto(todo)).toBeLessThan(0.5 / (PLATO.fundidoMs / 1000 * HZ) + 1e-4) // nada más brusco que un fundido
    expect(Math.min(...c.izq.subarray(0, 0.02 * HZ))).toBeLessThan(0) // la cola es del lugar viejo…
    expect(pico(c.izq, 0.3 * HZ)).toBeCloseTo(0.5, 3) // …y después suena el nuevo
    expect(Math.min(...c.izq.subarray(0.1 * HZ))).toBeGreaterThanOrEqual(0)
    expect(p.lugar).toBeGreaterThan(10.8)
    expect(p.lugar).toBeLessThan(10.9)
  })

  it('al arrancar después de estar quieta no pega un tirón: en los primeros 5 ms no llega a una décima de la velocidad de la mano', () => {
    const p = new Plato(HZ)
    p.ponerTramo(parejo(10, 4)); p.agarrar(0, 11)
    correr(p, 0, 0.3, null) // quieta, sin un solo aviso
    const v: number[] = []
    correr(p, 0.3, 0.4, (s) => 11 + (s - 0.3), 8, () => v.push(p.velocidad))
    const empieza = v.findIndex((x) => x > 0) // la velocidad después del primer bloque en que se movió, y la del siguiente
    expect(v[empieza]).toBeLessThan(0.05)
    expect(v[empieza + 1]).toBeLessThan(0.1)
    expect(v.at(-1)).toBeGreaterThan(0.99) // y enseguida alcanza a la mano
    expect(Math.max(...v)).toBeLessThan(1.02)
  })

  it('agarrar de nuevo, ya callado, arranca quieto: no sigue con la velocidad que traía al soltar', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 11)
    correr(p, 0, 0.5, (s) => 11 + 2 * s)
    p.soltar(); correr(p, 0.5, 0.6, null)
    expect([p.volumen, p.velocidad > 0.05]).toEqual([0, true]) // calló, y le quedó algo de la velocidad con que lo soltaron
    p.agarrar(0.6, 12.5)
    const { izq } = correr(p, 0.6, 0.9, null) // apoyada y quieta
    expect([pico(izq), p.velocidad, p.lugar]).toEqual([0, 0, 12.5])
  })

  it('dos avisos de la mano con la misma hora (el del navegador y el de React) no lo rompen: va al último', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 11)
    p.mano(0.01, 11.01); p.mano(0.01, 11.02); p.mano(0.01, 11.02); p.mano(0.005, 11.03) // y uno que llega con la hora atrasada
    const { izq, der } = correr(p, 0, 0.3, null)
    expect([izq.every(Number.isFinite), der.every(Number.isFinite), +p.lugar.toFixed(4), p.velocidad]).toEqual([true, true, 11.03, 0])
  })

  it('después de soltar no suena más, aunque la mano siga avisando', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 11)
    correr(p, 0, 0.5, (s) => 11 + s)
    p.soltar()
    const { izq } = correr(p, 0.5, 1.5, (s) => 11 + s)
    expect(salto(izq)).toBeLessThan(TOPE_SALTO(1.2))
    expect(pico(izq, 0.05 * HZ)).toBe(0) // a los 50 ms, cero exacto
    expect(pico(izq, 0, 0.02 * HZ)).toBeGreaterThan(0) // y se fue fundiendo, no de golpe
  })

  it('sin tramo, o con la mano fuera de lo que cubre, calla; cuando llega el tramo entra fundiendo', () => {
    const p = new Plato(HZ)
    p.agarrar(0, 11)
    const antes = correr(p, 0, 0.5, (s) => 11 + s)
    expect(pico(antes.izq)).toBe(0)
    p.ponerTramo(tono(10, 4)) // llegó con la mano ya en movimiento
    const { izq } = correr(p, 0.5, 1, (s) => 11 + s)
    expect(izq[0]).toBeLessThan(0.02)
    expect(pico(izq, 0.1 * HZ)).toBeGreaterThan(0.6)
    expect(salto(izq)).toBeLessThan(TOPE_SALTO(1.2))
  })

  it('cambiar de tramo en movimiento no se nota: sigue igual si traen lo mismo, y aunque trajeran otra cosa no hay salto', () => {
    const p = new Plato(HZ), q = new Plato(HZ)
    for (const x of [p, q]) { x.ponerTramo(tono(10, 4)); x.agarrar(0, 12) }
    const mano = (s: number) => 12 + s
    const cambio = (x: Plato, t: Tramo | null) => { let hecho = false; return (s: number) => { if (s >= 0.5 && !hecho) { hecho = true; x.ponerTramo(t) } } }
    const sin = correr(p, 0, 1, mano), con = correr(q, 0, 1, mano, 4, cambio(q, tono(11, 4)))
    let dif = 0
    for (let i = 0; i < sin.izq.length; i++) dif = Math.max(dif, Math.abs(sin.izq[i] - con.izq[i]))
    expect(dif).toBeLessThan(1e-6)
    for (const otro of [tono(11, 4, -1), null]) { // lo mismo dado vuelta (lo peor que puede venir), o nada (cambió el tema)
      const r = new Plato(HZ)
      r.ponerTramo(tono(10, 4)); r.agarrar(0, 12)
      const o = correr(r, 0, 1, mano, 4, cambio(r, otro))
      expect(salto(o.izq)).toBeLessThan(TOPE_SALTO(1.2) + 0.7 * 1000 / (PLATO.fundidoMs * HZ))
      if (!otro) expect(pico(o.izq, 0.6 * HZ)).toBe(0)
    }
  })

  it('muy rápido es ruido: hasta el tope suena entero, a una vez y cuarto baja a la mitad y a una vez y media calla', () => {
    const volumen = (vel: number) => {
      const p = new Plato(HZ)
      p.ponerTramo(parejo(0, 30)); p.agarrar(0, 2)
      correr(p, 0, 1, (s) => 2 + vel * s, 1)
      return p.volumen
    }
    expect(volumen(PLATO.tope * 0.98)).toBeCloseTo(1, 3)
    expect(volumen(PLATO.tope * 1.25)).toBeCloseTo(0.5, 2)
    expect(volumen(PLATO.tope * 1.51)).toBe(0)
    expect(volumen(-PLATO.tope * 1.51)).toBe(0)
  })

  it('con un mouse de verdad (un aviso cada 8 ms, en píxeles enteros) la velocidad baila poco: un 10 % con el zoom de fábrica', () => {
    // lo que se midió con el juguete: ±11 % con 25 ms de atraso; con 9 ms (lo primero que se probó), ±27 % y se oía
    const baile = (zoom: number) => {
      const p = new Plato(HZ), porPixel = zoom / 1072, vs: number[] = []
      p.ponerTramo(ruido(0, 20)); p.agarrar(0, 5)
      correr(p, 0, 2, (s) => 5 + Math.round(s / porPixel) * porPixel, 8, (t) => { if (t > 0.3) vs.push(p.velocidad) })
      const medio = vs.reduce((a, b) => a + b) / vs.length
      return { medio, desvio: Math.sqrt(vs.reduce((a, b) => a + (b - medio) ** 2, 0) / vs.length), min: Math.min(...vs), max: Math.max(...vs) }
    }
    const fabrica = baile(8), cerca = baile(3)
    expect(fabrica.medio).toBeCloseTo(1, 2)
    expect(fabrica.desvio).toBeLessThan(0.12)
    expect([fabrica.min > 0.85, fabrica.max < 1.35]).toEqual([true, true])
    expect(cerca.desvio).toBeLessThan(0.06)
  })

  it('una salida de un solo canal también anda', () => {
    const p = new Plato(HZ)
    p.ponerTramo(tono(10, 4)); p.agarrar(0, 11)
    const izq = new Float32Array(BLOQUE)
    for (let k = 0; k < 200; k++) { const t = (k * BLOQUE) / HZ; p.mano(t, 11 + t); p.procesar(izq, null, t) }
    expect(pico(izq)).toBeGreaterThan(0.05)
  })
})

describe('el reloj del sonido', () => {
  it('ubica un aviso del mouse en el reloj del sonido, por el bloque que menos esperó', () => {
    const r = new RelojSonido()
    expect(r.deAviso(1_000_000, 5)).toBe(5) // todavía no sabe nada: ahora
    // los bloques se piden de a tandas: tres juntos cada 8 ms; el último de cada tanda es el que da la hora justa, y vale ese aunque el
    // que se acaba de pedir sea el primero de otra tanda (que va dos bloques atrasado)
    for (let k = 0; k < 31; k++) r.bloque(1_000_000 + Math.floor(k / 3) * 8, (k * BLOQUE) / HZ)
    const ahora = (30 * BLOQUE) / HZ
    expect(r.deAviso(1_000_000 + 80 - 10, ahora)).toBeCloseTo(ahora - 0.010 + (2 * BLOQUE) / HZ, 6)
    expect(r.deAviso(null, ahora)).toBe(ahora)
    expect(r.deAviso(1_000_000 + 80 + 5000, ahora)).toBe(ahora) // un disparate (cambió la hora de la PC): ahora
    expect(r.deAviso(1_000_000 + 80 - 5000, ahora)).toBe(ahora)
  })

  // dormida un minuto, o un momento (prender y apagar «Alta fidelidad»); y también si justo antes el reloj había pasado de página (cada 400 bloques)
  it.each([[1000, 60_000], [1000, 200], [800, 200]])('cuando la salida despierta después de dormir, el reloj sirve desde el primer bloque: no sigue con la diferencia de antes (%i bloques, dormida %i ms)', (bloques, dormida) => {
    const r = new RelojSonido()
    let t = 0, pc = 1_000_000
    const bloque = () => { r.bloque(pc, t); t += BLOQUE / HZ; pc += (BLOQUE * 1000) / HZ }
    for (let k = 0; k < bloques; k++) bloque()
    expect(r.deAviso(pc - 5, t)).toBeCloseTo(t - 0.005, 6)
    pc += dormida // el reloj del sonido no avanzó, el de la PC sí
    bloque()
    expect(r.deAviso(pc - 5, t)).toBeCloseTo(t - 0.005, 6)
    for (let k = 0; k < 1000; k++) bloque()
    expect(r.deAviso(pc - 5, t)).toBeCloseTo(t - 0.005, 6)
  })

  it('una tanda de bloques que llega 30 ms tarde no le hace olvidar nada: sigue valiendo el que menos esperó', () => {
    const r = new RelojSonido()
    let t = 0, pc = 1_000_000
    for (let k = 0; k < 1000; k++) { r.bloque(pc, t); t += BLOQUE / HZ; pc += (BLOQUE * 1000) / HZ }
    r.bloque(pc + 30, t) // la PC estaba ocupada
    expect(r.deAviso(pc + 30 - 5, t)).toBeCloseTo(t + 0.03 - 0.005, 6)
  })

  it('se pone al día si el reloj de la PC se corre', () => {
    const r = new RelojSonido()
    for (let k = 0; k < 400; k++) r.bloque(1_000_000 + (k * BLOQUE * 1000) / HZ, (k * BLOQUE) / HZ)
    for (let k = 400; k < 1200; k++) r.bloque(1_000_100 + (k * BLOQUE * 1000) / HZ, (k * BLOQUE) / HZ) // la PC adelantó 100 ms
    const ahora = (1199 * BLOQUE) / HZ
    expect(r.deAviso(1_000_100 + ahora * 1000 - 20, ahora)).toBeCloseTo(ahora - 0.02, 6)
  })
})
