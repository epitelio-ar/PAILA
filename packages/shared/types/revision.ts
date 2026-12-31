// La revisión única, "Ordenar" (MASTERPLAN-5, 2.2 y etapa 3): todo lo que PAILA propone para la colección, en grupos, con lo
// dudoso aparte ("Para decidir vos") y un solo Aplicar. La arma y la lee core/revision.ts; la muestra la pantalla Ordenar.
import type { ClaseCanales } from '../canales'
import type { ListaDeMusica } from '../listas-rotas'
import type { DiscoEnEspera, OrganizeOptions } from './cleanup'

/** rep = repetidos a la papelera · nom = nombres y datos · net = de internet · tap = tapas · mov = a su carpeta. */
export type GrupoRevision = 'rep' | 'nom' | 'net' | 'tap' | 'mov'
export const GRUPOS_REVISION: readonly GrupoRevision[] = ['rep', 'nom', 'net', 'tap', 'mov']

/** Las tapas y los datos que arregla Ordenar. Lo demás de la lista única (volumen, recortes, BPM, copias mejores…) no es de Ordenar. */
export const TAPAS_ORDENAR: ReadonlySet<string> = new Set(['cover', 'folderCover'])
export const NOMBRES_ORDENAR: ReadonlySet<string> = new Set(['artist', 'title', 'album', 'albumArtist', 'year', 'genre', 'track', 'filename', 'extension', 'comment'])
/** ¿Ese dato es de los que arregla Ordenar? Su pantalla los muestra siempre, los haya armado PAILA o los hayas elegido vos en otra. */
export const esDeOrdenar = (campo: string) => campo === 'papelera' || campo === 'mover' || TAPAS_ORDENAR.has(campo) || NOMBRES_ORDENAR.has(campo)
/**
 * ¿Este renglón de la lista única lo muestra y lo aplica la pantalla de Ordenar? Lo que es suyo por el dato y, sea el dato que
 * sea, todo lo que PAILA armó sola (`sola`: nadie lo eligió). Lo demás lo lleva la barra de arriba. La misma cuenta para la
 * pantalla (core/revision.ts) y para la barra (aplicarOpciones.ts): así cada renglón está en un solo lado y se ve antes de aplicarse.
 * Antes se miraba solo el dato, y el BPM que Ordenar proponía borrar no estaba en su pantalla y la barra lo aplicaba (E206, 24/12).
 */
export const vaEnOrdenar = (p: { field: string; sola?: boolean }) => esDeOrdenar(p.field) || !!p.sola

/** Un cambio de la lista. `on` = tildado (va en Aplicar); destildado sigue a la vista. */
export interface FilaRevision {
  clave: string; fileId: number; rel: string
  /** Su número en la lista única de Aplicar (core/aplicar.ts): negativo si va a la papelera o se mueve. */
  id: number
  /** Qué cambia: el campo de tags ('artist', 'title', 'cover'…), 'papelera' o 'mover'. */
  campo: string
  antes: string | null; despues: string | null
  /** Solo en la papelera: la copia que queda (su ruta va en `antes`); Arreglar muestra su tapa en «Quedan así». */
  quedaId?: number
  on: boolean
  /** Lo elegiste vos en otra pantalla (no lo armó Ordenar sola): es lo que la barra de arriba cuenta en «Para aplicar». */
  aMano?: boolean
  /** Por qué no se pudo aplicar la última vez (no entra en Aplicar hasta que se resuelva). */
  error?: string
  /** Por qué se propone, en palabras, si lo dice (core/changes-nota.ts). */
  nota?: string
  /** La explicación de la nota (el ⓘ), si la lleva. */
  notaTip?: string
  /** Va a la papelera sin otra copia igual en tu música (core/aplicar.ts lo marca igual en la barra de arriba, E154). */
  sinOtraCopia?: boolean
  /** La huella del renglón en la lista única (core/lista-vista.ts): va con el número al aplicar. */
  huella?: string
  /**
   * Un nombre de internet que hay que mirar de a uno (core/mirar-de-a-uno.ts): cambia letras, no solo acentos, mayúsculas o signos
   * ('letras': «Magalenha» → «Magdelenha»), o saca un artista ('artista': «T78, Dino Maggiorana» → «Dino Maggiorana»). Ningún
   * botón que tilda varios de una lo incluye.
   */
  mirar?: 'letras' | 'artista'
  /** Es la copia que queda, y esto lo toma de la que va a la papelera: un dato que le falta o su lugar en el disco (core/heredar.ts). Va con «Temas repetidos». */
  hereda?: true
}

