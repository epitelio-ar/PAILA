// Tipos de los tags: Cambios pendientes, acciones masivas, el asistente "Arreglar nombres y tags" y MusicBrainz.
import type { TidyProfile, TidyRule } from '../tidy-profiles'
import type { ReciboAplicar } from '../aplicar-cuenta'

export type EditableField = 'title' | 'artist' | 'albumArtist' | 'album' | 'track' | 'year' | 'genre'
/**
 * Algo para aplicar (la lista única de arriba, core/aplicar.ts). 'papelera' y 'mover' son propuestas (core/propuestas.ts), con `id`
 * negativo; 'limpieza' (lo que no es música, de Espacio) y 'comprimido' (un ZIP/RAR ya abierto) son rutas que no son temas
 * (core/propuestas-rutas.ts): `fileId` 0 y su carpeta de música en `rootId`. Los demás campos, cambios de Cambios pendientes (core/changes.ts).
 */
export interface PendingChange {
  id: number; fileId: number; rel: string; field: EditableField | 'filename' | 'extension' | 'cover' | 'replaygain' | 'folderCover' | 'comment' | 'serato' | 'trim' | 'bpm' | 'key' | 'papelera' | 'mover' | 'reemplazo' | 'limpieza' | 'comprimido'; before: string | null; after: string | null
  /**
   * Lo armó PAILA sola al entrar a Ordenar (repetidos comprobados, nombres por tus reglas, cada tema a su carpeta, lo de internet):
   * nadie lo eligió. La barra de arriba no lo cuenta en «Para aplicar»: dice «Ordenar propone…» y lleva a revisarlo ahí.
   */
  sola?: boolean
  /** Lo que no es un tema ('limpieza', 'comprimido'): en qué carpeta de música está. */
  rootId?: number
  /** Por qué falló la última vez que se aplicó: se muestra aparte, con "Sacarlos", y "Aplicar" ya no lo incluye (core/changes.ts). */
  error?: string
  /** Por qué se propone, en palabras, cuando hace falta decirlo al lado del antes y el después (core/changes-nota.ts). */
  nota?: string
  /** La explicación de la nota (el ⓘ), si la lleva: la del año original (D137). */
  notaTip?: string
  /** Un resto de Organizar que no es seguro basura (un video, un PDF, una lista): se ve, pero Aplicar no lo incluye hasta que lo tildes. */
  sinTildar?: boolean
  /** Va a la papelera sin dejar otra copia igual en tu música («Borrar las dos», o la que queda es otra versión o no hay huella para
   * comparar): con «Borrar definitivo» no vuelve más (E154). */
  sinOtraCopia?: boolean
  /** La huella de lo que dice el renglón (core/lista-vista.ts): la pantalla la devuelve con el número al aplicar o descartar. */
  huella?: string
  /** De lo que va a la papelera: cuánto ocupa (lo que se libera si se borra para siempre). */
  bytes?: number
}
/**
 * Un renglón de la lista tal como lo mostró la pantalla: su número y su huella (qué tema, qué dato, qué valor). Es lo que se manda a
 * aplicar o a descartar: si al llegar la lista ya dice otra cosa en ese número, ese renglón se saltea y se avisa (core/lista-vista.ts).
 * `fileId`, `rel` y `field` son solo para decir cuál era.
 */
