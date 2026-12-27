// Dónde estabas en una pantalla larga (Discos): cuánto habías bajado y cuál fue la última que tocaste, para que al volver de adentro de
// un disco, o de otra pantalla, quede igual. Dura mientras PAILA está abierta.

/** Lo que hace falta de la zona que se desplaza. */
export interface Zona { scrollTop: number }

class Lugar {
  private bajado = 0
  /** La última caja que tomó el foco. */
  ultimo = 0
  /** Se desplazó. Sin ancho todavía no hay renglones: lo que diga la zona no cuenta. */
  bajo(zona: Zona, ancho: number) { if (ancho > 0) this.bajado = zona.scrollTop }
  /** Vuelve a donde estabas. Sin ancho la zona está vacía y no puede bajar: espera al próximo aviso. */
  volver(zona: Zona, ancho: number) { if (ancho > 0 && this.bajado) zona.scrollTop = this.bajado }
}

const lugares = new Map<string, Lugar>()
export function dondeEstabas(clave: string): Lugar {
  let l = lugares.get(clave)
  if (!l) lugares.set(clave, l = new Lugar())
  return l
}
