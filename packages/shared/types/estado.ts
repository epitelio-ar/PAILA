// "El estado de la colección" (MASTERPLAN-5, 3.1 y etapa 1): cuánto falta en cada parte, contado de la música y no de marcas.
// Lo calcula el núcleo (core/estado.ts) desde la base; el Inicio y las pestañas lo leen por un solo pedido.
import type { OrganizeOptions } from './cleanup'
import type { CollectionKind } from './library'
import type { NotaDesde } from '../nota-mala'

/** Las partes, en el orden en que conviene hacerlas (los repetidos primero: no se arregla lo que se va a tirar). */
export type GrupoEstado = 'repetidos' | 'internet' | 'nombres' | 'tapas' | 'carpetas' | 'sonido'
export const GRUPOS_ESTADO: readonly GrupoEstado[] = ['repetidos', 'internet', 'nombres', 'tapas', 'carpetas', 'sonido']

/** Un renglón de "Ver cuáles": un tema (o un disco entero, en tapas) con lo que se muestra. */
export interface FilaEstado { ids: number[]; texto: string; detalle?: string }

export interface GrupoCuenta {
  /** Cuántos temas faltan (discos, en tapas). 0 = hecho. null = todavía no se puede saber (`espera` dice por qué). */
  n: number | null
  /** Los primeros que faltan (hasta 300), para "Ver cuáles" y "Dejar como está". */
  filas: FilaEstado[]
  /** Los que la persona dejó como están: no cuentan ni vuelven a aparecer. */
  dejados: number
  /** Carpetas: contestó «No tocar mis carpetas» en Ordenar. No hay nada que contar, y se dice por qué. */
  noTocar?: true
  /** Esos mismos, con el renglón que tendrían (hasta 300), para verlos y volverlos de a uno (E49). */
  dejadas?: FilaEstado[]
  /** Por qué no hay número: PAILA sigue escuchando la música, lo está calculando, o no se pudo contar (`error` dice qué pasó). Con número: es el último que se supo, y se está por contar de nuevo. */
  espera?: 'escuchando' | 'calculando' | 'error'
  error?: string
  /**
   * Lo que se cuenta aparte, según la parte: repetidos = grupos que se parecen solo por el nombre (para decidir vos); tapas = discos
   * sin revisar (de `n`); carpetas = temas que solo cambiarían de nombre (de `n`).
   */
  aparte?: number
  /** Carpetas: los que irían al mismo lugar que otro. No están en `n`: el botón «Sumar» no los mueve hasta que la persona lo resuelva. */
  chocan?: number
}

/**
 * Cómo va el análisis (core/estado-escuchar.ts), con los primeros 300 de cada uno para «Ver cuáles». Cuenta todo lo que PAILA analiza,
 * no solo la Música: es la misma cola que muestra la tira de arriba. Lo que ya está es `de - faltan - noSePudo`.
 */
export interface SinEscuchar {
  /** Cuántos temas analiza en total, y cuántos de esos no son de Música (Producción, Sets…), por tipo. */
  de: number
  otros: { kind: CollectionKind; n: number }[]
  /** Temas en la cola del análisis: PAILA los escucha sola. */
  faltan: number
  /** Temas que el análisis no pudo escuchar (dañados, sin memoria…): el detalle de cada renglón dice por qué. */
  noSePudo: number
  filasFaltan: FilaEstado[]
  filasNoSePudo: FilaEstado[]
}

export interface EstadoColeccion {
  total: number
  /** Temas que PAILA ya escuchó (tienen su nota). */
  escuchados: number
  /** Hay datos para decir cómo suena la música: 50 temas escuchados o el 10 %. Antes no hay veredicto. */
  hayVeredicto: boolean
  /** Cómo va el análisis: qué falta y qué no se pudo (sin esto, lo que falta es `total - escuchados` y no se sabe cuál de los dos). */
  escuchar?: SinEscuchar
  grupos: Record<GrupoEstado, GrupoCuenta>
  /** La regla con que se cuenta "fuera de su carpeta": la última que aplicaste en Organizar, o la de fábrica. */
  regla: OrganizeOptions
  /** La regla está guardada en la base (si no, es la de fábrica: quien ordenó antes del 02/11 la tenía solo en la ventana). */
  reglaGuardada: boolean
  /** Los WAV y AIFF que se pueden pasar a FLAC y cuánto se ahorra (el renglón «Espacio» del Inicio): llega con lo demás, sin otro pedido. */
  wav: { count: number; saving: number }
  /** Desde qué nota un tema cuenta como mala (el ajuste de «Mejorar calidad»; de fábrica, D). */
  notaDesde: NotaDesde
  /** Temas que llegaron desde la última vez que ordenaste: el mismo número que dice Ordenar (core/ordenar-nuevos.ts). */
  nuevos?: number
  /** Desde esta cuenta PAILA siguió escuchando o leyendo, y todavía no se volvió a contar (core/estado.ts, `respiro`). */
  viejo?: true
}

export interface EstadoApi {
  /** Cómo está la colección ahora (sale de la base: si deshacés algo, vuelve a contar). */
  estado(): Promise<EstadoColeccion>
  /** "Dejar como está": esos temas dejan de contar en esa parte (con `si` = false, vuelven; 'todos', todos los de esa parte). Queda en la base. */
  dejarComoEsta(grupo: GrupoEstado, ids: number[] | 'todos', si?: boolean): Promise<EstadoColeccion>
  /** Guarda la regla de carpetas con que se cuenta (la que la ventana recordaba de antes del 02/11) y el estado nuevo. */
  estadoRegla(o: OrganizeOptions): Promise<EstadoColeccion>
  /** Avisa cuando el estado cambió por algo que terminó de calcularse aparte (los repetidos). Devuelve cómo dejar de escuchar. */
  onEstado(cb: () => void): () => void
}
