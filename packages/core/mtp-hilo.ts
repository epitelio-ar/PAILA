// El puente del celular (core/mtp.ts) en un hilo aparte (core/mtpworker.ts). Arrancar PowerShell es un pedido a Windows que el antivirus
// revisa la primera vez: `spawn` esperaba ahí, parado, hasta 2,7 s (banco del 14/12: «Llevar» dejaba la ventana sin respuesta al buscar
// celulares). Desde el hilo, quien espera es el hilo. Mismos métodos que `MtpBridge`; el hilo se arma en el primer pedido.
import { Worker } from 'node:worker_threads'
import { idioma, type Idioma } from '@paila/shared/idioma'
import type { PhoneDevice } from '@paila/shared/types'
import type { MtpMensaje, MtpRespuesta } from './mtpworker'

/** Lo que recibe el hilo al arrancar. */
export interface MtpJob { idioma: Idioma }

type Espera = { ok: (v: unknown) => void; fail: (e: Error) => void }

export class MtpEnHilo {
  private w: Worker | null = null
  private esperas = new Map<number, Espera>()
  private seq = 0
  /** `script`: el hilo ya armado (out/main/mtp-worker.js). */
  constructor(private script: string) {}

  private ensure(): Worker {
    if (this.w) return this.w
    const w = new Worker(this.script, { workerData: { idioma: idioma() } satisfies MtpJob })
    w.on('message', (m: MtpRespuesta) => {
      const e = this.esperas.get(m.id)
      if (!e) return
      this.esperas.delete(m.id)
      if (m.ok) e.ok(m.data); else e.fail(new Error(m.error))
    })
    const cae = (why: string) => {
      if (this.w === w) this.w = null
      for (const [id, e] of this.esperas) { e.fail(new Error(why)); this.esperas.delete(id) }
    }
    w.on('error', (e) => cae(e.message))
    w.on('exit', () => cae('Se cerró el proceso que habla con el celular'))
    this.w = w
    return w
  }

  private pedir<T>(op: MtpMensaje['op'], args: unknown[]): Promise<T> {
    const w = this.ensure(), id = ++this.seq
    return new Promise<T>((ok, fail) => {
      this.esperas.set(id, { ok: ok as (v: unknown) => void, fail })
      w.postMessage({ id, op, args } satisfies MtpMensaje)
    })
  }

  devices(): Promise<PhoneDevice[]> { return this.pedir('devices', []) }
  copy(root: string, parts: string[], local: string, name: string, size: number): Promise<'sent' | 'already'> { return this.pedir('copy', [root, parts, local, name, size]) }
  stat(root: string, parts: string[], name: string): Promise<number | null> { return this.pedir('stat', [root, parts, name]) }

  close() {
    const w = this.w
    this.w = null
    if (w) { try { w.postMessage({ id: 0, op: 'close', args: [] } satisfies MtpMensaje) } catch { /* ya estaba cerrado */ } setTimeout(() => void w.terminate(), 500).unref() }
  }
}
