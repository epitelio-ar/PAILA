// Tipos de la limpieza: duplicados, papelera, organizador de carpetas y espacio.
import type { ClaseCanales } from '../canales'

/**
 * Un grupo de Duplicados. exact = el mismo archivo (o el mismo audio bit a bit); quality = el mismo audio en otra calidad
 * (por la huella acústica); probable = mismos tags y duración; version = versiones del mismo tema (radio edit, extended,
 * remix): NO son duplicados y nunca se propone tirar ninguna (keep = null).
 */
export type DupLevel = 'exact' | 'quality' | 'probable' | 'version'
/** Lo que la persona dijo de una copia: se queda, va, no va (la deja), o se borran todas las del grupo. */
export type Dicho = 'queda' | 'va' | 'deja' | 'todas'
/** Lo último que encontró Duplicados. `esperan`: cuántos grupos tienen copias en un disco que no está, y qué falta conectar. */
export interface RepetidosAlDia { grupos: GrupoAlDia[]; at: string; cambiaron: number; esperan?: { grupos: number; falta: string[] } }
export interface DupGroup {
  level: DupLevel; label: string; why: string; items: DupItem[]; keep: number | null; similarity: number | null
  /** Algo para mirar antes de elegir (por ejemplo, el mismo audio con títulos de temas distintos: un archivo mal nombrado). */
  warning: string | null
  /** Solo se parecen por el nombre: no se tilda para la papelera de fábrica, decide la persona escuchándolos (riesgo 1, MASTERPLAN-5). */
  decidir?: boolean
  /** Ya está en lo que vas a aplicar: la copia que se queda (core/repetidos-guardados.ts). */
  propuesto?: number
  /** De un grupo que ya está en la lista, o del que la persona ya dijo algo: las copias que todavía no están resueltas. */
  falta?: number[]
  /** «Ordenar todo» suma sola alguna de sus copias: esas ya cuentan como «a la papelera» en el Inicio y en Arreglar (core/identidad/politica.ts). */
  sola?: true
  /** Lo que eligió la persona (core/repetidos-dicho.ts): la que se queda (0: se borran todas; null: ninguna todavía) y las que van. */
  elegida?: { queda: number | null; van: number[] }
  /** Las copias que llegaron después de que eligió: van sin tildar hasta que diga. */
  nuevas?: number[]
  /** Lo puso en «Decidir después»: no se propone solo en ningún lado. */
  despues?: true
  /** Ya están todas en lo que vas a aplicar, sin ninguna que se quede («Borrar las dos / todas»). */
  todas?: boolean
}
/** Una copia que va a la papelera. `por`: la que se queda en su lugar (null: ninguna, «Borrar todas»). `ya`: está en la lista de Aplicar, o la suma sola «Ordenar todo»; si no, falta el botón «Sumar». */
export interface CopiaQueVa { id: number; por: number | null; ya?: 'lista' | 'sola' }
/** Un grupo como está hoy (core/repetidos-mirar.ts): de acá salen la pantalla, Ordenar todo y todos los números. */
export interface GrupoAlDia extends DupGroup {
  /** La que se queda (0: se borran todas; null: todavía ninguna). */
  queda: number | null
  /** Las que van. */
  van: CopiaQueVa[]
  /** Algo del grupo espera a la persona. */
  espera?: boolean
  /** Las que la persona dijo que no se van, sin contar la que eligió acá: elegir otra (o la misma de nuevo) no las manda. */
  dichas?: [number, 'queda' | 'deja'][]
  /** Las que eligió para quedarse y cuyo archivo cambió después: ya no valen como elegidas, se vuelve a preguntar. */
  cambiadas?: number[]
}
export interface TrashBatch { batchId: number; createdAt: string; reason: string | null; files: number; bytes: number; restored: boolean }
export interface TrashItem { id: number; batchId: number; rel: string; size: number; reason: string | null }
/** Una carpeta que una operación creó en la papelera, con su nombre exacto («2026-12-13_10-00-00_tanda-3_k9x2»): lo único que
 * «Borrar definitivo» puede borrar (core/purge.ts, purgeCarpetas). Nunca se busca por un pedazo del nombre. */
