// Avisos a la pantalla, espaciados: cuando algo cambia muchas veces por segundo (el avance de la carpeta entera de un disco: cada
// punto de porcentaje guardaba la tanda en el disco y la mandaba entera a la pantalla, más de 100 veces por archivo: E177, 22/12),
// como mucho un aviso cada `ms`. El primero sale ya; los que llegan antes de tiempo se juntan en uno solo, que sale apenas se cumple
// el plazo, así que el último estado siempre llega. `ya()` avisa en el momento (el final de una etapa) y descarta el que esperaba.
// Puro salvo el reloj, que se puede cambiar. Lo usa apps/napia/electron/disco.ts para la tanda. Tests: tests/napia-disco-pantalla.test.tsx.

export interface Reloj { ahora: () => number; en: (f: () => void, ms: number) => unknown; cancelar: (t: unknown) => void }

const RELOJ: Reloj = { ahora: () => Date.now(), en: (f, ms) => setTimeout(f, ms), cancelar: (t) => clearTimeout(t as NodeJS.Timeout) }

/** Cada cuánto, como mucho, sale un aviso de la tanda mientras baja la carpeta entera de un disco. */
export const ESPACIO_TANDA_MS = 400

export function espaciar(avisar: () => void, ms: number, reloj: Reloj = RELOJ) {
  let ultimo = -Infinity, espera: unknown = null
  const ya = () => {
    if (espera != null) { reloj.cancelar(espera); espera = null }
    ultimo = reloj.ahora()
    avisar()
  }
  return {
    /** Algo cambió: avisa ya si pasó el plazo desde el último aviso; si no, deja uno solo para cuando se cumpla. */
    pedir() {
      if (espera != null) return
      const falta = ultimo + ms - reloj.ahora()
      if (falta <= 0) ya()
      else espera = reloj.en(() => { espera = null; ya() }, falta)
    },
    /** Avisa ahora mismo (y el que esperaba su plazo ya no hace falta). */
    ya,
    /** Hay un aviso esperando su plazo. */
    get pendiente() { return espera != null },
  }
}
