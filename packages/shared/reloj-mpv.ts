// Por dónde va el tema cuando suena por mpv (salida "bit perfect"). mpv avisa su posición unas pocas veces por segundo; entre aviso y
// aviso la calcula este reloj, así la onda se mueve en cada cuadro sin mandar más mensajes entre procesos. Lo usa `MpvMotor`
// (ui/src/bitperfect.tsx). Medido contra mpv: docs/pruebas/2026-12-23-onda-alta-fidelidad.md.
//
// - Avanza solo mientras mpv dice que está sonando (`marcha`): al pausar se queda donde estaba el sonido cuando mpv paró. Ahí los
//   avisos que difieren poco no cuentan: el último puede ser de hasta 0,2 s antes y, en pausa, mpv se corre unos 40 ms con WASAPI.
// - Cada aviso corrige: la diferencia (unos milisegundos) se reparte en un rato, sin ir para atrás; si es grande, va derecho.
// - Sin avisos (mpv trabado, el aparato que no pide sonido, la PC que se durmió) sigue como mucho `TOPE` segundos y espera.
// - Al saltar o cargar otro tema se queda en el lugar pedido: los avisos del lugar viejo que venían en camino no cuentan.

/** Hasta cuánto se adelanta sin un aviso nuevo (llegan cada 0,2 a 0,4 s). */
export const TOPE = 0.6
/** Una diferencia mayor que esta (s) no se reparte: el sonido cambió de lugar de verdad. Parado, una menor no cuenta. */
export const SUAVE = 0.25
/** En cuánto se reparte la corrección (s): como mínimo esto, y nunca frenando a menos de la mitad de la velocidad. */
const REPARTO = 0.2
/** Un aviso a esta distancia (s) del lugar pedido ya es del salto. Más que `TOPE`: el reloj pudo adelantarse eso mientras lo esperaba. */
const CERCA = TOPE + 0.1
/** Si el salto no se confirma en este tiempo (ms), vale lo que diga mpv (puede haberlo rechazado). */
export const ESPERA = 2000

export class RelojMpv {
  /** El último lugar seguro, y en qué momento del reloj era ese. */
  private base = 0
  private en = 0
  /** Lo que falta repartir de la última corrección, desde cuándo y en cuánto. */
  private resto = 0
  private restoEn = 0
  private restoDura = REPARTO
  private suena = false
  private duracion = NaN
  /** Un salto o una carga sin confirmar: hasta cuándo se espera y si mpv ya volvió a sonar después del pedido. */
  private espera: { vence: number; listo: boolean } | null = null
  /** mpv volvió a arrancar por su cuenta: el próximo aviso vale tal cual. */
  private derecho = false
  /** Lo último que se mostró: mientras suena corrido, de ahí no baja. */
  private visto = 0

  constructor(private ms: () => number = () => performance.now()) {}

  private get anda() { return this.suena && (!this.espera || this.espera.listo) }

  /** El lugar según el último aviso y el reloj, sin repartir nada. No pasa de la duración, salvo que mpv diga que va más allá. */
  private cruda(t: number) {
    if (!this.anda) return this.base
    const p = this.base + Math.min(TOPE, Math.max(0, t - this.en) / 1000)
    return this.duracion > 0 ? Math.max(this.base, Math.min(p, this.duracion)) : p
  }

  private mirar(t: number) {
    const falta = this.resto ? Math.min(1, Math.max(0, 1 - (t - this.restoEn) / 1000 / this.restoDura)) : 0
    let p = this.cruda(t) + this.resto * falta
    if (this.duracion > 0) p = Math.min(p, Math.max(this.base, this.duracion))
    return (this.visto = Math.max(p, this.visto))
  }

  /** Por dónde va ahora, en segundos. */
  leer() { return this.mirar(this.ms()) }

  /** Va derecho a `s` (el lugar en el momento `t`), para adelante o para atrás. */
  private fijar(s: number, t: number) { this.base = this.visto = s; this.en = t; this.resto = 0 }
  /** Cambia algo de lo que decide si avanza, desde el lugar donde iba hace `edad` ms (lo que se vio de más desde ahí no cuenta). */
  private desdeAhi(cambio: () => void, edad = 0) { const t = this.ms() - edad; if (edad) this.visto = this.base; const s = this.mirar(t); cambio(); this.fijar(s, t) }

  /** Se carga un tema: queda en `s` hasta que suene. */
  cargar(s: number) { this.duracion = NaN; this.mover(s) }
  /** Se pidió ir a `s`. */
  mover(s: number) { this.fijar(s, this.ms()); this.derecho = false; this.espera = { vence: this.ms() + ESPERA, listo: false } }
  dura(s: number) { this.duracion = s }
  /** mpv dijo hace `edad` ms si está sonando de verdad (no lo está en pausa, cargando, saltando o sin tema). */
  marcha(si: boolean, edad = 0) { if (si !== this.suena) this.desdeAhi(() => { this.suena = si }, Math.max(0, edad)) }
  /** mpv arrancó: después de cargar, de un salto, o por su cuenta. */
  arranco() {
    if (this.espera) this.desdeAhi(() => { this.espera = { vence: this.ms() + ESPERA, listo: true } })
    else this.derecho = true
  }

  /** mpv dice que hace `edad` ms iba por `s`. Devuelve false si el aviso era de antes del salto y no cuenta. */
  aviso(s: number, edad = 0): boolean {
    const t = this.ms(), veia = this.mirar(t)
    if (this.espera) {
      if (t < this.espera.vence && !(this.espera.listo && Math.abs(s - veia) <= CERCA)) return false
      this.espera = null
    } else if (!this.anda && !this.derecho && Math.abs(s - veia) <= SUAVE) return false
    this.fijar(s, t - Math.max(0, edad))
    const falta = veia - this.cruda(t)
    if (this.anda && !this.derecho && Math.abs(falta) <= SUAVE) { this.visto = veia; this.resto = falta; this.restoEn = t; this.restoDura = Math.max(REPARTO, 2 * Math.abs(falta)) }
    this.derecho = false
    return true
  }
}
