// NAPIA, la lista continua (continua.ts): qué recibe cada corrida y las opciones de la lista. Aparte para que continua.ts quede
// en lo que hace (el tope de renglones de tests/estilo.test.ts); continua.ts lo vuelve a exportar.
import type { Reintento } from './entrada'
import type { Presupuesto } from './presupuesto'
import { FORMAS, type Atasco, type Forma, type Motivo } from './relevo'
import type { Lentitud } from './lentitud'
import type { ControlCalidad } from './control'
import type { VigiaMuestras } from './muestra'
import type { SockseekRun } from './run'
import type { RegistroFlujo } from './registro-flujo'
import type { ExportTrack } from '../listexport'
import type { RunStatus, TrackProgress } from '@paila/shared/napia'

export interface Corrida<R extends ExportTrack> {
  /** Los temas de siempre (en el orden de la lista) y los que se piden de nuevo, con sus vetados (van primero). */
  filas: R[]
  reintentos: Reintento<R>[]
  /** Los que van derecho a un archivo ya mirado (`slsk://…`, mirado.ts): no se buscan. */
  dirigidos?: string[]
  /** Los temas de la lista de esta corrida (los mismos objetos: Progress los usa tal cual). */
  tracks: TrackProgress[]
  /** Cuántas búsquedas puede hacer (--searches-per-time) y el número de corrida. */
  busquedas: number
  n: number
  /** La vuelta «a fondo»: quien corre sockseek le suma la búsqueda a fondo (otra-vuelta.ts, A_FONDO). */
  aFondo?: boolean
}

export interface ContinuaOpciones<R extends ExportTrack> {
  rows: R[]
  /** El índice de sockseek de la lista (de ahí se saca lo trucho antes de pedirlo de nuevo). */
  indice: string
  /** Lo que llegó alguna vez, según el Historial, del más nuevo al más viejo: de quién es cada archivo (indice-anotar.ts, conSuArchivo). */
  llegaron?: () => { artist: string; title: string; path: string | null }[]
  control: ControlCalidad
  /** Arma la entrada (entrada.ts) y corre sockseek. */
  correr: (c: Corrida<R>) => SockseekRun
  /** Hay que frenar: lo cortaste, o un problema que va a pasar igual con la corrida siguiente. */
  frenar: (problema: RunStatus['problem']) => boolean
  /** Lo que suena trucho en un pedazo mientras baja (muestra.ts), para cada corrida. */
  muestreo?: (r: SockseekRun) => VigiaMuestras | null
  lentitud?: Lentitud
  atasco?: Atasco
  /** El registro del flujo de la lista (registro-flujo.ts): cada aviso de sockseek y lo que hace NAPIA. */
  registro?: RegistroFlujo
  /** Cuánto espera un tema en la cola de alguien sin recibir nada antes de probar otra copia (ms; de fábrica, cola.ts COLA_MAX). */
  cola?: number
  /** Las vueltas de lo pendiente, en orden (de fábrica, todas: VUELTAS). */
  formas?: readonly Forma[]
  /** «Bajar lo ya mirado» (mirado.ts): el archivo al que va derecho ese tema, si se miró hace poco. Solo en la primera corrida.
   *  `soloEse`: lo eligió la persona (versiones.ts): en todas las corridas va a ese archivo, y si no llega no se busca otro. */
  dirigir?: (t: TrackProgress) => { enlace: string; nombre: string; soloEse?: boolean } | null
  /** La preferencia de la vuelta «otro formato» (args.ts, OTRO_FORMATO, según la calidad). */
  otroFormato?: string
  /** Compartido entre listas (las búsquedas de una cuentan para la siguiente). */
  presupuesto?: Presupuesto
  /**
   * sockseek cuenta él mismo las búsquedas de los últimos 220 s, también las de antes (--search-ledger, 3.1.0-napia.11): cada
   * corrida arranca ya, con el cupo entero, y sockseek espera solo lo justo si hace falta. Sin esto, NAPIA espera el cupo.
   */
  ventanaPropia?: boolean
  /** Cuántos temas baja cada sockseek a la vez (--concurrent-jobs). */
  lugares?: number
  /** Cuántas búsquedas cuenta cada tema (con --desperate, sockseek hace varias por tema). */
  porBusqueda?: number
  /** Lo que no se pudo buscar de verdad: espera y veces (de fábrica, REBUSCAR). */
  rebuscar?: Rebuscar
  /** Algo que se ve cambió sin que sockseek dijera nada (los segundos de una espera): para avisarle a la pantalla. */
  alCambiar?: () => void
  /** No hay conexión ahora (por ejemplo, el router trabado que ve quien corre la lista): lo que se está buscando es dudoso. */
  sinConexion?: () => boolean
}

export interface Relevado { motivo: Motivo; at: number; malas: string[]; siguen: string[] }

/** Lo que no se pudo buscar de verdad: cuánto se espera antes de buscarlo de nuevo y cuántas veces (continua.ts, paso 5). */
export interface Rebuscar { espera: number; veces: number }
export const REBUSCAR: Rebuscar = { espera: 45_000, veces: 2 }

/** De fábrica: todas las vueltas (la cantidad va también al control de calidad: maxFuentes). */
export const VUELTAS: readonly Forma[] = FORMAS
