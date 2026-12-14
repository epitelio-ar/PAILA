// El contrato de NAPIA, la parte de bajar en tanda (varias listas en fila), el historial de lo que se bajó y las otras formas de
// buscar lo que no se encontró (reintento). Se usa desde './napia', que lo vuelve a exportar: se importa de ahí.

import type { NapiaList } from './napia'
import type { IntentoCarpeta } from './napia-disco'

/** Cómo está cada lista de la tanda. "frenada": terminó con un problema que frena las que siguen (la cuenta, el router…). */
export type EstadoTanda = 'espera' | 'bajando' | 'terminada' | 'cortada' | 'frenada'

/** Cuántos de cada cosa al terminar una lista. */
export interface ResumenLista {
  total: number
  bajados: number
  /** Ya se habían bajado antes con esta misma lista (sockseek los saltea). */
  yaEstaban: number
  noEncontrados: number
  noSePudieron: number
  /** Cortados o que no llegaron a terminar. */
  sinTerminar: number
  /** Ya estaban en PAILA y ni se buscaron. */
  yaEnPaila: number
  /** Llegaron truchos (calidad falsa): cuántos, cuántos se reemplazaron por otra fuente y cuántos solo estaban así. */
  descartados?: number
  reemplazados?: number
  soloFalsa?: number
  /** Venían a reemplazar una copia tuya y no apareció una mejor. */
  sinMejor?: number
}

export interface TandaItem {
  id: string
  list: NapiaList
  estado: EstadoTanda
  /** Cuántos temas se van a buscar (sin lo que ya está en PAILA ni repetidos). null: no se sabe todavía. */
  aBajar: number | null
  /** Es un reintento de lo que no se encontró, con otra búsqueda (va a la misma carpeta de la lista). */
  reintento: boolean
  resumen: ResumenLista | null
  /** Dónde quedaron sus temas (la carpeta de la lista). */
  folder: string | null
  /** Por qué se frenó, en castellano. */
  problema: string | null
  /** Un disco: cómo salió el intento de la carpeta entera (después se baja tema por tema lo que falta). */
  carpeta?: IntentoCarpeta | null
}

export interface TandaEstado {
  items: TandaItem[]
  /** La tanda se paró (un problema o la cortaste): las que faltan siguen en espera hasta que aprietes "Seguir". */
  frenada: { motivo: string } | null
}

/** Por qué no llegó un tema: nadie lo tiene, no se pudo bajar, solo se encontró en calidad falsa o no apareció uno mejor que el tuyo. */
export type EstadoFalta = 'noEncontrado' | 'fallo' | 'soloFalsa' | 'sinMejor'

/** Una lista que se bajó: lo que guarda el historial de NAPIA (historial.json en su carpeta de datos). */
export interface EntradaHistorial {
  id: string
  /** La lista de la tanda de la que salió (una misma lista puede bajarse varias veces: "Otra vez"). */
  tandaId: string
  lista: string
  reintento: boolean
  inicio: string
  fin: string
  carpeta: string | null
  total: number
  bajados: number
  yaEstaban: number
  yaEnPaila: number
  noEncontrados: number
  noSePudieron: number
  sinTerminar: number
  /** Calidad falsa (las entradas de antes del 24/10/2026 no lo tienen). */
  descartados?: number
  reemplazados?: number
  soloFalsa?: number
  sinMejor?: number
  cortada: boolean
  frenada?: boolean // se frenó sola con temas sin bajar (la conexión, la cuenta); antes del 08/12/2026 no se anotaba (napia-fin.ts)
  problema: string | null
  /** Lo que no llegó (para reintentar con otra búsqueda). */
  faltan: { artist: string; title: string; estado: EstadoFalta; detalle: string | null }[]
  llegaron: { artist: string; title: string; path: string | null }[]
}

export interface Busqueda { artist: string; title: string }
export type TipoVariante = 'limpia' | 'principal' | 'original'
/** Otra forma de buscar un tema que no se encontró (core/sockseek/reintento.ts). */
export interface Variante extends Busqueda {
  tipo: TipoVariante
  /** Cómo se llama esta forma de buscar ("Sin agregados"). */
  etiqueta: string
  /** Qué cambió respecto de la búsqueda de antes, en palabras ("Sin «feat. Snow»"). */
  cambios: string[]
}