export interface CarpetaPapelera { rootId: number; carpeta: string }
/** `borrados`: al restaurar, los que no volvieron porque se borraron para siempre (se vació la papelera). No es una falla (D229). */
export interface TrashResult { batchId: number | null; moved: number; failed: { fileId: number; rel: string; error: string }[]; carpetas?: CarpetaPapelera[]; borrados?: number }
/** Una tanda de la papelera (carpeta dentro de _PAILA/papelera). key = "rootId|carpeta"; ageDays = días desde que se creó. */
/** `trash`: la papelera donde está ("_PAILA/papelera", o "Rock/_PAILA/papelera" si la carpeta se unió con otra). */
export interface TrashFolder {
  key: string; rootId: number; rootPath: string; trash: string; folder: string; createdAt: string; ageDays: number; kind: 'temas' | 'reemplazo' | 'deshecho' | 'limpieza' | 'comprimido' | 'respaldo' | 'otro'; label: string; files: number; bytes: number
  /** Qué se pierde si se vacía (core/papelera-pierde.ts, E154): de dónde vino, cuántos archivos no tienen otra copia segura en tu
   * música, qué renglones del Historial dejan de poder deshacerse (sus claves, para no contar dos veces uno repartido en varias
   * carpetas) y cuántos archivos de esos renglones; en «Lo demás», qué es (`detalle`). `otraVersion`: de los sin otra copia, cuántos
   * tienen en tu música la que se quedó en Duplicados, pero no es seguro que sea la misma grabación (otra versión, o sin huella). */
  origen?: OrigenPapelera; sinOtraCopia?: number; otraVersion?: number; cambios?: string[]; deshacen?: number; detalle?: DetallePapelera
}
/** De dónde vino lo que está en la papelera: versiones tuyas que PAILA cambió por otra (reemplazos y conversiones), la copia nueva
 * de un reemplazo que deshiciste, temas que sacaste sin quedarte con otra copia, lo que PAILA no tiene anotado (otra base, un
 * vaciado cortado), copias repetidas (queda otra) y lo demás (lo que no es música, comprimidos, respaldos…). */
export type OrigenPapelera = 'reemplazos' | 'deshechos' | 'aMano' | 'desconocido' | 'repetidos' | 'resto'
/** Qué hay en «Lo demás». */
export type DetallePapelera = 'limpieza' | 'comprimido' | 'respaldo' | 'tapas' | 'separado'
/**
 * Cuánto ocupa la papelera de PAILA (core/purge.ts `trashSummary`), para la barra lateral, el aviso del Inicio y la pantalla
 * Papelera: de respaldos, de temas (los mandados y los originales de reemplazos) y lo demás. `warn`: en algún disco pasa de
 * 5 GB (o del 5 % del disco, si es chico); `limit` = ese tope (el del disco más chico con papelera).
 */
export interface TrashSummary { bytes: number; files: number; backups: number; tracks: number; other: number; warn: boolean; limit: number; offline: number }
/** Todo lo que ocupa la papelera en las carpetas conectadas. offline = carpetas de música con el disco desconectado (no se cuentan). */
export interface TrashUsage { bytes: number; files: number; folders: TrashFolder[]; offline: number }
export interface PurgeResult { deleted: number; bytes: number; folders: number; kept: { rel: string; why: string }[]; failed: { rel: string; error: string }[] }

/** `soloCarpetas`: cada tema va a su carpeta pero el archivo conserva su nombre (sin el n.º de pista ni el título de la regla). */
export interface OrganizeOptions { rule: string; dest: string; soloCarpetas?: boolean }
export interface PlannedMove { fileId: number; rootId: number; from: string; to: string }
/**
 * `clashes`: los temas que chocan con otro que va (o ya está) en el mismo lugar y quedarían con "(2)". Casi siempre son el
 * mismo tema repetido: la pantalla avisa antes y ofrece pasar por Duplicados (decidido el 22/10). `with` = el
 * otro (de dónde viene el que va a ese lugar, o el archivo que ya está ahí).
 */
/** `inRekordbox`: cuántos de los que se mueven vinieron del rekordbox.xml (Rekordbox los pierde hasta volver a importar). */
export type MotivoSalteo = 'sinTags' | 'mismosTags' | 'set' | 'dejado' | 'espera'
export interface OrganizePlan { moves: PlannedMove[]; inRekordbox?: number; alreadyOk: number; skipped: { fileId: number; rel: string; reason: string; /** por qué: sin artista o título que sirvan, varios con los mismos (Ordenar pregunta de quién es), un set, dejado como está, o espera que decidas si es un duplicado */ motivo: MotivoSalteo }[]; extras: { rootId: number; from: string; to: string }[]; conflicts: number; clashes?: { fileId: number; from: string; to: string; with: string; /** el otro, si es un tema */ conId?: number | null }[]
  /** Lo que está en `moves` y no se mueve todavía (core/organizer-espera.ts). Quien lee el plan pregunta a `resumenMudanza` (shared/mudanza.ts). */
  esperan?: { /** los dos de cada choque sin contestar */ choque: number[]; discos: DiscoEnEspera[] } }
/** Un disco que no se muda porque a alguno de sus temas le falta una respuesta. `ids`: los que se mudarían y esperan; `faltan`: cuántos hay que contestar; `porChoque`: todos son «dos que irían al mismo lugar».
 * `porRepetidos`: no falta contestar nada, sino aplicar los repetidos ya elegidos, y `faltan` dice cuántas copias (solo en el plan de hoy). 'lugar': la que queda va a
 * tomar el lugar de la que se va; 'choque': la que se va ocupa el lugar adonde iría la que queda. */
