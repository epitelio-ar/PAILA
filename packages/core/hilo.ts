// Un cálculo largo en un hilo aparte (worker_threads), para no trabar la ventana: el proceso principal pide, el hilo abre la base solo
// para leer, calcula y contesta. `cortar`: vale solo el último pedido (el anterior se corta y contesta null). Lo usan el estado de la
// colección (core/estadoworker.ts) y el plan de carpetas (core/planworker.ts).
import { Worker } from 'node:worker_threads'

export class Hilo<J, R> {
  private actual: Worker | null = null
  /** `script`: el hilo ya armado (out/main/<nombre>-worker.js). */
  constructor(private script: string, private cortar = true) {}

  /** Corre el pedido; null si otro pedido lo cortó. */
  correr(job: J): Promise<R | null> {
    if (this.cortar) void this.actual?.terminate()
    return new Promise((resolve, reject) => {
      const w = new Worker(this.script, { workerData: job })
      this.actual = w
      let fin = false
      const listo = () => { fin = true; if (this.actual === w) this.actual = null; void w.terminate() }
      w.once('message', (m: { ok: boolean; result?: R; error?: string }) => { if (fin) return; listo(); if (m.ok) resolve(m.result as R); else reject(new Error(m.error)) })
      w.once('error', (e) => { if (!fin) { listo(); reject(e) } })
      w.once('exit', () => { if (!fin) { listo(); resolve(null) } })
    })
  }
}
