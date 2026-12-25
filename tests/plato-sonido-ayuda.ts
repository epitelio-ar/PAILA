// Ayuda de los tests del sonido del scratch del lado de la pantalla (tests/plato-sonido.test.ts y plato-sonido-salida.test.ts): una
// salida de sonido y un proceso principal de mentira, que anotan lo que se les pide. `armarFalsos` va en el beforeEach de cada uno.
import { vi } from 'vitest'
import type { Motor } from '../apps/paila/ui/src/freno'

export type Mensaje = { tipo: string; lugar?: number; hora?: number | null; tramo?: { desde: number; datos: Float32Array } | null }
/** Lo que le llegó al plato, las salidas abiertas y los tramos pedidos al proceso principal (`llega` lo entrega, o null si falló). */
export const mensajes: Mensaje[] = [], ctxs: CtxFalso[] = []
export const pedidos: { id: number; desde: number; segundos: number; hz: number; llega: (d: Float32Array | null) => void }[] = []
/** Para hacer fallar a propósito: la salida no abre, o abre pero no puede cargar el plato. */
export const fallas = { salida: false, plato: false }
/** Lo que el proceso principal de mentira tiene decodificado (por llave), cada parte que le fueron a buscar ([llave, desde, cuántos]) y las llaves soltadas. */
export const listos = new Map<number, Float32Array>(), partes: [number, number, number][] = [], soltados: number[] = []

export class CtxFalso {
  sampleRate = 48000; state = 'running'; currentTime = 0; destination = {}; salidas: string[] = []; sinkId: string
  audioWorklet = { addModule: async () => { if (fallas.plato) throw new Error('no cargó') } }
  constructor(public opciones: { latencyHint?: string; sinkId?: string }) { if (fallas.salida) throw new Error('no hay aparato'); this.sinkId = opciones.sinkId ?? ''; ctxs.push(this) }
  async resume() { this.state = 'running' }
  async suspend() { this.state = 'suspended' }
  async close() { this.state = 'closed' }
  async setSinkId(id: string) { this.sinkId = id; this.salidas.push(id) }
}
class NodoFalso { port = { postMessage: (m: Mensaje) => { mensajes.push(m) }, onmessage: null }; connect<T>(x: T) { return x } }
export const ganancia = { value: -1, setTargetAtTime(v: number) { ganancia.value = v } }
class GananciaFalsa { gain = ganancia; constructor(_c: unknown, o: { gain: number }) { ganancia.value = o.gain } connect<T>(x: T) { return x } }
export class AudioFalso extends EventTarget { paused = true; duration = 300; currentTime = 0; volume = 0.6; muted = false; sinkId = ''; async play() {} pause() {} }

export const audio = () => new AudioFalso() as unknown as Motor & AudioFalso
export const mpv: Motor = { paused: false, duration: 300, currentTime: 0, async play() {}, pause() {} }
/** Deja que corran las promesas pendientes (abrir la salida, la llegada de un tramo). */
export const respiro = async () => { await vi.dynamicImportSettled(); for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)) }
export const tramoDe = (seg: number) => new Float32Array(Math.round(seg * 48000) * 2)
export const tipos = () => mensajes.map((m) => (m.tipo === 'tramo' ? (m.tramo ? `tramo ${m.tramo.desde}` : 'tramo nada') : m.tipo === 'soltar' ? 'soltar' : `${m.tipo} ${m.lugar}`))

/** Deja todo en cero y pone los falsos en su lugar (relojes de mentira incluidos). Al terminar: `vi.useRealTimers(); vi.unstubAllGlobals()`. */
export function armarFalsos() {
  mensajes.length = 0; ctxs.length = 0; pedidos.length = 0; partes.length = 0; soltados.length = 0; listos.clear(); fallas.salida = false; fallas.plato = false
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
  vi.stubGlobal('AudioContext', CtxFalso); vi.stubGlobal('AudioWorkletNode', NodoFalso); vi.stubGlobal('GainNode', GananciaFalsa); vi.stubGlobal('HTMLAudioElement', AudioFalso)
  vi.stubGlobal('window', { paila: {
    // como el de verdad: decodifica, guarda y avisa cuánto es; después se lo van a buscar de a partes
    tramo: (id: number, desde: number, segundos: number, hz: number) => new Promise<{ llave: number; numeros: number } | null>((ok) => {
      const llave = pedidos.length + 1
      pedidos.push({ id, desde, segundos, hz, llega: (d) => { if (d) listos.set(llave, d); ok(d && { llave, numeros: d.length }) } })
    }),
    tramoParte: async (llave: number, desde: number, cuantos: number) => { partes.push([llave, desde, cuantos]); return listos.get(llave)?.slice(desde, desde + cuantos) ?? null },
    tramoSoltar: async (llave: number) => { soltados.push(llave); listos.delete(llave) },
  } })
}
