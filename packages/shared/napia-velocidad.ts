// NAPIA: cuánto hace a la vez y cuánto espera (Opciones, «Velocidad»). Lo de fábrica lo eligió el autor el 08/12 (búsquedas: 5
// desde el 10/12, medido en docs/pruebas/2026-12-10-napia-ritmo-busquedas.md: casi el doble de rápido que 2, sin freno) y
// El autor todavía no lo confirmó (DECISIONES): por eso se puede cambiar, cada uno con su ⓘ.
// - descargas: cuántos temas baja sockseek a la vez (--concurrent-jobs; sockseek trae 20, pero con el puerto cerrado conviene menos);
// - busquedas: cuántas búsquedas a la vez (--concurrent-searches);
// - atascoMin: si nada avanza durante esos minutos, NAPIA relanza la corrida sin esperar el final (core/sockseek/relevo.ts).

export interface Velocidad {
  descargas?: number
  busquedas?: number
  atascoMin?: number
}

export const VELOCIDAD: Required<Velocidad> = { descargas: 10, busquedas: 5, atascoMin: 2 }

/** Los límites de cada uno (lo que se escribe fuera de esto se lleva al borde). */
export const LIMITES_VELOCIDAD: Record<keyof Velocidad, [number, number]> = { descargas: [1, 30], busquedas: [1, 5], atascoMin: [1, 30] }

/** Lo que vale de verdad: lo elegido dentro de sus límites, o lo de fábrica. */
export function velocidadDe(v: Velocidad | undefined): Required<Velocidad> {
  const de = (k: keyof Velocidad) => {
    const x = Math.round(Number(v?.[k]))
    const [min, max] = LIMITES_VELOCIDAD[k]
    return Number.isFinite(x) && v?.[k] != null ? Math.min(max, Math.max(min, x)) : VELOCIDAD[k]
  }
  return { descargas: de('descargas'), busquedas: de('busquedas'), atascoMin: de('atascoMin') }
}
