// El sonido del scratch de la onda de cerca (E98), del lado de la pantalla: abre la salida (Web Audio) con el plato adentro
// (plato.worklet.ts), le trae el tramo del tema de alrededor de la mano (lo decodifica ffmpeg en el proceso principal, de a 40 s: nunca el
// tema entero) y le pasa los avisos del freno (freno.ts). Suena por la misma salida y con el mismo volumen que el reproductor: los copia
// del <audio> que frena. Con «Alta fidelidad» (mpv) no hace nada: ahí arrastrar sigue frenando en silencio, y si la salida estaba
// abierta se duerme en el momento (mpv quiere el aparato para él solo).
//
// Si algo falla (no hay aparato, el tramo no llegó o el formato no se abre), no suena y nada más: queda el freno mudo.
import { useEffect } from 'react'
import { NOMBRE_PLATO } from '@paila/shared/plato'
import type { Freno, Motor, Sonador } from './freno'
import type { AlPlato, Medida } from './plato.worklet'

/** Cuánto audio se trae por vez (segundos) y cuánto de eso queda antes del lugar pedido. */
const TRAMO = 40, ANTES = 20
/** Con el mouse encima, se trae otro tramo si de algún lado quedan menos de estos segundos; con la onda agarrada, si quedan menos de `BORDE`. */
const MARGEN = 8, BORDE = 5
/** Sin usarse por este rato (ms), la salida se duerme: no gasta nada hasta que el mouse vuelve a la onda. */
const DESCANSO = 30_000
/** El tramo viene del proceso principal de a partes de este largo (segundos): entero, la pantalla se clava mientras lo recibe. */
const PARTE = 1
/** Si no se pudo (abrir la salida, o traer el tramo de un tema), no se insiste antes de este rato (ms). */
const REINTENTO = 10_000

interface Cubierto { id: number; desde: number; hasta: number; final: boolean }
type CtxConSalida = AudioContext & { sinkId?: string | { type: string }; setSinkId?: (id: string) => Promise<void> }
const esAudio = (m: Motor): m is Motor & HTMLAudioElement => typeof HTMLAudioElement !== 'undefined' && m instanceof HTMLAudioElement

export class PlatoSonido implements Sonador {
  private ctx: CtxConSalida | null = null
  private nodo: AudioWorkletNode | null = null
  private gan: GainNode | null = null
  private armando: Promise<void> | null = null
  private fallo = -Infinity
  private audio: HTMLAudioElement | null = null
  /** El tramo que tiene el plato, el que está pedido y el tema cuyo tramo no se pudo traer (y hasta cuándo no se insiste). */
  private puesto: Cubierto | null = null
  private pedido: Cubierto | null = null
  private sinTramo: { id: number; hasta: number } | null = null
  /** El tema agarrado y dónde está la mano. */
  private agarrado: number | null = null
  private lugar = 0
  /** Lo último que se pidió tener a mano con el mouse encima (por si la salida todavía se estaba abriendo). */
  private cerca: { id: number; lugar: number } | null = null
  private descanso: ReturnType<typeof setTimeout> | null = null
  /** La diferencia entre el reloj de los avisos del mouse y la hora de la PC (ms), y cuándo se midió. */
  private dReloj = 0
  private medido = -Infinity
  /** Lo que suena no es el <audio> (es «Alta fidelidad»). */
  private ajeno = false
  private alMedir: ((m: Medida) => void) | null = null

  reproductor(real: Motor | null) {
    const ajeno = !real || !esAudio(real)
    if (ajeno && !this.ajeno) { this.vaciar(); this.dormir() } // ni un rato abierta: no por reloj
    this.ajeno = ajeno
  }

  preparar(real: Motor, tema: unknown, lugar: number) {
    this.reproductor(real)
    if (this.ajeno || typeof tema !== 'number') return
    this.cerca = { id: tema, lugar }
    this.despertar(real as Motor & HTMLAudioElement)
    this.cubrir(tema, lugar, MARGEN)
  }

  agarrar(real: Motor, tema: unknown, lugar: number) {
    this.reproductor(real)
    if (!esAudio(real) || typeof tema !== 'number') { this.agarrado = null; return }
    this.agarrado = tema; this.lugar = lugar
    this.despertar(real)
    this.empezar()
  }

