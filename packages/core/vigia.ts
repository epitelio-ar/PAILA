// El vigía de trabas (el autor, 08/12: «el botón de "no son repetidos" clava un segundo el programa»): mide cuánto tarda cada
// pedido de la ventana en el proceso principal y avisa cuando algo lo deja ocupado más de la cuenta. Mientras el proceso principal
// está ocupado, la ventana no recibe respuestas: se ve clavada. Lo pone electron/vigia-ipc.ts; acá queda lo que no depende de Electron.

/** Un pedido que tardó: su canal, la parte que corrió de una (traba) y el total hasta contestar (ms). */
export interface Medida { canal: string; traba: number; total: number }

/** Lo que se considera trabar: más de esto sin soltar el proceso principal (ms). Un clic se siente al toque hasta ~100 ms. */
export const TRABA_MS = 150

/**
 * Envuelve un pedido: mide la parte que corre de una (lo que traba la ventana) y el total. `anotar` recibe cada medida.
 * Nunca cambia lo que el pedido devuelve ni sus errores.
 */
export function medido<A extends unknown[], R>(canal: string, fn: (...a: A) => R, anotar: (m: Medida) => void, reloj: () => number = () => performance.now()) {
  return (...a: A): R => {
    const t0 = reloj()
    const r = fn(...a)
    const traba = reloj() - t0
    if (r && typeof (r as { then?: unknown }).then === 'function') {
      const fin = () => anotar({ canal, traba, total: reloj() - t0 })
      ;(r as unknown as Promise<unknown>).then(fin, fin)
    } else anotar({ canal, traba, total: traba })
    return r
  }
}

/**
 * Las trabas que no son de un pedido (un cálculo después de un `await`, un reloj): un pulso cada `cada` ms; si llega tarde por más de
 * TRABA_MS, el proceso estuvo ocupado. Dice cuál fue el último pedido, que suele ser el culpable.
 */
export class Pulso {
  private ultimoCanal = ''
  private antes: number
  constructor(private avisar: (ms: number, ultimo: string) => void, private reloj: () => number = () => performance.now(), private cada = 50) { this.antes = reloj() }
  pedido(canal: string) { this.ultimoCanal = canal }
  /** Lo llama el reloj cada `cada` ms. */
  latido() {
    const ahora = this.reloj(), tarde = ahora - this.antes - this.cada
    this.antes = ahora
    if (tarde > TRABA_MS) this.avisar(Math.round(tarde), this.ultimoCanal)
  }
}
