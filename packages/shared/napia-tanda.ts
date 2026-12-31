// El contrato de NAPIA, la parte de bajar en tanda (varias listas en fila), el historial de lo que se bajó y las otras formas de
// buscar lo que no se encontró (reintento). Se usa desde './napia', que lo vuelve a exportar: se importa de ahí.

import type { NapiaList } from './napia'
import type { IntentoCarpeta } from './napia-disco'
import type { MotivoTrucho } from './napia-calidad'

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
  /** Quedaron en la Bandeja para que los escuches (otra mezcla que la tuya): ni bajados ni faltan. */
  paraEscuchar?: number
  /** De los bajados, cuántos llegaron sin que se pudiera revisar su calidad (antes del 25/12/2026 no se contaba). */
  sinRevisar?: number
}

export interface TandaItem {
  id: string
  list: NapiaList
  estado: EstadoTanda
  /** Cuántos temas se van a buscar (sin lo que ya está en PAILA ni repetidos). null: no se sabe todavía. */
  aBajar: number | null
  /** Es un reintento de lo que no se encontró, con otra búsqueda (va a la misma carpeta de la lista). */
  reintento: boolean
  /** Lo que se eligió a mano («Elegir cuál»): cada tema va derecho a su archivo (core/sockseek/versiones.ts). */
  eleccion?: true
  /** Es una ronda de la otra vuelta sola (0, 1, 2…): cada una prueba una búsqueda más simple (core/sockseek/otra-vuelta.ts). */
  ronda?: number
  resumen: ResumenLista | null
  /** NAPIA se cerró mientras bajaba (o se apagó la PC) y esa pasada pudo quedar sin entrada en el Historial: la que la sigue dice también lo que ya había llegado (de-antes.ts). */
  retomada?: boolean
  /** Al empezar la pasada ya había temas en su carpeta que nunca se avisaron (con el Historial borrado, por ejemplo): si después se corta, no se sabe cuáles son del corte. */
  yaHabia?: boolean
  /** Dónde quedaron sus temas (la carpeta de la lista). */
  folder: string | null
  /** Por qué se frenó, en castellano. */
  problema: string | null
  /** Un disco: cómo salió el intento de la carpeta entera (después se baja tema por tema lo que falta). */
  carpeta?: IntentoCarpeta | null
}

/**
 * De qué bajada es cada lista de la tanda: la que se pidió, aunque sea un reintento de ella. Es su identificador
 * y no su nombre: hay varias «Temas sueltos» por día, y la misma playlist se puede bajar dos veces. Los reintentos de antes del
 * 30/12/2026 no lo dicen: van con la que tiene su nombre.
 */
export const raizDe = (i: TandaItem, items: TandaItem[]): string => i.list.de ?? (i.reintento ? items.find((x) => !x.reintento && mismoNombre(x.list.name, i.list.name))?.id : null) ?? i.id
const mismoNombre = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export interface TandaEstado {
  items: TandaItem[]
  /** La tanda se paró (un problema o la cortaste): las que faltan siguen en espera hasta que aprietes "Seguir". */
  /** `sigue`: la lista que va a volver a probar sola al rato (se frenó por la conexión: reanudar.ts). */
  frenada: { motivo: string; sigue?: string } | null
  /**
   * Cuántas veces NAPIA le sumó algo al historial desde que abrió: la pantalla lo vuelve a leer solo cuando este número cambia
   * (antes lo releía entero con cada aviso de la tanda, casi 1 MB en una PC con mucho bajado: E177, 22/12).
   */
  historial?: number
  /** Los datos de NAPIA que ahora no se dejan leer o guardar, para decirlo arriba (sin el dato o vacío: todo bien). */
  datos?: AvisoDatos[]
  /** Cambia si los ajustes estaban tomados al abrir y recién ahora se leyeron: la pantalla los vuelve a pedir. */
  ajustes?: number
}