export interface Visto { id: number; huella: string; fileId: number; rel: string; field?: string }
export interface ApplyResult {
  batchId: number | null; applied: number; failed: { fileId: number; rel: string; error: string; tuyo?: boolean }[]
  /** Con «Borrar definitivo»: lo que iba a la papelera se borró para siempre (archivos y bytes). */
  borrado?: { deleted: number; bytes: number }
  /** Con «Borrar definitivo» y el Aplicar cancelado: NO se borró nada. Cuántas cosas (temas, archivos que no son música, comprimidos)
   * llegaron a la papelera y siguen ahí (core/aplicar-borrar.ts). */
  sinBorrar?: number
  /** Cuántos renglones se saltearon porque la lista cambió desde que la pantalla la mostró (van también en `failed`, con el motivo). */
  cambiaron?: number
  /** Cómo terminó cada renglón que se mandó a aplicar (`failed` va por tema, no por renglón): ver `CuentaDeAplicar`. */
  cuenta?: CuentaDeAplicar
  /** El comprobante: lo mismo, por tipo y con el motivo de cada uno que no se hizo (core/aplicar-recibo.ts). */
  recibo?: ReciboAplicar
  /** Los cambios que dejaron de hacer falta en el medio (las marcas de Serato que un recorte dejó sin valor): no se escribieron. */
  sobraron?: number[]
  /** Lo que no es música y quedó en las carpetas viejas al mover: lo del sistema se sumó tildado a lo que vas a aplicar (V55). */
  /** `sinTildar`: los que quedaron en la lista sin tildar (no es seguro que sean basura). */
  restos?: { archivos: number; carpetas: number; bytes: number; sinTildar?: number }
}
/**
 * Cómo puede terminar un renglón que se mandó a aplicar. Cada renglón termina en UNO solo, con nombre (core/lista-vista.ts, `Cuenta`):
 * `aplicados`; `fallaron` (siguen en la lista con su motivo); `yaNoVan` (un mover que con los nombres de ahora ya no se mueve:
 * sale de la lista y se avisa); `cambiaron` (ya no eran lo que la pantalla mostraba: no se tocan); `destildados` (están en la lista
 * pero sin tildar: no se aplican ni pidiéndolos); `sinTocar` (se canceló antes de llegar); `conSuTema` (su tema fue a la papelera
 * en esa misma tanda); `yaEstaban` (un mover cuyo tema ya está en su lugar); `sobraron` (las marcas de Serato que un recorte del mismo
 * tema dejó sin valor: no se escriben). `sinExplicar` es la alarma: un renglón que no cayó en
 * ninguno de los otros. Tiene que dar 0 siempre (tests/barra-cuenta-caminos.test.ts).
 */
export const RESULTADOS_DE_APLICAR = ['aplicados', 'fallaron', 'yaNoVan', 'cambiaron', 'destildados', 'sinTocar', 'conSuTema', 'yaEstaban', 'sobraron', 'sinExplicar'] as const
export type ResultadoDeAplicar = (typeof RESULTADOS_DE_APLICAR)[number]
/** Cuántos renglones terminaron de cada forma; `pedidos` es la suma: lo que decía la barra («Para aplicar: N»). */
export type CuentaDeAplicar = Record<ResultadoDeAplicar, number> & { pedidos: number }
/** Opciones de Aplicar. `borrar`: lo que va a la papelera se borra para siempre enseguida (no se puede deshacer).
 * `parte`: es una sola parte de Arreglar: lo que se mueve va al lugar que le toca sin contar los nombres de las otras (core/arreglar-hoy.ts). */
export interface ApplyOptions { borrar?: boolean; parte?: boolean }
export interface JournalBatch { batchId: number; appliedAt: string; files: number; changes: number; undone: boolean }

/** Acciones de edición masiva (ver core/tagactions.ts). Todas arman cambios pendientes: no escriben nada. */
export type TagAction =
  | { type: 'replace'; field: EditableField; find: string; repl: string; regex?: boolean }
  | { type: 'case'; field: EditableField; mode: 'title' | 'lower' | 'upper' | 'sentence' }
  | { type: 'number'; pad?: boolean; start?: number }
  | { type: 'mojibake' }
  | { type: 'youtube' }
  | { type: 'filenameToTag'; pattern: string }
  | { type: 'folderToTag' }
  | { type: 'tagToFilename'; pattern: string }
  | { type: 'refresh' } // no hace nada: solo vuelve a leer lo pendiente

export interface SavedAction { name: string; action: TagAction }