export interface DiscoEnEspera { disco: string; carpeta: string; ids: number[]; faltan: number; porChoque?: true; porRepetidos?: 'lugar' | 'choque' }
/** purgedAt: si se vació la papelera con archivos de esta tanda (limpiezas de Espacio), cuándo. */
export interface OrganizeBatch { batchId: number; createdAt: string; files: number; extras: number; undone: boolean; purgedAt: string | null }
/** cancelled: se apretó Cancelar en el medio (lo movido queda movido y se puede deshacer; lo demás, donde estaba). */
export interface OrganizeResult {
  batchId: number | null; moved: number; extras: number; failed: { rel: string; error: string; rootId?: number }[]; cancelled?: boolean
  /** Las carpetas que quedaron vacías al mover y se sacaron: su tanda de "Carpetas vacías" (core/emptydirs.ts), o null. */
  carpetas?: number | null
  /** Al deshacer: los de `failed` que la persona movió o renombró después. Quedan donde están y no frenan lo demás. */
  tuyos?: string[]
  /** Al deshacer una limpieza de Espacio: los que no volvieron porque se borraron para siempre. No es una falla (D229). */
  borrados?: number
}

export interface DupItem { id: number; rel: string; ext: string; size: number; kbps: number | null; duration: number | null; grade: string | null; kind: string; tagged: boolean; artist: string | null; title: string | null; playlists: string[]
  /** Está en la carpeta de su disco (hay 4 temas o más de ese álbum en la carpeta): sacarlo de ahí deja el disco incompleto. */
  inAlbum?: boolean
  /** Recortes (la señal aplastada contra el techo) y volumen (LUFS) del análisis: a igual nota y formato, se queda la que satura menos. */
  clipEvents?: number | null; lufs?: number | null
  /** Tiene huecos (cuadros que no se pueden leer): pierde contra una copia limpia aunque sea de menos calidad (el autor, 24/10). */
  gaps?: boolean
  /** Para desempatar copias de la misma nota: hasta dónde llegan los agudos (Hz), el encoder ("LAME3.99r", "Lavf") y la frecuencia. */
  cutoff?: number | null; encoder?: string | null; sampleRate?: number | null
  /** Mono, casi mono o estéreo, medido en el sonido de hoy (shared/canales.ts); null: todavía no se midió, y no se dice nada. */
  canales?: ClaseCanales | null }

export interface SpaceNode { n: string; b: number; c: number; g: Record<string, number>; f: Record<string, number>; id?: number; ch?: SpaceNode[] }
export interface JunkFile { rel: string; rootId: number; size: number; kind: 'video' | 'comprimido' | 'basura' | 'imagen' | 'tapaSola' | 'lista' | 'proyecto'; why: string }
/** `emptyDirs`: las carpetas vacías, de la más adentro a la de afuera (se pueden sacar: core/emptydirs.ts). */
export interface JunkReport { files: JunkFile[]; emptyDirs: { rootId: number; rel: string }[]; byKind: Record<string, { count: number; bytes: number }> }
/** `wavAiff.inRekordbox`: cuántos de esos están en Rekordbox (pasar a FLAC les cambia la extensión: lo avisa Espacio). */
export interface SavingsReport { wavAiff: { count: number; bytes: number; saving: number; inRekordbox: number }; /** `seguros`: de esos, los que se sabe que vienen de un comprimido; `saving` es solo de ellos (los demás son una sospecha). */ fakeLossless: { count: number; bytes: number; seguros: number; saving: number; /** temas sin escuchar: el número es «por ahora» */ porEscuchar: number } }
/** Lo que ocupan las copias de más (core/repetidos-cuenta.ts): la misma cuenta que el Inicio. `aDecidir`: grupos que esperan a la persona, sin sumar. */
export interface AhorroRepetidos { copias: number; bytes: number; aDecidir: number }
export interface ShrinkResult { converted: number; savedBytes: number; failed: { rel: string; error: string }[] }

/**
 * Respaldo liviano por paso (core/ops/backup.ts): antes de cambiar lo de adentro de un archivo de tu Música, PAILA guarda solo
 * lo que cambia (los metadatos de antes, con la huella del archivo entero). La vista previa: cuántos archivos, cuánto va a
 * ocupar (estimado, `bytes`), dónde va (la carpeta de respaldos de cada disco); `problem` si no se puede (falta lugar o el
 * disco) y `warning` si ocuparía más del 10 % del lugar libre (se puede seguir igual).
 */
export interface BackupPlan { files: number; bytes: number; dirs: string[]; problem: string | null; warning: string | null }
/**
 * Un respaldo hecho. `ref` = la tanda (del Historial) a la que pertenece; `complete` false = se cortó en el medio (sirve para
 * los temas que llegaron a cambiar); `light` false = copias completas de los archivos (como los hacía la 0.5.3); `trashDir` =
 * dónde quedó en la papelera de PAILA si la persona lo "borró" (se recupera de ahí hasta vaciarla).
 */
export interface BackupInfo { id: number; op: string; ref: number | null; rootId: number | null; dir: string; files: number; bytes: number; createdAt: string; complete: boolean; exists: boolean; light: boolean; trashDir: string | null }