  mano(lugar: number, cuando?: number) {
    if (this.agarrado == null) return
    this.lugar = lugar
    this.decir({ tipo: 'mano', lugar, hora: cuando == null ? null : performance.timeOrigin + cuando + this.dReloj })
    this.cubrir(this.agarrado, lugar, BORDE)
  }

  soltar() {
    if (this.agarrado == null) return
    this.agarrado = null
    this.decir({ tipo: 'soltar' })
    this.dormirDespues()
  }

  /** La onda de cerca ya no está a la vista: calla, suelta el audio que tenía y duerme la salida. */
  cerrar() {
    this.vaciar()
    this.dormirDespues(300)
  }

  /** Calla, tira lo pedido y le saca el audio al plato. */
  private vaciar() {
    this.soltar()
    this.pedido = this.cerca = null
    if (this.puesto) { this.puesto = null; this.decir({ tipo: 'tramo', tramo: null }) }
  }

  /** Para las pruebas en la app (scripts/probar-scratch-app.ts): el plato cuenta por dónde va y cuánto suena. */
  medir(f: ((m: Medida) => void) | null) { this.alMedir = f; this.decir({ tipo: 'medir', si: !!f }) }

  /** Le dice al plato que la mano está apoyada, y trae lo que falte. Se llama al agarrar y, si la salida recién se abre, cuando queda lista. */
  private empezar() {
    if (!this.nodo) return
    if (this.agarrado == null) { if (this.cerca) this.cubrir(this.cerca.id, this.cerca.lugar, MARGEN); return }
    if (this.puesto && this.puesto.id !== this.agarrado) { this.puesto = null; this.decir({ tipo: 'tramo', tramo: null }) } // jamás el audio de otro tema
    this.decir({ tipo: 'agarrar', lugar: this.lugar })
    this.cubrir(this.agarrado, this.lugar, BORDE)
  }

  private decir(m: AlPlato, pasar: Transferable[] = []) { this.nodo?.port.postMessage(m, pasar) }

  /** Abre la salida si hace falta, la despierta y la deja con el volumen y el aparato del reproductor. */
  private despertar(audio: HTMLAudioElement) {
    if (audio !== this.audio) {
      this.audio?.removeEventListener('volumechange', this.volumen)
      audio.addEventListener('volumechange', this.volumen)
      this.audio = audio
    }
    const ahora = performance.now()
    if (ahora - this.medido > 5000) { this.medido = ahora; this.dReloj = diferenciaDeRelojes() }
    if (!this.ctx && !this.armando && ahora - this.fallo > REINTENTO) {
      this.armando = this.armar(audio).then(() => { this.empezar() }, () => { this.fallo = performance.now(); void this.ctx?.close().catch(() => {}); this.ctx = null; this.nodo = null; this.gan = null })
        .finally(() => { this.armando = null })
    }
    const ctx = this.ctx
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    this.volumen()
    const quiere = (audio as HTMLAudioElement & { sinkId?: string }).sinkId ?? ''
    // (una salida sin aparato, la de las pruebas, no es un texto: se deja como está)
    if (ctx.setSinkId && typeof ctx.sinkId === 'string' && ctx.sinkId !== quiere) void ctx.setSinkId(quiere).catch(() => {})
    this.dormirDespues()
  }

  private async armar(audio: HTMLAudioElement) {
    const sinkId = (audio as HTMLAudioElement & { sinkId?: string }).sinkId
    const ctx: CtxConSalida = this.ctx = new AudioContext({ latencyHint: 'interactive', ...(sinkId ? { sinkId } : {}) } as AudioContextOptions)
    const { default: url } = await import('./plato.worklet?worker&url')
    await ctx.audioWorklet.addModule(url)
    const nodo = new AudioWorkletNode(ctx, NOMBRE_PLATO, { numberOfInputs: 0, outputChannelCount: [2] })
    this.gan = new GainNode(ctx, { gain: audio.muted ? 0 : audio.volume })
    nodo.connect(this.gan).connect(ctx.destination)
    nodo.port.onmessage = (e: MessageEvent<Medida>) => this.alMedir?.(e.data)
    this.nodo = nodo
    if (this.alMedir) this.decir({ tipo: 'medir', si: true })
    this.dormirDespues()
  }

