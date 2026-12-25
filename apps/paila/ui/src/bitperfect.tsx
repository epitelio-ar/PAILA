// Salida "bit perfect" en la pantalla (apagada de fábrica): el interruptor y el aparato elegido (se acuerdan en esta compu),
// y `MpvMotor`, que se maneja como el <audio> del reproductor pero hace sonar a mpv por detrás (electron/bitperfect.ts).
// Como en un <audio>: la pausa es la que se pidió (al cargar, o con play y pausa), y un tema que terminó vuelve a sonar con play.
// Lo que eligió la persona y lo que pasa ahora son dos cosas: si la salida falla, PAILA la apaga por ahora (`apagarPorAhora`) y sigue
// por la normal, pero lo elegido no se toca: al abrir PAILA de nuevo vuelve sola. Apagada por la persona, queda apagada.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { Aviso, Boton, Campo, Casilla } from '@paila/diseno'
import type { BitPerfectEvent, BitPerfectInfo } from '@paila/shared/types'
import { textos, num } from '@paila/shared/idioma'
import { RelojMpv } from '@paila/shared/reloj-mpv'
import { cargarAudio } from './audioCambio'
import { toast } from './toast'

const T = textos({
  tip: { es: 'El tema le llega a tu placa de sonido o DAC (el aparato que convierte lo digital en sonido) tal como está grabado, bit por bit (en audio se llama «bit perfect»), sin pasar por el mezclador de Windows (que puede cambiarle la frecuencia o el volumen). Vale la pena con un equipo de audio bueno; con parlantes comunes no se nota. Mientras está prendida, PAILA usa ese aparato para ella sola: los demás sonidos de la compu no salen por ahí, el volumen se sube y se baja desde tu equipo (no desde PAILA) y cambiarle el nombre al tema que suena lo corta un segundo.', en: "The track reaches your sound card or DAC (the device that turns digital audio into sound) exactly as recorded, bit for bit (in audio this is called “bit perfect”), without going through the Windows mixer (which can change the sample rate or the volume). Worth it with good audio gear; with regular speakers you won't notice. While it's on: only PAILA plays through that device, volume is set on your gear (not in PAILA) and renaming the track that's playing cuts it for a second." },
  bits32dec: { es: '32 bits (decimales)', en: '32 bits (floating point)' },
  mismaFrec: { es: (k: string) => `Sale a ${k}, sin cambiar la frecuencia (un formato con pérdida, como el MP3, se decodifica igual que siempre)`, en: (k: string) => `Plays at ${k}, with no change to the sample rate (a lossy format like MP3 is decoded the same as always)` },
  talCual: { es: (k: string, b: string) => `Sale tal cual: ${k} · ${b}`, en: (k: string, b: string) => `Plays as is: ${k} · ${b}` },
  cambia: { es: (ko: string, bo: string, ki: string, bi: string) => `Sale a ${ko} · ${bo} (el archivo es de ${ki} · ${bi}): tu aparato no acepta el formato original`, en: (ko: string, bo: string, ki: string, bi: string) => `Plays at ${ko} · ${bo} (the file is ${ki} · ${bi}): your device doesn't accept the original format` },
  sinMpv: { es: 'La alta fidelidad necesita mpv, que no vino con esta copia de PAILA.', en: 'High fidelity needs mpv, which did not come with this copy of PAILA.' },
  casilla: { es: 'Alta fidelidad', en: 'High fidelity' },
  detalle: { es: 'Apagada, PAILA suena como siempre. Prendida, el volumen se maneja desde tu equipo.', en: "Off, PAILA plays as usual. On, the volume is controlled from your device." },
  aparato: { es: 'Aparato', en: 'Device' },
  aparatoInfo: { es: 'La placa de sonido o el DAC al que le llega el sonido en alta fidelidad. Si no está conectado, PAILA vuelve a la salida normal y te avisa.', en: "The sound card or DAC that receives the sound in high fidelity. If it isn't connected, PAILA goes back to the normal output and lets you know." },
  elegi: { es: 'Elegí uno', en: 'Pick one' },
  usarPc: { es: 'Usar otro aparato', en: 'Use another device' },
  sinAparatos: { es: 'PAILA no encuentra ningún aparato para la alta fidelidad: suena por la salida normal.', en: "PAILA can't find any device for high fidelity: it plays through the normal output." },
  noMiro: { es: 'PAILA no pudo mirar tus aparatos de sonido.', en: "PAILA couldn't check your sound devices." },
  probar: { es: 'Probar de nuevo', en: 'Try again' },
  noConectado: { es: 'El aparato que habías elegido no está conectado: suena por la salida normal.', en: "The device you had chosen isn't connected: it plays through the normal output." },
  porAhora: { es: 'Se apagó sola porque el aparato no anduvo o no está conectado. Prendela acá cuando quieras; si no, vuelve sola al abrir PAILA de nuevo.', en: "It turned itself off because the device didn't work or isn't connected. Turn it on here whenever you like; otherwise it comes back on its own the next time you open PAILA." },
})

