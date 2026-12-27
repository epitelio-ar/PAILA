// Los ejemplos de «¿Cómo querés tus carpetas?» se piden de a uno por opción (la pantalla muestra tres a la vez): acá se juntan en un
// solo pedido al hilo, que prepara la biblioteca una vez para todas, y lo ya calculado se recuerda mientras no cambie nada (`marca`).
// Volver a la pregunta o cambiar una tilde y dejarla como estaba no calcula de nuevo. Lo usa ipc/ordenar.ts.
import type { EjemploCarpeta } from './organizer-ejemplos'
import type { OrganizeOptions } from '@paila/shared/types'

/** Lo que se espera a que lleguen las otras opciones (ms): la pantalla las pide en el mismo momento. */
const JUNTAR_MS = 20
/** Cuántas formas se recuerdan (el editor pide una por cada cambio). */
const RECORDAR = 60

export class EjemplosJuntos {
  private hechos = new Map<string, Promise<EjemploCarpeta[]>>()
  private esperan: { clave: string; opts: OrganizeOptions; listo: (e: EjemploCarpeta[]) => void; falla: (e: unknown) => void }[] = []
  private marcaDe = ''
  private saliendo = false
  constructor(private calcular: (opciones: OrganizeOptions[]) => Promise<EjemploCarpeta[][]>, private marca: () => string) {}

  pedir(opts: OrganizeOptions): Promise<EjemploCarpeta[]> {
    const m = this.marca()
    if (m !== this.marcaDe || this.hechos.size >= RECORDAR) { this.hechos.clear(); this.marcaDe = m }
    const clave = JSON.stringify([opts.rule, opts.dest, !!opts.soloCarpetas])
    const ya = this.hechos.get(clave)
    if (ya) return ya
    const p = new Promise<EjemploCarpeta[]>((listo, falla) => this.esperan.push({ clave, opts, listo, falla }))
    this.hechos.set(clave, p)
    p.catch(() => { if (this.hechos.get(clave) === p) this.hechos.delete(clave) }) // lo que falló se puede volver a pedir
    if (!this.saliendo) void this.salir()
    return p
  }

  /** De a un pedido al hilo: lo que llega mientras calcula sale junto en el siguiente. */
  private async salir() {
    this.saliendo = true
    while (this.esperan.length) {
      await new Promise((r) => setTimeout(r, JUNTAR_MS))
      const van = this.esperan.splice(0)
      try { const e = await this.calcular(van.map((x) => x.opts)); van.forEach((x, i) => x.listo(e[i])) } catch (e) { van.forEach((x) => x.falla(e)) }
    }
    this.saliendo = false
  }
}
