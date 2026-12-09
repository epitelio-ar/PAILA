// El rastro de lo que entró de afuera (NAPIA, la Bandeja, archivos que soltaste): dónde quedó cada tema hoy, a qué versión tuya
// reemplazó y si se puede recuperar, si fue a la papelera y cuál se quedó, o "ya no está y PAILA no lo movió". Lo arma
// packages/core/rastro-bajadas.ts; lo muestra Sonido («¿Dónde quedó cada tema?», ui/src/RastroBajadas.tsx).

/**
 * Qué pasó con un tema que entró, en una palabra (el orden es el de la pantalla):
 * - `reemplazo`: está en tu Música y una versión tuya fue a la papelera por él (Duplicados o un reemplazo).
 * - `nuevo`: está en tu Música y no reemplazó nada.
 * - `ganoTuya`: el que entró fue a la papelera por Duplicados: se quedó una versión tuya.
 * - `papelera`: el que entró fue a la papelera por otra cosa.
 * - `enBandeja`: sigue en la carpeta donde llegó, sin pasar a tu Música.
 * - `apartado`: la Bandeja lo apartó (a «usados» o «no-sirvió»).
 * - `sinBase`: está en tu Música pero PAILA todavía no lo leyó.
 * - `noEsta`: ya no está en ningún lado y PAILA no lo movió.
 * - `sinDisco`: el disco donde estaba no está conectado: no se puede saber.
 */
export type GrupoRastro = 'reemplazo' | 'nuevo' | 'ganoTuya' | 'papelera' | 'enBandeja' | 'apartado' | 'sinBase' | 'noEsta' | 'sinDisco'
export const GRUPOS_RASTRO: GrupoRastro[] = ['reemplazo', 'nuevo', 'ganoTuya', 'papelera', 'enBandeja', 'apartado', 'sinBase', 'noEsta', 'sinDisco']

/** Una versión tuya que fue a la papelera por el tema que entró. */
export interface TuVersion {
  /** Por Duplicados (se quedó el que entró) o por un reemplazo (Sonido, la Bandeja). */
  via: 'duplicados' | 'reemplazo'
  fileId: number
  /** Dónde estaba en tu Música (adonde vuelve si se recupera). */
  rel: string
  /** Cuándo fue a la papelera (dos versiones tuyas pueden haber estado en el mismo lugar en días distintos). */
  at: string
  /** Todavía está en la papelera de PAILA y se puede recuperar. */
  recuperable: boolean
  /** La papelera ya se vació: no vuelve. */
  vaciada: boolean
  /** Para recuperarla (Duplicados): la tanda de la papelera. */
  batchId: number | null
  /** Para deshacerlo (reemplazo): el reemplazo. */
  replacementId: number | null
}

/** Un paso del recorrido, para el detalle. */
export interface PasoRastro {
  que: 'bandeja' | 'movido' | 'mejorado' | 'papelera' | 'reemplazo' | 'apartado'
  rel: string
  at: string | null
}

export interface RastroTema {
  /** La ruta con que entró (la que anotó NAPIA o la Bandeja). */
  path: string
  artist: string | null
  title: string | null
  grupo: GrupoRastro
  /** Dónde está hoy en tu Música (null si no está). */
  hoy: { rootId: number; rel: string; fileId: number } | null
  /** El que entró fue a la papelera: de qué tanda, si se vació y cuál se quedó. */
  enPapelera: { fileId: number; batchId: number; rel: string; vaciada: boolean; motivo: string | null; seQuedo: { fileId: number; rel: string } | null } | null
  /** Las versiones tuyas que fueron a la papelera por él. */
  tuyas: TuVersion[]
  /** Después lo reemplazó una copia mejor (que vino después): dónde quedó esa. */
  mejorado: { rel: string; replacementId: number } | null
  /** Dónde está afuera de tu Música (la Bandeja, «usados», «no-sirvió»), o dónde estaba en tu Música si ya no está. */
  afuera: string | null
  pasos: PasoRastro[]
}

/** Cuántos de cada grupo, y las versiones tuyas: las que se pueden recuperar y las que ya se vaciaron. */
export interface ResumenRastro {
  total: number
  grupos: Record<GrupoRastro, number>
  tuyas: { total: number; recuperables: number; vaciadas: number }
}

/** Una lista del historial de NAPIA, para elegir cuál mirar. */
export interface ListaRastro {
  id: string
  lista: string
  inicio: string
  fin: string
  llegaron: number
  /** Temas que quedaron sin bajar (la cortaste o se frenó por la conexión). 0: terminó. */
  sinTerminar: number
  /** Cómo terminó: la cortaste, se frenó sola (la conexión, la cuenta) o terminó. */
  como: 'cortada' | 'frenada' | 'terminada'
  problema: string | null
}

export interface DetalleRastro { lista: ListaRastro | null; temas: RastroTema[]; resumen: ResumenRastro }

/** Un tema de «Faltan» que figuraba como «llegó» y cuyo archivo ya no está en ningún lado: volvió a faltar. */
export interface FaltaQueVuelve { wantedId: number; artist: string; title: string; path: string; at: string }

/** Lo que pasó al recuperar o deshacer desde «¿Dónde quedó cada tema?». */
export interface ResultadoRastro { hechos: number; fallas: { rel: string; error: string }[] }