const KEY = 'paila.bitperfect'
const EVENT = 'paila:bitperfect'
/** Lo que eligió la persona: prendida o no, y con qué aparato. Se guarda en esta compu y solo lo cambia ella. */
export interface BpSetting { on: boolean; device: string | null }
export const readBp = (): BpSetting => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { on: !!v.on, device: typeof v.device === 'string' ? v.device : null } } catch { return { on: false, device: null } } }
/** Lo que pasa ahora, que no se guarda: PAILA la apagó sola porque la salida falló. Dura hasta que la persona elija algo o se cierre PAILA. */
let caida = false
const avisar = () => window.dispatchEvent(new Event(EVENT))
/** La persona elige (prender, apagar, otro aparato): se guarda, y lo que PAILA había apagado sola deja de contar. */
export function saveBp(s: BpSetting) {
  caida = false
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* sin almacenamiento */ }
  avisar()
}
/** La salida falló: queda apagada por ahora y lo elegido no se toca (al abrir PAILA de nuevo vale otra vez). */
export function apagarPorAhora() { caida = true; avisar() }
/**
 * Al abrir PAILA con la alta fidelidad elegida: si su aparato no está (o falta mpv) se sigue por la salida normal, sin cartel y sin
 * tocar lo elegido. No carga ni hace sonar nada. Si no se pudo averiguar, queda como estaba: lo dirá la primera carga.
 */
export async function revisarAlAbrir(): Promise<void> {
  const s = readBp()
  if (!s.on || !s.device) return
  const info = await window.paila.bitPerfectInfo().catch(() => null)
  const ahora = readBp() // por si eligió otra cosa mientras mpv miraba los aparatos
  if (info && ahora.on && ahora.device === s.device && !info.devices.some((d) => d.id === s.device)) apagarPorAhora() // sin mpv no hay aparatos
}

const leer = () => ({ ...readBp(), caida })
/**
 * El interruptor y el aparato, al día entre el reproductor y Configuración. `caida`: PAILA la apagó sola por ahora. `active`: suena
 * por ahí (elegida, con aparato y sin haberse caído).
 */
