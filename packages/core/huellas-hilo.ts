// Del lado del proceso principal: la comparación por la huella acústica de la Bandeja (core/printmatch.ts) en un hilo aparte
// (core/huellasworker.ts), para que la ventana siga respondiendo mientras llegan muchos archivos. El hilo se abre con el primer
// pedido, sigue abierto mientras haya (el índice de la biblioteca se arma una vez) y se cierra solo después de `quieto` ms sin nada.
import { Worker } from 'node:worker_threads'
import type { MatchOptions, PrintCandidate } from './printmatch'
import type { HuellaPedido } from './huellasworker'

type Espera = { resolve: (r: PrintCandidate[]) => void; reject: (e: Error) => void; w: Worker }

export class HuellasHilo {
  private w: Worker | null = null
  private n = 0
  private esperan = new Map<number, Espera>()
  private reloj: ReturnType<typeof setTimeout> | null = null

  /** `script`: el hilo ya armado (out/main/huellas-worker.js); `file`: la base. */
  constructor(private script: string, private file: string, private quieto = 60_000) {}

  /** Los temas de la biblioteca que suenan como `print` (lo mismo que `matchByPrint`, sin trabar la ventana). */
  buscar(print: string, opts: MatchOptions = {}): Promise<PrintCandidate[]> {
    if (this.reloj) { clearTimeout(this.reloj); this.reloj = null }
    const id = ++this.n
    return new Promise<PrintCandidate[]>((resolve, reject) => {
      const w = this.w ?? this.abrir()
      this.esperan.set(id, { resolve, reject, w })
      w.postMessage({ id, print, opts } satisfies HuellaPedido)
    })
  }

  /** Cierra el hilo (lo que estaba esperando falla: quien pidió compara acá). */
  cerrar() { const w = this.w; this.w = null; if (w) void w.terminate() }

  /** ¿Está abierto? (tests) */
  get abierto() { return !!this.w }

  private abrir(): Worker {
    const w = new Worker(this.script, { workerData: { file: this.file } })
    this.w = w
    w.on('message', (m: { id: number; ok: boolean; result?: PrintCandidate[]; error?: string }) => {
      const e = this.esperan.get(m.id)
      if (!e) return
      this.esperan.delete(m.id)
      if (m.ok) e.resolve(m.result!); else e.reject(new Error(m.error))
      if (!this.esperan.size && this.w === w) { this.reloj = setTimeout(() => { this.reloj = null; if (!this.esperan.size) this.cerrar() }, this.quieto); this.reloj.unref?.() }
    })
    const fin = (err: Error) => {
      if (this.w === w) this.w = null
      for (const [id, e] of this.esperan) if (e.w === w) { this.esperan.delete(id); e.reject(err) }
    }
    w.on('error', fin)
    w.on('exit', () => fin(new Error('El hilo de las huellas se cerró')))
    return w
  }
}