/** `canales`: mono, casi mono o estéreo, como se midió (null: no se sabe). */
export interface ItemPar { id: number; rel: string; kbps: number | null; duration: number | null; grade: string | null; canales?: ClaseCanales | null }
/** Lo dudoso, con su pregunta: dos temas que se parecen solo por el nombre, dos que irían al mismo lugar, uno sin artista. */
export type CartaRevision =
  | { tipo: 'par'; clave: string; items: ItemPar[]; keep: number | null; porQue: string }
  | { tipo: 'choque'; clave: string; fileId: number; rel: string; conId: number | null; con: string; destino: string }
  | { tipo: 'quien'; clave: string; fileId: number; rel: string; sugerido: { artista: string; titulo: string } | null }

/**
 * La respuesta a una carta. par: 'mejor' (se queda el mejor), 'distintos' (no son repetidos) o { quedaId }. choque: 'version' (los
 * dos, con "(2)"), 'dejar' (este no se mueve) o { quedaId } (el otro a la papelera). quien: { artista, titulo } o 'dejar'.
 */
export type EleccionRevision = 'mejor' | 'distintos' | 'version' | 'dejar' | { quedaId: number } | { artista: string; titulo: string }

/** Cómo quiere las carpetas: con una regla, sin tocarlas, o todavía no se preguntó. */
export type ModoCarpetas = 'regla' | 'no-tocar' | null

export interface RevisionOrdenar {
  grupos: Record<GrupoRevision, FilaRevision[]>
  decidir: CartaRevision[]
  /** Cuántas hay de cada una (en `decidir` van las primeras). */
  decidirN?: Record<CartaRevision['tipo'], number>
  carpetas: ModoCarpetas
  /** La regla elegida; antes de contestar, la forma que ya tiene la música (si se ve una clara) o la de fábrica. */
  regla: OrganizeOptions
  /** Antes de contestar: la forma que ya tienen tus carpetas (core/forma-actual.ts), para proponerla como elegida. */
  formaHoy: OrganizeOptions | null
  /** Lo tildado, listo para Aplicar. */
  listos: number
  /** Temas de Rekordbox que se mueven (para avisar en "A su carpeta"). */
  enRekordbox: number
  /** Internet, una sola vez: qué contestó (null = todavía no se le preguntó) y si está buscando ahora. */
  internet: { elegido: 'si' | 'no' | null; buscando: boolean }
  /** Los discos que no se mudan enteros porque a algún tema suyo le falta una respuesta, y cuántos temas esperan por eso (core/organizer-espera.ts). Sin ninguno, no está. */
  esperan?: { temas: number; discos: DiscoEnEspera[] }
  /** Las que quedan y no heredan nada porque las que se van son de discos distintos (core/heredar.ts). Sin ninguna, no está. */
  noHeredan?: { fileId: number; rel: string; discos: string[] }[]
  /** Temas que llegaron desde la última vez que ordenaste (core/ordenar-nuevos.ts). */
  nuevos?: number
}

/** Adónde iría hoy un tema que se mueve, con los tags que ya tiene escritos, y la huella de ese renglón (core/arreglar-hoy.ts). */
export interface LugarDeHoy { fileId: number; despues: string; huella: string }
/** Lo que lee Arreglar (y el renglón del Inicio): la revisión, los lugares de hoy, cuántos temas hay en «Recibidos» y cuáles de los que se mueven están en Rekordbox.
 * `esperanRepetidos`: los discos que esperan solo que se apliquen los repetidos ya elegidos (sus temas ya cuentan entre los que esperan). Aparte de
 * `revision.esperan`, que es de «Arreglar todo junto»: ahí se hacen las dos cosas y no esperan. */
