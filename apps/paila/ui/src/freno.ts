// El freno de la onda de cerca (Escuchando): mientras se la tiene apretada, el tema queda quieto y la onda sigue la mano para los dos
// lados; al soltar salta una sola vez y sigue si estaba sonando. Antes saltaba cada 80 ms y la música seguía corriendo debajo de la mano.
//
// Con la onda apretada, `Freno` ocupa el lugar del reproductor (el <audio> o mpv): `motor()` lo devuelve a él. Así, play, pausa, la barra
// espaciadora, las flechas, las teclas multimedia o un cue no se pelean con la mano: cambian en qué lugar y cómo queda al soltar. Tampoco
// se ve como una pausa: el botón muestra lo que va a pasar al soltar. Si cambia el tema o la salida, el freno se olvida solo.
import { useEffect, useRef, useState, type PointerEvent } from 'react'

/** Lo que el <audio> y `MpvMotor` tienen en común. */
export interface Motor { readonly paused: boolean; readonly duration: number; currentTime: number; play(): Promise<void>; pause(): void }

/** Arrastrando no se llega al final justo: quedan estos segundos, para que al soltar termine como siempre (un <audio> en el final arranca de cero). */
export const FINAL = 0.2
/** Cada cuánto (ms) se avisa el lugar mientras se arrastra: lo dibujan los lienzos en cada cuadro, esto es para el tiempo escrito. */
const AVISO = 80

export class Freno implements Motor {
  private real: Motor | null = null
  private tema: unknown = null
  private lugar = 0
  private total = 0
  private movido = false
  private sigue = false
  private timer: ReturnType<typeof setTimeout> | null = null

  /** `cual`: lo que suena de verdad; `temaActual`: qué tema es; `cambio`: algo que se ve cambió (si suena, o el lugar). */
  constructor(private cual: () => Motor | null, private temaActual: () => unknown, private cambio: () => void) {}

  /** Con qué se maneja lo que suena: el freno si la onda está apretada; si no, el reproductor. */
  motor = (): Motor | null => (this.frenado() ? this : this.cual())
  /** Por dónde va: la mano, si la onda está apretada. */
  ahora = (): number => this.motor()?.currentTime ?? 0
  frenado(): boolean {
    if (this.real && (this.temaActual() !== this.tema || this.cual() !== this.real)) this.dejar()
    return !!this.real
  }

  /** Aprietan la onda: frena si estaba sonando. */
  frenar(total: number): boolean {
    const a = this.cual()
    if (!a || this.frenado()) return false
    Object.assign(this, { tema: this.temaActual(), lugar: a.currentTime, total, movido: false, sigue: !a.paused })
    this.real = a
    if (this.sigue) a.pause()
    return true
  }
  /** Sueltan: va al lugar nuevo (si se movió) y sigue, si estaba sonando o si en el medio pidieron play. */
  soltar() {
    if (!this.frenado()) return
    const a = this.real!
    this.real = null
    if (this.movido) a.currentTime = this.lugar
    if (this.sigue) void a.play().catch(() => {})
    this.cambio()
  }
  /** Lo que suena arranca de otra manera (otro tema, otra salida, repetir): el freno ya no manda. Devuelve el reproductor de verdad. */
  dejar(): Motor | null {
    if (this.real) { this.real = null; this.cambio() }
    return this.cual()
  }

  get paused() { return !this.sigue }
  get duration() { return this.real?.duration ?? NaN }
  get currentTime() { return this.lugar }
  set currentTime(s: number) {
    const d = this.duration, fin = (Number.isFinite(d) ? d : this.total) - FINAL
    this.lugar = Math.max(0, Math.min(fin, s)); this.movido = true
    this.timer ??= setTimeout(() => { this.timer = null; this.cambio() }, AVISO)
  }
  async play() { this.sigue = true; this.cambio() }
  pause() { this.sigue = false; this.cambio() }
}

/** El freno del reproductor. `alSonar` y `alLugar` reciben si suena y por dónde va, cada vez que cambia algo. */
export function useFreno(cual: () => Motor | null, tema: () => unknown, alSonar: (si: boolean) => void, alLugar: (s: number) => void) {
  const ref = useRef({ cual, tema, alSonar, alLugar })
  ref.current = { cual, tema, alSonar, alLugar }
  const [r] = useState(() => {
    const alDia = () => { ref.current.alSonar(!(freno.motor()?.paused ?? true)); ref.current.alLugar(freno.ahora()) }
    const freno: Freno = new Freno(() => ref.current.cual(), () => ref.current.tema(), alDia)
    return { freno, motor: freno.motor, alDia }
  })
  return r
}

type Puntero = Pick<PointerEvent<HTMLElement>, 'button' | 'buttons' | 'pointerId' | 'clientX'> & { currentTarget: { setPointerCapture(id: number): void } }

/** La mano sobre la onda: de los eventos del mouse al freno. `segundosPorPixel`: cuánto vale mover un píxel (cambia con el zoom). */
export class Arrastre {
  private id: number | null = null
  private x = 0
  constructor(private freno: Freno, private segundosPorPixel: () => number) {}

  aprieta = (e: Puntero, total: number) => {
    if (e.button !== 0 || !(total > 0) || this.id != null) return
    e.currentTarget.setPointerCapture(e.pointerId) // el mouse es de la onda aunque salga de la ventana
    if (this.freno.frenar(total)) { this.id = e.pointerId; this.x = e.clientX }
  }
  /** A la izquierda adelanta, como en Rekordbox. Se cuenta de a pasos: así el zoom o una flecha en el medio no pegan un salto. */
  mueve = (e: Puntero) => {
    if (e.pointerId !== this.id) return
    if (!(e.buttons & 1)) { this.suelta(); return } // soltó donde no nos enteramos
    if (!this.freno.frenado()) return // cambió el tema: hasta que vuelva a apretar, nada
    const dx = e.clientX - this.x
    this.x = e.clientX
    if (dx) this.freno.currentTime -= dx * this.segundosPorPixel()
  }
  /** Soltó, o el sistema cortó el arrastre (otra ventana, la pantalla que se cierra…). */
  suelta = (e?: { pointerId?: number }) => {
    if (this.id == null || (e?.pointerId != null && e.pointerId !== this.id)) return
    this.id = null
    this.freno.soltar()
  }
  /** Lo que corta el arrastre sin que el mouse avise. Devuelve cómo dejar de escuchar, que también suelta: nunca queda frenado. */
  vigilar(ventana: EventTarget, documento: EventTarget & { hidden: boolean }) {
    const blur = () => this.suelta(), oculta = () => { if (documento.hidden) this.suelta() }
    ventana.addEventListener('blur', blur); documento.addEventListener('visibilitychange', oculta)
    return () => { ventana.removeEventListener('blur', blur); documento.removeEventListener('visibilitychange', oculta); this.suelta() }
  }
}

/** Lo que va en el elemento que se arrastra. */
export function useArrastre(freno: Freno, total: number, segundosPorPixel: () => number) {
  const ref = useRef(segundosPorPixel)
  ref.current = segundosPorPixel
  const [a] = useState(() => new Arrastre(freno, () => ref.current()))
  useEffect(() => a.vigilar(window, document), [a])
  return { onPointerDown: (e: PointerEvent<HTMLElement>) => a.aprieta(e, total), onPointerMove: a.mueve, onPointerUp: a.suelta, onPointerCancel: a.suelta, onLostPointerCapture: a.suelta }
}