export type TidyStep = 'mojibake' | 'filename' | 'junk' | 'style' | 'official' | 'folder' | 'extension' | 'filenames' | 'djtags'
/** 'bpm' y 'key' = el BPM y el tono del tag (el paso 'djtags' solo los borra: `to` vacío). */
type TidyField = EditableField | 'filename' | 'extension' | 'bpm' | 'key'
export interface TidyExample { rel: string; field: TidyField; from: string | null; to: string }
/** Algo del asistente para que la persona mire: `staged` = se propone igual (con aviso); si no, no se propone. */
export interface TidyReview { id: number; rel: string; field: TidyField; from: string | null; to: string; why: string; staged: boolean; /** 'oficial' = lo propuso internet (al aceptarlo o dejarlo, se anota en el diccionario). */ origin?: 'oficial'; /** true = un nombre de archivo que chocaría con otro: no se puede aceptar (es un duplicado). */ blocked?: boolean; /** true = sacaría lo que lo distingue de otro tema que está con él: se acepta de a uno, no en tanda. */ frena?: boolean }
export interface Completeness { total: number; artist: number; title: number; album: number; year: number; genre: number }
/** Un tema largo que parece un set: se propone para la colección "Sets y en vivo". */
export interface TidySet { id: number; rel: string; minutes: number; why: string }
/** Cuánto propone cada perfil de nombres, y ejemplos de lo que agrega sobre el anterior. */
/** `ademas`: lo que ese perfil cambiaría y el elegido no (en `ademasTemas` temas): no es "para hacer", va aparte (08/12). */
export interface TidyProfileCount { key: TidyProfile; count: number; tracks: number; extra: TidyExample[]; ademas?: number; ademasTemas?: number }
export interface TidyReport {
  /** `detail`: qué encontró el paso, en palabras (el de BPM y tono: cuántos de cada motivo). */
  steps: { key: TidyStep; label: string; count: number; tracks: number; examples: TidyExample[]; warning?: string; detail?: string }[]
  leftover: { count: number; sample: string[] }
  review: TidyReview[]
  kept: number
  sets: TidySet[]
  byRule: Partial<Record<TidyRule, { count: number; examples: TidyExample[] }>>
  before: Completeness
  after: Completeness
  total: number
  /** Las reglas con las que se calculó (las del perfil elegido, o "a medida"). */
  rules: TidyRule[]
  /** Al abrir, solo el perfil elegido (sin ejemplos): los demás llegan después con `tidyProfiles`. */
  profiles: TidyProfileCount[]
  /** Cuántos temas que cambian de nombre de archivo vinieron del rekordbox.xml (Rekordbox los pierde hasta volver a importar). */
  inRekordbox?: number
  /** Búsquedas de nombres oficiales guardadas (0 = todavía no se buscó en internet: el perfil Oficial no agrega nada). */
  searched: number
  /** Lo que una regla de estilo habría cambiado pero ya está escrito como tu archivo o carpeta: no se propone. */
  respetados?: number
}

export interface MbProposal { fileId: number; rel: string; current: { artist: string; title: string; album: string | null; year: string | null; genre: string | null; track: string | null }; mbid: string; score: number; confidence: 'alta' | 'media'; artist: string; title: string; album: string | null; year: string | null; genre: string | null; releaseId: string | null; suspicious: boolean
  /**
   * El código de grabación (ISRC) del archivo ayudó (D227): true, MusicBrainz tiene una grabación con ese código que se llama como el
   * tema; 'deezer', Deezer dio el nombre oficial; 'parecida', la del código solo se llama parecido. `grabacion`: la que se encontró,
   * para mostrarla. `soloCodigo`: ni el sonido ni el nombre la encontraron. `variasPorCodigo` (el código está en dos versiones) y
   * `dudosoPorCodigo` (otra versión, otra edición o parecida): nada va tildado.
   */
  codigo?: true | 'deezer' | 'parecida'; grabacion?: { artist: string; title: string; aclaracion?: string }; soloCodigo?: true; variasPorCodigo?: true; dudosoPorCodigo?: true
  /** El código dice una versión y el sonido (o el nombre) otra: nada va tildado y se dice cuál dijo cada uno. */
  desacuerdo?: import('../version-grabacion').Desacuerdo
  fills: { field: 'album' | 'year' | 'genre' | 'track'; value: string; /** número de pista que puede estar mal: no se tilda solo */ dudoso?: true
  /** el año en que salió el tema por primera vez */ original?: true; /** D137: el año que el tema ya tiene (MusicBrainz dice que salió antes): nunca se tilda solo */ corrige?: string }[] }
/** `conCodigo`: cuántos de los temas por completar traen código de grabación (se buscan primero por él, sin clave). `porSonido`: hay clave de AcoustID para reconocer el resto por el sonido. `deezer`: prendido. */
export interface MbStatus { candidates: number; pending: number; found: number; none: number; errors: number; conCodigo: number; porSonido: boolean; deezer: boolean }