  /** El volumen del reproductor, que es el del scratch. */
  private volumen = () => {
    const a = this.audio
    if (a && this.gan && this.ctx) this.gan.gain.setTargetAtTime(a.muted ? 0 : a.volume, this.ctx.currentTime, 0.015)
  }

  private dormirDespues(ms = DESCANSO) {
    if (this.descanso) clearTimeout(this.descanso)
    this.descanso = setTimeout(() => this.dormir(), ms)
  }
  private dormir() {
    if (this.descanso) { clearTimeout(this.descanso); this.descanso = null }
    if (this.agarrado == null) void this.ctx?.suspend().catch(() => {})
  }

  /** Que el plato tenga audio del tema `id` hasta `margen` segundos a cada lado de `lugar`. Si no lo tiene ni está pedido, lo pide. */
  private cubrir(id: number, lugar: number, margen: number) {
    const hz = this.nodo && this.ctx?.sampleRate
    if (!hz) return
    const cubre = (t: Cubierto | null) => !!t && t.id === id && lugar >= t.desde && (t.desde === 0 || lugar - t.desde >= margen) && (t.final ? lugar <= t.hasta + margen : t.hasta - lugar >= margen)
    if (cubre(this.puesto) || cubre(this.pedido)) return
    if (this.sinTramo && this.sinTramo.id === id && performance.now() < this.sinTramo.hasta) return
    const desde = Math.max(0, Math.floor(lugar - ANTES))
    const p: Cubierto = this.pedido = { id, desde, hasta: desde + TRAMO, final: false }
    this.traer(id, desde, hz, () => this.pedido === p).then((datos) => {
      if (this.pedido !== p) return // ya se pidió otro
      this.pedido = null
      if (!datos) { this.sinTramo = { id, hasta: performance.now() + REINTENTO }; return }
      const seg = datos.length / 2 / hz
      this.puesto = { id, desde, hasta: desde + seg, final: seg < TRAMO - 0.5 }
      this.decir({ tipo: 'tramo', tramo: { desde, datos } }, [datos.buffer])
    }, () => { if (this.pedido === p) { this.pedido = null; this.sinTramo = { id, hasta: performance.now() + REINTENTO } } })
  }

  /** Pide el tramo y lo va juntando de a partes. null si no se pudo o si a mitad de camino dejó de hacer falta (`sirve`). */
  private async traer(id: number, desde: number, hz: number, sirve: () => boolean): Promise<Float32Array<ArrayBuffer> | null> {
    const t = await window.paila.tramo(id, desde, TRAMO, hz)
    if (!t || t.numeros < 8) return null
    const datos = new Float32Array(t.numeros), paso = Math.round(PARTE * hz) * 2
    for (let i = 0; i < t.numeros; i += paso) {
      if (!sirve()) { void window.paila.tramoSoltar(t.llave).catch(() => {}); return null } // que no quede guardado allá
      const parte = await window.paila.tramoParte(t.llave, i, Math.min(paso, t.numeros - i))
      if (!parte) return null
      datos.set(parte, i)
    }
    return datos
  }
}

/** Cuánto hay que sumarle al reloj de los avisos del mouse (`performance`) para tener la hora de la PC (`Date.now()`), que es la que ve el plato. */
function diferenciaDeRelojes(): number {
  let m = -Infinity
  // la hora de la PC viene en ms enteros: mirando un rato corto (2 ms, con un tope de vueltas por las dudas), la mayor diferencia es la verdadera
  for (let i = 0, t0 = performance.now(); i < 20_000 && performance.now() - t0 < 2; i++) m = Math.max(m, Date.now() - (performance.timeOrigin + performance.now()))
  return m
}

let unico: PlatoSonido | null = null
/** Mientras la onda de cerca está a la vista, arrastrarla suena. */
export function usePlato(freno: Freno) {
  useEffect(() => {
    const p = unico ??= new PlatoSonido()
    freno.plato = p
    freno.mirar()
    return () => { p.cerrar(); if (freno.plato === p) freno.plato = null }
  }, [freno])
}
