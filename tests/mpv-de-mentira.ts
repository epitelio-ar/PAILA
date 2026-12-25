// El mpv de mentira de los tests del proceso principal de la alta fidelidad (tests/bitperfect-avisos.test.ts y
// tests/bitperfect-fallas.test.ts): anota lo que le piden y deja mandar sus avisos a mano. Con el de verdad: tests/bitperfect-mpv.test.ts.
import { EventEmitter } from 'node:events'
import type { MpvEvent } from '@paila/core/mpv'

/** `noMira`: por qué no puede decir qué aparatos hay (`miradas`: las veces que se le preguntó). `abre`: lo que tarda en abrir (mientras tanto no corre). `rechazados`: lo que le pidieron estando cerrado. `alCargar`: corre al contestar una carga. */
export const mpv = {
  aviso: null as null | ((e: MpvEvent) => void), salio: null as null | ((code: number | null) => void),
  pedidos: [] as unknown[][], rechazados: [] as unknown[][], corre: false, aperturas: 0, cierres: 0, abre: null as null | Promise<void>,
  entrada: 0, alCargar: null as null | (() => void),
  noMira: null as null | string, miradas: 0,
}
/**
 * La pantalla que pide: lo que Electron pasa primero en cada pedido (`e.sender`). `pide.sender.emit('did-navigate')` es la pantalla
 * recargada (o llevada a otra página), y `emit('render-process-gone')`, caída. Con cada `deCero` es una pantalla nueva.
 */
export const pide = { sender: new EventEmitter() }
/** Como recién abierta PAILA. */
export const deCero = () => { pide.sender = new EventEmitter(); return Object.assign(mpv, { pedidos: [], rechazados: [], corre: false, aperturas: 0, cierres: 0, abre: null, entrada: 0, alCargar: null, noMira: null, miradas: 0 }) }

export const listDevicesLuego = async () => { mpv.miradas++; if (mpv.noMira) throw new Error(mpv.noMira); return [{ id: 'dac', label: 'DAC' }, { id: 'otro-dac', label: 'Otro' }] }
export class MpvDeMentira {
  get running() { return mpv.corre }
  constructor(_e: string, f: (e: MpvEvent) => void, g: (code: number | null) => void) { mpv.aviso = f; mpv.salio = g }
  // si lo cierran antes de que termine de abrir, no arranca, como el de verdad
  async start() {
    const c = mpv.cierres
    mpv.aperturas++; mpv.corre = false
    await mpv.abre
    if (c !== mpv.cierres) throw new Error('mpv no arrancó')
    mpv.corre = true
  }
  async stop() { mpv.cierres++; mpv.corre = false }
  // a cada archivo que le ponen, mpv le da un número de entrada, y con ese número avisa después que terminó
  async command(...a: unknown[]) {
    if (!mpv.corre) { mpv.rechazados.push(a); throw new Error('mpv no está corriendo') }
    mpv.pedidos.push(a)
    if (a[0] !== 'loadfile') return null
    const r = { playlist_entry_id: ++mpv.entrada }
    mpv.alCargar?.()
    return r
  }
}

export const tick = () => Promise.resolve()
/** mpv avisa que cambió algo suyo (por dónde va, si está en pausa…). */
export const prop = (name: string, data: unknown) => mpv.aviso!({ event: 'property-change', name, data })
/** mpv avisa que dejó un archivo: el último que le pusieron, si no se dice otro. PAILA lo lee enseguida, pero no en el acto. */
export const fin = async (reason: string, file_error?: string, playlist_entry_id = mpv.entrada) => { mpv.aviso!({ event: 'end-file', reason, file_error, playlist_entry_id }); await tick(); await tick() }
/** Las pausas que le pidieron a mpv, en orden. */
export const pausas = () => mpv.pedidos.filter((p) => p[0] === 'set_property' && p[1] === 'pause').map((p) => p[2])
/** mpv tarda en abrir hasta que se llame a lo que devuelve. */
export const lento = () => { let abrir!: () => void; mpv.abre = new Promise((r) => { abrir = r }); return abrir }