/**
 * Qué pasa con unos datos de NAPIA (core/datos/archivo-cuidado.ts). `espera`: otro programa los tiene tomados y lo nuevo espera al
 * lado; `sinGuardar`: lo nuevo tampoco se pudo dejar al lado; `roto`: no se entendían, quedaron en `aparte` y se empezó de nuevo.
 */
export interface AvisoDatos { que: 'ajustes' | 'listas' | 'historial' | 'memoria' | 'avisos'; pasa: 'espera' | 'sinGuardar' | 'roto'; aparte?: string }

/** Por qué no llegó un tema: nadie lo tiene, no se pudo bajar, solo se encontró en calidad falsa o no apareció uno mejor que el tuyo. */
export type EstadoFalta = 'noEncontrado' | 'fallo' | 'soloFalsa' | 'sinMejor'

/** Una lista que se bajó: lo que guarda el historial de NAPIA (historial.json en su carpeta de datos). */
export interface EntradaHistorial {
  id: string
  /** La lista de la tanda de la que salió (una misma lista puede bajarse varias veces: "Otra vez"). */
  tandaId: string
  /** Si salió de otra (un reintento), de cuál (`raizDe`). */
  de?: string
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
  /** De los bajados, cuántos llegaron sin poder revisarse (las entradas de antes del 25/12/2026 no lo tienen). */
  sinRevisar?: number
  cortada: boolean
  frenada?: boolean // se frenó sola con temas sin bajar (la conexión, la cuenta); antes del 08/12/2026 no se anotaba (napia-fin.ts)
  problema: string | null
  /** Lo que no llegó (para reintentar con otra búsqueda). */
  /** `motivo`, con `soloFalsa`: por qué no sirvió lo que llegó (lo de antes del 25/12/2026 no lo trae: se reconoce por el detalle). */
  /** `origen`, si se buscó con otro nombre (la vuelta automática, «Buscar de otra forma»): el tema como se pidió. Sin él contaría dos veces (napia-cuantos.ts). `renglones`: de cuáles de la lista salió (como-se-pide.ts; antes del 31/12/2026 no se guardaba). */
  /** `elegir`: alguien lo tiene, pero no como se pidió: se puede elegir cuál (napia-en-curso.ts, `sePuedeElegir`). */
  faltan: { artist: string; title: string; estado: EstadoFalta; detalle: string | null; motivo?: MotivoTrucho; elegir?: true; origen?: Busqueda; renglones?: number[]; /** Se lee sin pasar el mouse (quedó otra copia en uso, sin mirar). */ aviso?: string }[]
  /** `nota`: la de la revisión (las entradas de antes del 31/12/2026 no la tienen). */
  llegaron: { artist: string; title: string; path: string | null; nota?: string; /** Lo elegiste a mano entre las versiones que había. */ elegido?: true; origen?: Busqueda; renglones?: number[] }[]
  /** Los que ya estaban en la carpeta de la lista: no son bajados de esta pasada (antes del 31/12/2026 solo se guardaba cuántos). */
  estaban?: { artist: string; title: string; path: string | null; origen?: Busqueda; renglones?: number[] }[]
  /** Lo que sacaste de la lista con la X: ni llegó ni falta. */
  sacados?: (Busqueda & { renglones?: number[] })[]
  /** La lista como se pidió, en su orden (no va en los reintentos; antes del 31/12/2026 no se guardaba): para armar la playlist después. */
  pedida?: { artist: string; title: string; album?: string | null; duration?: number | null; renglones?: number[] }[]
  /** Lo que ya estaba en la carpeta y nunca se había avisado (core/sockseek/de-antes.ts). No son bajados de esta pasada; en el total cuentan, una sola vez (napia-cuantos.ts). */
  deAntes?: { artist: string; title: string; path: string | null; origen?: Busqueda; renglones?: number[] }[]
  /** Lo `deAntes` llegó en una pasada que se cortó de golpe (se cerró NAPIA o se apagó la PC): se puede decir así. */
  porCorte?: boolean
  /** La anotó una NAPIA que, si se corta antes de avisarle a PAILA, lo avisa al abrirse (core/sockseek/fines.ts, faltaSuFin). Las de antes del 26/12/2026 no lo tienen. */
  conFin?: true
  /** Lo que quedó en la Bandeja para que escuches, con su motivo (las entradas de antes del 26/12/2026 no lo tienen). */
  paraEscuchar?: { artist: string; title: string; path: string | null; detalle: string | null; origen?: Busqueda; renglones?: number[]; aviso?: string }[]
}

