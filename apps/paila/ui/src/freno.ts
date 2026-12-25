// El freno de la onda de cerca (Escuchando): mientras se la tiene apretada, el tema queda quieto y la onda sigue la mano para los dos
// lados; al soltar salta una sola vez y sigue si estaba sonando. Antes saltaba cada 80 ms y la música seguía corriendo debajo de la mano.
//
// Con la onda apretada, `Freno` ocupa el lugar del reproductor (el <audio> o mpv): `motor()` lo devuelve a él. Así, play, pausa, la barra
// espaciadora, las flechas, las teclas multimedia o un cue no se pelean con la mano: cambian en qué lugar y cómo queda al soltar. Tampoco
// se ve como una pausa: el botón muestra lo que va a pasar al soltar. Si cambia el tema o la salida, el freno se olvida solo.
//
// Desde la 1.1.15, apretada suena siguiendo la mano, como un disco (E98): el freno le pasa el lugar a un «plato» (`Sonador`, que pone
// la onda de cerca: platoSonido.ts). El plato suena solo entre apretar y soltar; si no puede (todavía no llegó el audio, es alta
// fidelidad, no hay aparato), no hace nada y queda el freno mudo de la 1.1.14. La música de siempre la sigue tocando el reproductor.
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

/** Lo que el <audio> y `MpvMotor` tienen en común. */
export interface Motor { readonly paused: boolean; readonly duration: number; currentTime: number; play(): Promise<void>; pause(): void }

/** Arrastrando no se llega al final justo: quedan estos segundos, para que al soltar termine como siempre (un <audio> en el final arranca de cero). */
export const FINAL = 0.2
/** Cada cuánto (ms) se avisa el lugar mientras se arrastra: lo dibujan los lienzos en cada cuadro, esto es para el tiempo escrito. */
const AVISO = 80
/** Cada cuánto (ms) se mira, con el mouse sobre la onda, que el sonido de alrededor siga a mano (el tema avanza). */
const RONDA = 1000
/**
 * En pausa y con el mouse quieto sobre la onda este rato (ms), se deja de mirar hasta que se mueva: así la salida del plato se duerme
 * (platoSonido.ts) y no queda un sonido abierto para siempre, que no deja dormir a la PC. Sonando no importa: ya hay uno abierto.
 */
const QUIETO = 20_000

/** Lo que suena mientras se arrastra. Nunca frena ni mueve el tema: de eso se ocupa el freno. */
export interface Sonador {
  /** El mouse anda sobre la onda: ir trayendo el sonido de alrededor de `lugar`, por si la agarra. */
  preparar(real: Motor, tema: unknown, lugar: number): void
  /** Apretaron la onda en `lugar` (el reproductor ya está frenado). */
  agarrar(real: Motor, tema: unknown, lugar: number): void
  /** La mano está en `lugar`. `cuando`: la hora del aviso del mouse (ms, la de `event.timeStamp`). */
  mano(lugar: number, cuando?: number): void
  /** Soltaron, o el freno dejó de mandar: calla ya. */
  soltar(): void
  /** Lo que suena ahora es `real` (se avisa cada vez que el reproductor se entera de algo): si ya no es el <audio>, el plato no deja nada abierto. */
  reproductor(real: Motor | null): void
}

export class Freno implements Motor {
  private real: Motor | null = null
  private tema: unknown = null
  private lugar = 0
  private total = 0
  private movido = false
  private sigue = false
  private timer: ReturnType<typeof setTimeout> | null = null
  /** El plato, mientras la onda de cerca está a la vista. */
  plato: Sonador | null = null
  /**
   * Por dónde anda el mouse en la ventana (`esta`: no se fue). Lo anota `useFreno`, que vive lo que el reproductor. La onda de cerca se
   * desarma y se arma de nuevo en cada tema: si el mouse ya estaba encima y quieto, nadie le avisa «entró», y así sabe que lo tiene encima.
   */
  readonly mouse = { x: 0, y: 0, esta: false }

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

  /** Le cuenta al plato qué es lo que suena (el <audio> o «Alta fidelidad»). */
  mirar() { this.plato?.reproductor(this.cual()) }
  /** El mouse anda sobre la onda sin apretar: que el plato tenga a mano el sonido de ese lugar. */
  acercar() {
    const a = this.cual()
    if (a && !this.frenado()) this.plato?.preparar(a, this.temaActual(), a.currentTime)
  }
  /** Aprietan la onda: frena si estaba sonando. */
  frenar(total: number): boolean {
    const a = this.cual()
    if (!a || this.frenado()) return false
    Object.assign(this, { tema: this.temaActual(), lugar: a.currentTime, total, movido: false, sigue: !a.paused })
    this.real = a
    if (this.sigue) a.pause()
    this.plato?.agarrar(a, this.tema, this.lugar)
    return true
  }
  /** Sueltan: va al lugar nuevo (si se movió) y sigue, si estaba sonando o si en el medio pidieron play. */
  soltar() {
    if (!this.frenado()) return
    const a = this.real!
    this.real = null
    this.plato?.soltar()
    if (this.movido) a.currentTime = this.lugar
    if (this.sigue) void a.play().catch(() => {})
    this.cambio()
  }
  /** Lo que suena arranca de otra manera (otro tema, otra salida, repetir): el freno ya no manda. Devuelve el reproductor de verdad. */
  dejar(): Motor | null {
    if (this.real) { this.real = null; this.plato?.soltar(); this.cambio() }
    return this.cual()
  }

