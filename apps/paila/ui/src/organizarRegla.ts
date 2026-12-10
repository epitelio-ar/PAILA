// Con qué regla arranca Organizar: la guardada en la base, que es con la que cuentan el Inicio y Ordenar. Antes arrancaba con la que
// recordaba esta ventana, que podía ser otra (o la de fábrica en una PC nueva): por eso las tres pantallas daban números distintos
// (auditoría del 09/12; el autor: una sola regla para todo). La de la ventana queda solo para quien todavía no guardó ninguna.
import type { EstadoColeccion, OrganizeOptions } from '@paila/shared/types'

type Regla = { rule: string; dest: string; soloCarpetas?: boolean }

/** La regla con que arranca la pantalla: la guardada si hay; si no, la que recordaba la ventana (o la de fábrica). */
export function reglaInicial(estado: Pick<EstadoColeccion, 'regla' | 'reglaGuardada'> | null | undefined, deLaVentana: Regla): Regla {
  return estado?.reglaGuardada ? { rule: estado.regla.rule, dest: estado.regla.dest, soloCarpetas: !!estado.regla.soloCarpetas } : deLaVentana
}

/** ¿La regla que está en pantalla es otra que la guardada? (Entonces el Inicio y Ordenar todavía cuentan con la anterior.) */
export function esOtraRegla(estado: Pick<EstadoColeccion, 'regla' | 'reglaGuardada'> | null | undefined, enPantalla: OrganizeOptions): boolean {
  if (!estado?.reglaGuardada) return false
  const g = estado.regla
  return g.rule !== enPantalla.rule || g.dest !== enPantalla.dest || !!g.soloCarpetas !== !!enPantalla.soloCarpetas
}
