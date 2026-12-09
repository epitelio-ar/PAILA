// NAPIA: el presupuesto de búsquedas de Soulseek entre una corrida de sockseek y la siguiente. Soulseek castiga 30 minutos a
// quien hace más de 34 búsquedas en 220 segundos (sockseek --help notes). sockseek cuida ese límite, pero cada sockseek nuevo
// empieza a contar desde cero: con un relevo (continua.ts) o los tramos de antes, NAPIA podía pasarse sin saberlo. Sospecha
// fuerte para las listas que el 05/12 terminaron en "No se pudo entrar a Soulseek" a los 51 y 64 minutos.
// Acá NAPIA anota cuándo arrancó cada búsqueda (el aviso search_start de sockseek) y a cada sockseek nuevo le da solo lo que
// queda en la ventana (--searches-per-time). Como sockseek renueva su cupo cada 220 s al mismo número, en ninguna ventana de
// 220 s se pasa de 34 entre las dos corridas. Si queda muy poco, conviene esperar un poco antes de arrancar (si no, la corrida
// entera queda con un cupo chico). Puro: recibe la hora. Tests: tests/napia-presupuesto.test.ts.

export interface Limite {
  /** Cuántas búsquedas por ventana deja Soulseek. */
  busquedas: number
  /** La ventana (ms). */
  ventana: number
  /** Con menos que esto disponible, se espera antes de arrancar otra corrida. */
  minimo: number
}

/** Lo que sockseek trae de fábrica (34 cada 220 s); se arranca con por lo menos la mitad. */
export const LIMITE: Limite = { busquedas: 34, ventana: 220_000, minimo: 17 }

export class Presupuesto {
  private hechas: number[] = []
  constructor(private readonly l: Limite = LIMITE) {}

  /** Anota `n` búsquedas a esa hora. */
  anotar(ahora: number, n = 1) {
    for (let i = 0; i < n; i++) this.hechas.push(ahora)
    this.limpiar(ahora)
  }

  private limpiar(ahora: number) {
    const desde = ahora - this.l.ventana
    while (this.hechas.length && this.hechas[0] <= desde) this.hechas.shift()
  }

  /** Cuántas se hicieron en la última ventana. */
  usadas(ahora: number): number { this.limpiar(ahora); return this.hechas.length }

  /** Cuántas quedan en la ventana. */
  disponibles(ahora: number): number { return Math.max(0, this.l.busquedas - this.usadas(ahora)) }

  /**
   * Para arrancar un sockseek nuevo: cuántas búsquedas darle (--searches-per-time) y cuánto esperar antes (ms; 0: ya). Espera
   * hasta que vuelva a haber por lo menos `minimo` disponibles (las más viejas van saliendo de la ventana), o las que la corrida
   * va a necesitar, si son menos (`necesarias`): una vuelta de un tema no espera 17 (medido el 08/12: esperó 143 s por eso).
   */
  paraCorrida(ahora: number, necesarias = Infinity): { busquedas: number; espera: number } {
    const libres = this.disponibles(ahora)
    const minimo = Math.min(this.l.minimo, Math.max(1, Math.ceil(necesarias)))
    if (libres >= minimo) return { busquedas: libres, espera: 0 }
    // hace falta que salgan (minimo - libres) de las más viejas
    const sale = this.hechas[minimo - libres - 1]
    const espera = Math.max(0, sale + this.l.ventana - ahora + 1)
    return { busquedas: minimo, espera }
  }
}

/** Cuenta los avisos search_start nuevos de una corrida (Progress.busquedas) y los pasa al presupuesto. */
export function contador(p: Presupuesto, porBusqueda = 1) {
  let vistas = 0
  return (total: number, ahora: number) => {
    if (total > vistas) { p.anotar(ahora, (total - vistas) * porBusqueda); vistas = total }
  }
}