  get paused() { return !this.sigue }
  get duration() { return this.real?.duration ?? NaN }
  get currentTime() { return this.lugar }
  set currentTime(s: number) { this.ir(s) }
  /** La mano (o una flecha, o un cue) lleva el tema a `s`. `cuando`: la hora del aviso del mouse, si fue la mano. */
  ir(s: number, cuando?: number) {
    const d = this.duration, fin = (Number.isFinite(d) ? d : this.total) - FINAL
    this.lugar = Math.max(0, Math.min(fin, s)); this.movido = true
    this.plato?.mano(this.lugar, cuando)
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
  useEffect(() => { r.freno.mirar() }) // después de cada vez que el reproductor se entera de algo (prender «Alta fidelidad», por ejemplo)
  useEffect(() => {
    const m = r.freno.mouse
    const mueve = (e: Event) => { const p = e as globalThis.PointerEvent; m.x = p.clientX; m.y = p.clientY; m.esta = p.pointerType !== 'touch' }
    const sale = (e: Event) => { if (!(e as MouseEvent).relatedTarget) m.esta = false } // salió de la ventana
    window.addEventListener('pointermove', mueve, { capture: true, passive: true }); window.addEventListener('mouseout', sale)
    return () => { window.removeEventListener('pointermove', mueve, { capture: true }); window.removeEventListener('mouseout', sale); m.esta = false }
  }, [r])
  return r
}

type Puntero = Pick<PointerEvent<HTMLElement>, 'button' | 'buttons' | 'pointerId' | 'clientX'> & { currentTarget: { setPointerCapture(id: number): void } }
/** Un aviso de que el mouse se movió: el de React (uno por cuadro) o el del navegador sin esperar al cuadro (`pointerrawupdate`). */
type Movida = { pointerId: number; buttons: number; clientX: number; timeStamp?: number }

/** La mano sobre la onda: de los eventos del mouse al freno. `segundosPorPixel`: cuánto vale mover un píxel (cambia con el zoom). */
export class Arrastre {
  private id: number | null = null
  private x = 0
  private ronda: ReturnType<typeof setInterval> | null = null
  private visto = 0
  constructor(private freno: Freno, private segundosPorPixel: () => number) {}

  /** El mouse entró a la onda o salió. Mientras está encima, se tiene a mano el sonido de alrededor (el tema avanza: se mira cada tanto). */
  cerca = (si: boolean) => {
    if (this.ronda) { clearInterval(this.ronda); this.ronda = null }
    if (!si) return
    this.visto = Date.now()
    this.freno.acercar()
    this.ronda = setInterval(() => { if (!(this.freno.motor()?.paused ?? true) || Date.now() - this.visto < QUIETO) this.freno.acercar() }, RONDA)
  }
  /** El mouse se movió sobre la onda sin apretar: sigue interesado. Si venía quieto, se vuelve a mirar ya. */
  private anda() {
    if (!this.ronda) return
    const dormido = Date.now() - this.visto >= QUIETO
    this.visto = Date.now()
    if (dormido) this.freno.acercar()
  }

  aprieta = (e: Puntero, total: number) => {
    if (e.button !== 0 || !(total > 0) || this.id != null) return
    e.currentTarget.setPointerCapture(e.pointerId) // el mouse es de la onda aunque salga de la ventana
    if (this.freno.frenar(total)) { this.id = e.pointerId; this.x = e.clientX }
  }
  /** A la izquierda adelanta, como en Rekordbox. Se cuenta de a pasos: así el zoom o una flecha en el medio no pegan un salto. */
  mueve = (e: Movida) => {
    if (this.id == null) { this.anda(); return }
    if (e.pointerId !== this.id) return
    if (!(e.buttons & 1)) { this.suelta(); return } // soltó donde no nos enteramos
    if (!this.freno.frenado()) return // cambió el tema: hasta que vuelva a apretar, nada
    const dx = e.clientX - this.x
    this.x = e.clientX
    if (dx) this.freno.ir(this.freno.currentTime - dx * this.segundosPorPixel(), e.timeStamp)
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
    return () => { ventana.removeEventListener('blur', blur); documento.removeEventListener('visibilitychange', oculta); this.suelta(); this.cerca(false) }
  }
}

/**
 * Lo que va en el elemento que se arrastra (`caja`). Además de los avisos de React (uno por cuadro), escucha los del mouse sin esperar al
 * cuadro: para dibujar da igual, pero el sonido necesita saber cada movimiento con su hora. El mismo movimiento avisado dos veces no cuenta doble.
 */
export function useArrastre(freno: Freno, total: number, segundosPorPixel: () => number, caja?: RefObject<HTMLElement | null>) {
  const ref = useRef(segundosPorPixel)
  ref.current = segundosPorPixel
  const [a] = useState(() => new Arrastre(freno, () => ref.current()))
  useEffect(() => a.vigilar(window, document), [a])
  useEffect(() => {
    const el = caja?.current, m = freno.mouse
    // la onda se acaba de armar (tema nuevo) con el mouse ya encima: es como si hubiera entrado
    if (el && m.esta && el.contains(document.elementFromPoint(m.x, m.y))) a.cerca(true)
    if (!el || !('onpointerrawupdate' in el)) return
    const crudo = (e: Event) => a.mueve(e as globalThis.PointerEvent)
    el.addEventListener('pointerrawupdate', crudo)
    return () => el.removeEventListener('pointerrawupdate', crudo)
  }, [a, caja, freno])
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => a.aprieta(e, total), onPointerMove: a.mueve, onPointerUp: a.suelta, onPointerCancel: a.suelta, onLostPointerCapture: a.suelta,
    onPointerEnter: () => a.cerca(true), onPointerLeave: () => a.cerca(false),
  }
}