export function useBitPerfect() {
  const [s, setS] = useState(leer)
  useEffect(() => {
    const sync = () => setS((antes) => { const n = leer(); return n.on === antes.on && n.device === antes.device && n.caida === antes.caida ? antes : n })
    window.addEventListener(EVENT, sync)
    // y lo que haya cambiado entre el primer dibujo y este momento, que no lo escuchó nadie: la revisión de al abrir llega justo ahí
    // (medido: 2 a 7 ms después; cuando llegaba antes, el reproductor seguía creyéndola prendida y cargaba por mpv)
    sync()
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return { ...s, active: s.on && !!s.device && !s.caida }
}

export const BP_TIP = T.tip

/** Se maneja como un <audio> (play, pause, currentTime…) pero suena por mpv con la salida exclusiva. */
export class MpvMotor extends EventTarget {
  paused = true
  duration = NaN
  volume = 1
  muted = false
  /** mpv avisa por dónde va unas 5 veces por segundo; el reloj lo calcula en cada cuadro (la onda se veía a saltos). */
  private reloj = new RelojMpv()
  /** Cómo está grabado y cómo sale lo que suena (null mientras no se sabe). */
  format: Extract<BitPerfectEvent, { type: 'format' }> | null = null

  /** Lo último que se cargó. */
  private tema: { id: number; device: string } | null = null
  /** mpv ya soltó el tema (terminó, o no lo pudo leer): desde dónde lo vuelve a cargar un play. null: lo tiene. */
  private suelto: number | null = null

  get currentTime() { return this.reloj.leer() }
  set currentTime(t: number) {
    this.reloj.mover(t); this.emit('timeupdate')
    if (this.suelto == null) void window.paila.bitPerfectSeek(t).catch(() => {})
    else this.suelto = t
  }

  /** Pone un tema en `at` segundos, sonando o en pausa. El botón se entera ya, como con un <audio>, sin esperar a que mpv cargue. */
  load(id: number, device: string, at = 0, pausado = false) {
    this.tema = { id, device }; this.suelto = null
    this.paused = pausado; this.reloj.cargar(at); this.duration = NaN; this.format = null
    this.emit(pausado ? 'pause' : 'play')
    window.paila.bitPerfectLoad(id, device, at, pausado).catch((e) => this.lost((e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')))
  }
  play() {
    // terminado el tema, mpv lo soltó: se carga de nuevo (antes el botón se prendía y no sonaba nada)
    if (this.suelto != null && this.tema) { this.load(this.tema.id, this.tema.device, this.suelto); return Promise.resolve() }
    this.paused = false; this.emit('play'); return window.paila.bitPerfectPause(false).then(() => {})
  }
  pause() { this.paused = true; this.emit('pause'); void window.paila.bitPerfectPause(true).catch(() => {}) }
  release() { this.parar(); this.tema = null; this.suelto = null; void window.paila.bitPerfectStop() }

  /** Lo que avisa mpv. */
  handle(e: BitPerfectEvent) {
    if (e.type === 'time') { if (this.reloj.aviso(e.time, edad(e.at))) this.emit('timeupdate') }
    else if (e.type === 'duration') { this.duration = e.duration; this.reloj.dura(e.duration); this.emit('loadedmetadata') }
    else if (e.type === 'running') this.reloj.marcha(e.running, edad(e.at))
    // mpv quedó listo en ese lugar. La pausa no sale de acá: es la que se pidió. Lo que mpv repite de un pedido viejo llegaba después
    // de uno nuevo y la daba vuelta (soltar la onda y volver a apretarla enseguida no frenaba)
    else if (e.type === 'playing') { this.reloj.arranco(); this.emit('playing') }
    else if (e.type === 'ended') { this.paused = true; this.suelto = 0; this.emit('ended') }
    else if (e.type === 'error') { this.suelto = this.reloj.leer(); this.emit('error') }
    else if (e.type === 'format') { this.format = e; this.emit('format') }
    else if (e.type === 'lost') this.lost(e.message)
  }
  /** Falló la salida (el aparato no está o no abre, mpv se cerró): el reproductor vuelve a la salida normal (escucha "lost"). */
  lost(message: string) { this.parar(); this.dispatchEvent(new CustomEvent('lost', { detail: message })) }
  private parar() { this.paused = true; this.reloj.marcha(false) }
  private emit(type: string) { this.dispatchEvent(new Event(type)) }
}

/** Hace cuántos ms salió un aviso del otro proceso (si la compu cambió la hora en el medio, como mucho 1 s). */
const edad = (at: number) => Math.min(1000, Math.max(0, Date.now() - at))

/** Lo que el reproductor pone para que mpv lo maneje: `sono` (se pidió play o pausa), `seguir` (pasar al tema que sigue), `ahora` (el lugar que se muestra). */
export interface Reproductor {
  sono(si: boolean): void; seguir(manual: boolean): void; ahora(): number
  setTime(t: number): void; setState(s: 'idle' | 'error'): void; setTotal(d: number): void; setFmt(texto: string | null): void
}

/**
 * El motor de mpv del reproductor, conectado a lo que avisa el proceso principal, y qué hace el reproductor con cada aviso (lo mismo que
 * con los de su <audio>). mpv cuenta solo con la alta fidelidad prendida (`activa`), como el <audio> solo apagada: un aviso tardío
 * vaciaba la barra (la persona 1, 31/10). `activa` y `r` pueden cambiar en cada render.
 */
export function useMpvMotor(activa: () => boolean, r: Reproductor): MpvMotor {
  const [m] = useState(() => new MpvMotor())
  const ref = useRef({ activa, r }); ref.current = { activa, r }
  useEffect(() => {
    const off = window.paila.onBitPerfect((e) => m.handle(e))
    const si = (f: (r: Reproductor) => void) => () => { if (ref.current.activa()) f(ref.current.r) }
    const on: [string, (e: Event) => void][] = [
      ['play', si((r) => r.sono(true))], ['pause', si((r) => r.sono(false))], ['ended', si((r) => r.seguir(false))],
      ['playing', si((r) => r.setState('idle'))], ['error', si((r) => r.setState('error'))], ['timeupdate', si((r) => r.setTime(r.ahora()))],
      ['loadedmetadata', si((r) => { if (Number.isFinite(m.duration)) r.setTotal(m.duration) })],
      ['format', () => ref.current.r.setFmt(formatText(m.format))],
      // falló la salida (el aparato no está o no abre): se avisa, queda apagada por ahora y el tema sigue por la normal desde donde iba
      // (useCambioDeSalida). Lo que la persona eligió no se toca
      ['lost', (e) => { const r = ref.current.r; r.setTime(r.ahora()); toast((e as CustomEvent<string>).detail, 'error'); apagarPorAhora() }],
    ]
    for (const [k, f] of on) m.addEventListener(k, f)
    return () => { off(); for (const [k, f] of on) m.removeEventListener(k, f) }
  }, [m])
  return m
}

/** Lo que había puesto al cambiar de salida: el tema, el segundo y si sonaba (lo que dice el botón). */
export interface Puesto { id: number | null; at: number; suena: boolean }
/**
 * Pasa lo que hay puesto a la otra salida: a mpv por el aparato `salida`, o al <audio> si es null. Sigue en el mismo lugar y como
 * estaba: sonando sigue sonando; en pausa queda en pausa (antes arrancaba solo, en las dos direcciones).
 */
export async function cambiarDeSalida(a: HTMLAudioElement, mpv: MpvMotor, salida: string | null, { id, at, suena }: Puesto): Promise<void> {
  if (salida) {
    a.pause(); a.removeAttribute('src'); a.load()
    if (id != null) mpv.load(id, salida, at, !suena)
    return
  }
  mpv.release()
  if (id == null) return
  cargarAudio(a, await window.paila.audioUrl(id), at)
  if (suena) void a.play().catch(() => {})
}
/** Prender o apagar la alta fidelidad (o perder su aparato) con un tema puesto. `puesto` se lee en el momento del cambio. */
export function useCambioDeSalida(audio: RefObject<HTMLAudioElement | null>, mpv: MpvMotor, salida: string | null, puesto: () => Puesto, alApagar: () => void) {
  const ultima = useRef(salida), ahora = useRef({ puesto, alApagar })
  ahora.current = { puesto, alApagar }
  useEffect(() => {
    if (ultima.current === salida) return
    ultima.current = salida
    const a = audio.current
    if (!a) return
    if (!salida) ahora.current.alApagar()
    void cambiarDeSalida(a, mpv, salida, ahora.current.puesto())
  }, [salida, mpv, audio])
}

/** "Sale tal cual: 44,1 kHz · 16 bits" o qué cambió. */
export function formatText(f: MpvMotor['format']): string | null {
  if (!f?.in || !f.out) return null
  const khz = (n: number) => `${num(n / 1000, { maximumFractionDigits: 1 })} kHz`
  const bits = (s: string) => (/^s16/.test(s) ? '16 bits' : /^s24/.test(s) ? '24 bits' : /^s32/.test(s) ? '32 bits' : /^float/.test(s) ? T.bits32dec : s)
  // MP3, AAC, OGG: se decodifican a decimales; lo que importa es que no se cambie la frecuencia
  if (f.same && /^float/.test(f.in.format)) return T.mismaFrec(khz(f.out.samplerate))
  return f.same ? T.talCual(khz(f.out.samplerate), bits(f.in.format)) : T.cambia(khz(f.out.samplerate), bits(f.out.format), khz(f.in.samplerate), bits(f.in.format))
}

/** El interruptor y el aparato, para Configuración y el panel de salida del reproductor. */
export function BitPerfectOutput() {
  const s = useBitPerfect()
  const [info, setInfo] = useState<BitPerfectInfo | null>(null)
  // No poder mirar no es que falte mpv ni que no haya aparatos: se dice eso, se puede probar de nuevo, y la casilla sigue ahí para apagarla
  const [noMiro, setNoMiro] = useState(false)
  const refresh = useCallback(() => {
    window.paila.bitPerfectInfo().then((i) => { setInfo(i); setNoMiro(false) }).catch(() => { setInfo({ available: true, devices: [] }); setNoMiro(true) })
  }, [])
  useEffect(() => { refresh(); navigator.mediaDevices?.addEventListener?.('devicechange', refresh); return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh) }, [refresh])
  if (!info) return null
  if (!info.available) return <Aviso tone="atencion">{T.sinMpv}</Aviso>
  const device = s.device && info.devices.some((d) => d.id === s.device) ? s.device : null
  const set = (p: Partial<BpSetting>) => saveBp({ on: s.on, device: s.device, ...p })
  const prendida = s.on && !s.caida // la casilla muestra lo que pasa ahora; prenderla o apagarla a mano es elegir
  return (
    <>
      {/* El aparato elegido lo cambia solo la persona, con la lista o con «Usar otro aparato»: la casilla prende y apaga, esté o no el
          aparato en la lista (que puede estar vieja o vacía). Al prenderla, el primero de la lista vale solo para quien nunca eligió ninguno. */}
      <Casilla checked={prendida} onChange={(v) => set(v ? { on: true, device: s.device ?? info.devices[0]?.id ?? null } : { on: false })} label={T.casilla} info={BP_TIP}
        detail={T.detalle} />
      {s.on && s.caida && (
        <Aviso tone="atencion">{T.porAhora}{!device && info.devices.length > 0 && <> <Boton size="sm" onClick={() => set({ device: info.devices[0].id })}>{T.usarPc}</Boton></>}</Aviso>
      )}
      {noMiro && <Aviso tone="atencion">{T.noMiro} <Boton size="sm" onClick={refresh}>{T.probar}</Boton></Aviso>}
      {prendida && !noMiro && (
        <Campo label={T.aparato} info={T.aparatoInfo}>
          <select value={device ?? ''} onChange={(e) => set({ device: e.target.value })} style={{ maxWidth: 420 }}>
            {!device && <option value="">{T.elegi}</option>}
            {info.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </Campo>
      )}
      {prendida && !noMiro && s.device && !device && (
        <Aviso tone="atencion">{T.noConectado}{info.devices.length > 0 && <> <Boton size="sm" onClick={() => set({ device: info.devices[0].id })}>{T.usarPc}</Boton></>}</Aviso>
      )}
      {prendida && !noMiro && !s.device && info.devices.length === 0 && <Aviso tone="atencion">{T.sinAparatos}</Aviso>}
    </>
  )
}