export interface Busqueda { artist: string; title: string }

// «Buscar de otra forma» con formas concretas (core/sockseek/formas-de-buscar.ts, 14/12)
/** Lo escrito en el campo de «Buscar de otra forma», como pedido: «Artista - Tema» se separa; sin guion, todo va como título (Soulseek busca las palabras). */
export function deLoEscrito(s: string): Busqueda {
  const x = s.replace(/\s+/g, ' ').trim()
  const m = x.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  return m ? { artist: m[1], title: m[2] } : { artist: '', title: x }
}
/** Una búsqueda de un clic: qué ronda es y cómo se llama. */
export interface Sugerencia extends Busqueda { ronda: number; etiqueta: string }
/** La ronda de las palabras clave (core/sockseek/otra-vuelta.ts, RONDA_CLAVE): sin pedir el título entero en el nombre del archivo. */
export const RONDA_PALABRAS = 3
/**
 * Con qué ronda va un pedido de «Buscar de otra forma» (decide las opciones de sockseek: otra-vuelta.ts, aFondoDe). Una sugerencia,
 * la suya; la búsqueda armada sin tocar, la de su ronda; palabras sueltas (sin artista), la de las palabras clave. Hasta el 15/12
 * todo iba como un título entero: «Luis Miguel Sera amas HOUSE REMIX» tenía que estar así en el nombre del archivo, y la vuelta
 * de esa mañana trajo 0 de 93 (revisión diaria de tropiezos). Lo escrito a mano con guion: como siempre (undefined).
 */
export function rondaDe(b: Busqueda & { ronda?: number }, armada?: { texto: string; ronda: number }): number | undefined {
  if (typeof b.ronda === 'number') return b.ronda
  if (armada && enUnaLinea(b) === armada.texto) return armada.ronda
  return b.artist.trim() ? undefined : RONDA_PALABRAS
}
/** Una búsqueda escrita como en el campo: «Artista - Tema» (o solo el tema). */
export const enUnaLinea = (b: Busqueda) => (b.artist.trim() ? `${b.artist.trim()} - ${b.title.trim()}` : b.title.trim()).replace(/\s+/g, ' ')

export interface FormasDeBuscar {
  /** La búsqueda escrita, para cambiarla a mano: la más simple de las rondas, como «Artista - Tema» (`enUnaLinea`). */
  armada: string
  /** De qué ronda es la armada (rondaDe). */
  armadaRonda: number
  /** Hasta 3 búsquedas distintas de la de antes, de la más parecida a la más simple. */
  sugerencias: Sugerencia[]
  /** Quedó algo en «descartados» (llegó trucho, no mejor que el tuyo u otra versión): se puede mirar y elegir uno a mano. */
  verLoQueAparecio: boolean
  /** El disco del tema, para buscarlo entero (null si no se sabe). */
  discoEntero: Busqueda | null
}

export interface Falta extends Busqueda { estado: EstadoFalta; detalle?: string | null; album?: string | null }
export type TipoVariante = 'limpia' | 'principal' | 'original'
/** Otra forma de buscar un tema que no se encontró (core/sockseek/reintento.ts). */
export interface Variante extends Busqueda {
  tipo: TipoVariante
  /** Cómo se llama esta forma de buscar ("Sin agregados"). */
  etiqueta: string
  /** Qué cambió respecto de la búsqueda de antes, en palabras ("Sin «feat. Snow»"). */
  cambios: string[]
}

/** Lo que dice el `_index.csv` de una lista que ya se bajó antes. */
export interface IndexSummary {
  file: string
  bajados: number
  noEncontrados: number
  pendientes: number
  /** Archivos .incomplete: quedaron a medio bajar. */
  aMedias: number
}