export interface LecturaArreglar { revision: RevisionOrdenar; hoy: LugarDeHoy[]; enRecibidos: number; enRekordbox: number[]; esperanRepetidos?: DiscoEnEspera[] }

/** Un disco que Ordenar va a juntar en su carpeta y, según su lista oficial (MusicBrainz, Deezer), le faltan temas (V64). */
export interface DiscoIncompleto { key: string; artista: string; disco: string; tenes: number; total: number; faltan: string[]; dir: string }
/** La línea de Ordenar sobre los discos incompletos (core/ordenar-discos.ts): se ofrece, no se pide nada. */
export interface DiscosAlOrdenar {
  incompletos: DiscoIncompleto[]
  /** Los que no entran en la lista (se ven en Discos completos o al anotar todos). */
  masIncompletos: number
  /** Cuántos temas faltan entre todos los incompletos. */
  faltanTotal: number
  /** Discos que se juntan y todavía no se buscó su lista de temas. */
  sinBuscar: number
}

export interface OrdenarApi {
  /** La revisión como está (sin buscar nada). */
  revision(): Promise<RevisionOrdenar>
  /** PAILA vuelve a armar lo que puede proponer sola (repetidos seguros, nombres, carpetas) y la devuelve. */
  armarRevision(): Promise<RevisionOrdenar>
  /** Lo de Arreglar (shared/arreglar-partes.ts lo reparte). `armar`: que PAILA vuelva a armar antes la revisión, sin salir a internet. */
  arreglar(armar: boolean): Promise<LecturaArreglar>
  /**
   * Las listas .m3u y .m3u8 de tu música y qué temas nombran (core/listas-rotas.ts). Se pide al abrir y después de aplicar, no con cada tilde:
   * cuáles se rompen lo cuenta la pantalla con `listasQueSeRompen(listas, filas)` de shared/listas-rotas.ts.
   */
  listasDeMusica(): Promise<ListaDeMusica[]>
  /** Tildar o destildar cambios (las carpetas se recalculan solas). */
  tildarRevision(claves: string[], on: boolean): Promise<RevisionOrdenar>
  decidirRevision(clave: string, eleccion: EleccionRevision): Promise<RevisionOrdenar>
  /** Varias respuestas de una ("Quedarme con el mejor en los 25"): las carpetas se recalculan una sola vez. */
  decidirVarias(lista: [string, EleccionRevision][]): Promise<RevisionOrdenar>
  /** La regla de carpetas elegida, o null = "No tocar mis carpetas". */
  carpetasRevision(o: OrganizeOptions | null): Promise<RevisionOrdenar>
  /** Los temas que se moverían con esa forma y sirven de ejemplo (sin choques ni repetidos sin decidir). */
  ejemplosCarpetas(o: OrganizeOptions): Promise<{ fileId: number; from: string; to: string }[]>
  /** La respuesta a "¿Busco en internet lo que falta?" (se pregunta una vez). Con el sí, arranca a buscar. */
  internetRevision(si: boolean): Promise<RevisionOrdenar>
  /** Los discos que Ordenar va a juntar y les faltan temas (con lo guardado, sin internet). */
  discosAlOrdenar(): Promise<DiscosAlOrdenar>
  /** Busca la lista de temas de los discos que se juntan y no se buscaron (la tarea 'albums', solo esos). */
  buscarDiscosAlOrdenar(): Promise<unknown>
  /** Anota para conseguir lo que les falta (esos discos, o todos). Devuelve cuántos temas sumó. */
  anotarDiscosAlOrdenar(keys?: string[]): Promise<number>
  /** «No me interesa»: ese disco no se ofrece más (es «No revisar este disco» de Discos completos). */
  noCompletarDisco(key: string): Promise<void>
  /** Avisa cuando la lista cambió sola (internet sumó algo). Devuelve cómo dejar de escuchar. */
  onRevisionLista(cb: () => void): () => void
}
