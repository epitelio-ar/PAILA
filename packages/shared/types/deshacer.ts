// Deshacer por partes (D242): de una tanda del Historial, un solo tipo de cambio o una sola cosa. Antes de hacer nada, el motor dice qué
// más vuelve («también vuelve…»), qué no se puede y por qué (core/deshacer-plan.ts); después lo hace (core/deshacer-hacer.ts).
import type { HistoryRef, HistoryUndoResult } from './history'

/**
 * Los tipos de cambio que se pueden deshacer sueltos. 'nombres' = el nombre del archivo y la extensión; 'movido' = la carpeta, con el
 * nombre que cambió al moverlo (por la regla de carpetas); 'datos' = lo escrito adentro, menos la tapa; 'tapas' = la de adentro del
 * archivo y el cover.jpg; 'papelera' = temas, archivos que no son música y comprimidos; 'copias' = reemplazos, conversiones y recortes;
 * 'carpetas' = las vacías que se sacaron.
 */
export type TipoDeCambio = 'nombres' | 'datos' | 'tapas' | 'movido' | 'papelera' | 'copias' | 'carpetas'

/** Un tipo de una tanda: cuántos cambios siguen hechos, cuántos ya se deshicieron y cuántos se borraron para siempre. */
export interface TipoDeTanda {
  tipo: TipoDeCambio
  hechos: number; deshechos: number; borrados: number
  /** En 'movido': a cuántos, al moverlos, les cambió también el nombre (eso vuelve con el lugar, no con «los nombres»). */
  conNombre?: number
}

/** Qué deshacer: de esa tanda, todo, un tipo, o esas cosas (`clave` de cada renglón del detalle). */
export interface PedidoDeshacer { tanda: HistoryRef; tipo?: TipoDeCambio; cosas?: string[] }

/** Algo que no se pidió y vuelve igual, con su porqué. `cosas`: las claves de los renglones. */
export interface TambienVuelve { motivo: string; tipo: TipoDeCambio; tanda: HistoryRef; cambios: number; texto: string; cosas: string[] }
/** Algo que se pidió y no se puede. `ejemplos`: los primeros archivos. */
export interface NoSePuede { motivo: string; cambios: number; texto: string; cosas: string[]; ejemplos: string[] }

export interface PlanDeshacer {
  /** Cuántos cambios de los pedidos se deshacen. */
  cambios: number
  /** Cuántos temas o archivos toca, con lo que arrastra. */
  archivos: number
  tambien: TambienVuelve[]
  noSePuede: NoSePuede[]
  /** Se deshace, y algo que hizo la persona encima se va a la papelera de PAILA: sus cambios en una copia mejor, o su cover.jpg. */
  aLaPapelera: NoSePuede[]
  /** De los pedidos, los que se borraron para siempre: no vuelven, y no es una falla (D229). */
  borrados: number
  /** Temas a los que les vuelven los datos y el sonido, pero no van a quedar byte a byte como antes: sus respaldos ya no están o están dañados. */
  sinRespaldo: number
  /** Lo que la persona vio. Se manda al deshacer: si desde entonces cambió algo de esto, no se hace y vuelve el plan nuevo. */
  firma: string
}

/** `cambio`: el plan de ahora, si ya no es el que se mostró (no se tocó nada). `parecidos`: ver `sinRespaldo`, los que pasaron. */
export interface ResultadoDeshacer extends HistoryUndoResult { cambio?: PlanDeshacer; parecidos?: number }
