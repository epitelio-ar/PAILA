// Tipos de «Mejorar calidad» (por tema; hasta el 09/12, «Faltan o suenan mal») y de la Bandeja vigilada con "Reemplazar todos".
// La tabla `wanted` guarda también los temas que faltan (de una lista traída o de completar un disco): siguen en la base y en la
// exportación para NAPIA, pero la pantalla «Mejorar calidad» muestra solo lo que tenés (el autor, 09/12).
import type { InboxMatch, OtraCopia } from './quality'
import type { NotaDesde } from '../nota-mala'
import type { OtraMezcla } from '../canales'

/** pendiente → pedido (se exportó) → llegó (la Bandeja lo encontró) → reemplazado; o ignorar. */
export type WantedStatus = 'pendiente' | 'pedido' | 'llego' | 'reemplazado' | 'ignorar'
/** ¿Falta conseguirlo? Pendiente o pedido. Lo que llegó ya tiene su copia (Sonido → Llegaron): contarlo acá era contarlo dos veces (E206). */
export const siguePorMejorar = (s: WantedStatus): boolean => s === 'pendiente' || s === 'pedido'
/**
 * Por qué conviene conseguirlo. `falta`: un tema que no tenés (por ejemplo, un archivo con su título suena como otro);
 * `falta_disco`: un tema que le falta a un disco tuyo (Discos completos). `puede_mp3`: un sin pérdida que se corta en seco donde
 * corta un MP3 de ~256 (B, pero puede venir de uno): buscar el original.
 */
export type WantedReason = 'nota' | 'lossless_falso' | 'inflado' | 'rekordbox' | 'falta' | 'falta_disco' | 'puede_mp3'

/** Las casillas de qué entra en la lista. */
export interface WantedCriteria {
  /**
   * Desde qué nota entra por mala nota (@paila/shared/nota-mala): sin decir, la de fábrica (D); null, ninguna por nota. En la app
   * la pone ipc/inbox.ts con el ajuste guardado (core/nota-desde.ts): el mismo para el Inicio, el estado, Sonido y la exportación.
   */
  desde?: NotaDesde | null
  /** Lossless falsos (un MP3 disfrazado de FLAC/WAV) e inflados (un MP3 de 128 re-codificado a 320). */
  fakes: boolean
  /** Formatos que Rekordbox no lee (WMA, OGG, Opus…). */
  rekordbox: boolean
  /** Sin pérdida que pueden venir de un MP3 (se cortan en seco en ~19,5 kHz): buscar el original. Sin la casilla, no entran. */
  mp3like?: boolean
}

export interface WantedItem {
  /** Clave para cambiar el estado: `f<id del tema>` o `w<id de la fila>` (los temas que faltan). */
  key: string
  fileId: number | null
  rel: string | null
  /** Para los que faltan: el archivo de tu biblioteca que tiene ese título pero suena como otro tema. */
  refRel: string | null
  artist: string
  title: string
  album: string | null
  duration: number | null
  ext: string | null
  grade: string | null
  /** La calidad real de tu copia en kbps (1411 = CD), si ya se analizó. */
  effKbps: number | null
  /** Del análisis de tu copia: sus marcas ("gaps,low_bitrate"), cuántos tramos satura y su volumen (los usa NAPIA al reemplazarla). */
  flags?: string | null
  clipEvents?: number | null
  lufs?: number | null
  /** Sus canales y cuánto se parecen, medidos: NAPIA no la cambia por otra mezcla. */
  channels?: number | null
  corr?: number | null
  /** Lo que es hoy, en castellano ("MP3 128 kbps · nota D"). */
  quality: string
  /** Lo que conviene conseguir ("FLAC (calidad CD) o MP3 320 kbps"). */
  want: string
  reasons: WantedReason[]
  status: WantedStatus
  note: string
  arrivedPath: string | null
  /** Los pedidos de los que viene (listas traídas de otro lado: «80s Mood»). */
  requests: string[]
  /** No se le manda a NAPIA porque así no se puede buscar (core/no-se-manda.ts). Lo pone la app en lo que sigue por mejorar. */
  noSeManda?: boolean
  /** De una lista traída: dijiste "No es" a la copia que se parecía (otra versión). NAPIA lo baja aunque se parezca a lo que tenés. */
  otraVersion?: boolean
}

export interface WantedExport { text: string; count: number; marked: number; /** los que no se mandaron solos (core/no-se-manda.ts) */ afuera?: number }
/**
 * txt y csv: para vos (una planilla); sockseek-txt y sockseek-csv: para sockseek (el que baja de Soulseek); napia-csv: el de
 * sockseek con la nota de tu copia, para que NAPIA se quede solo con una claramente mejor ("Bajar con NAPIA").
 */
/** Qué parte de la lista: todo, mejorar la calidad de lo que ya tenés (`fileId`), o lo que no tenés (faltan, discos, listas traídas). */
export type WantedQue = 'todo' | 'calidad' | 'faltan'
export type WantedFormat = 'txt' | 'csv' | 'sockseek-txt' | 'sockseek-csv' | 'napia-csv'

/** Cómo se emparejó: `mismo` (huella: el mismo audio), `version` y `dudoso` (huella, no se reemplazan solos), `probable` (tags o nombre + duración). */
export type InboxMatchKind = 'mismo' | 'version' | 'dudoso' | 'probable'
/** reemplazar: el mismo audio y mejor de verdad · mirar: a mano · no-sirve: el mismo audio pero no es mejor · falta: un tema que no tenías. */
export type InboxDecision = 'reemplazar' | 'mirar' | 'no-sirve' | 'falta' | 'sin-pareja' | 'error'

export interface InboxCheck {
  ok: boolean
  newGrade: string
  newLabel: string
  oldGrade: string | null
  /** Por qué no sirve (vacío si sirve), en el idioma de la pantalla. */
  problems: string[]
  /** Lo mismo en castellano: es lo que se anota en `no-sirvió/motivos.txt`, que no cambia de idioma. */
  problemsEs?: string[]
  /** El único problema es que el tema de tu biblioteca todavía no se analizó (no se decide: se mira a mano). */
  notAnalyzed?: boolean
  /** Pasa, pero con aviso (otro master, o el mismo audio con unos segundos de diferencia). Con aviso no se reemplaza solo. */
  warnings: string[]
  /** De qué es cada aviso, en el mismo orden (para la etiqueta de la pantalla). Sin el dato (revisado antes del 14/12): otro master. */
  warningKinds?: InboxAviso[]
  /** Es otra mezcla que la tuya (una mono y la otra estéreo…): no se propone, se mira. null: nada lo dice; sin el dato: se revisó antes de mirarlo. */
  mezcla?: OtraMezcla | null
}

/** De qué es un aviso de la Bandeja: otro master (cambia el volumen) o la duración (el mismo audio, unos segundos más o menos). */
export type InboxAviso = 'master' | 'duracion'

export interface InboxResult {
  path: string; name: string; ext: string; size: number; kbps: number | null; duration: number | null; codec: string | null
  artist: string | null; title: string | null
  /** `artist`, `title` y `otroNombre` no se guardan, y la nota y el formato son los de hoy: se miran al mostrarlo (core/inbox-otro-nombre.ts). `otroNombre`: se parece un poco, pero se llama de otra manera. */
  match: (InboxMatch & { kind: InboxMatchKind; wantedId: number | null; sharedSeconds: number | null; artist?: string | null; title?: string | null; otroNombre?: boolean }) | null
  missing: { wantedId: number; artist: string; title: string; refRel: string | null } | null
  /** No se parecía a nada (o te faltaba) cuando se revisó, pero hoy tenés un tema con el mismo artista y título (no se guarda). No cambia la decisión: no viene tildado. */
  yaTenes?: Omit<TuyoAlLado, 'igual'>
  check: InboxCheck | null
  decision: InboxDecision
  /** Una línea que explica la decisión (en el idioma de la pantalla cuando se revisó). */
  why: string
  checkedAt: string
  /** Tamaño y fecha del tema de la biblioteca cuando se revisó: si cambió (se reemplazó a mano, se retagueó), se revisa de nuevo. */
  libStamp: string | null
  /** Lo que midió el análisis del archivo nuevo: para elegir entre dos que llegaron para el mismo tema, como en Duplicados. */
  sound?: { clipEvents: number | null; lufs: number | null; cutoff: number | null; encoder: string | null; sampleRate: number | null; gaps: boolean }
  /**
   * El motivo en castellano y en inglés (usabilidad, 2.ª tanda, P3): si se cambia el idioma, la Bandeja muestra el de hoy sin
   * volver a revisar el archivo. Lo guardado antes no lo tiene: queda en el idioma de cuando se revisó.
   */
  idiomas?: Record<'es' | 'en', InboxMotivo>
  /** No se pudo leer a tiempo (el archivo o el disco dejó de responder): vale un rato y después se vuelve a revisar solo. */
  aDestiempo?: boolean
  /** Parece una copia exacta de un tema tuyo y no se pudo comprobar en el disco que sea otro archivo (core/mismo-archivo.ts): se muestra para mirar y no se toca. */
  copiaExacta?: boolean
  /** Tus otras copias que también suenan igual que este archivo, y la calidad de este, para compararlas cada vez que se muestra. */
  iguales?: number[]
  nueva?: { grade: string | null; effKbps: number | null; flags: string[] }
  /** Mejora la copia emparejada, pero ya tenés esta otra, igual o mejor que lo que llegó. No se guarda: se mira al mostrarlo. */
  otra?: OtraCopia | null
}
/** Lo que se lee de un archivo de la Bandeja, en un idioma. */
export interface InboxMotivo { why: string; problems: string[]; warnings: string[] }

export interface InboxWatchState {
  folder: string | null
  watching: boolean
  /** Archivos esperando turno (incluye los que todavía se están bajando). */
  queue: number
  current: string | null
  lastFullScan: string | null
  auto: boolean
  error: string | null
  /** Lo de `error` es un ZIP que PAILA ya no prueba cada rato: se ofrece probar de nuevo. */
  dejado?: boolean
  /** Sube cada vez que se termina de revisar un archivo (la pantalla recarga la lista). */
  processed: number
  /** Cuántas veces salió algo de la Bandeja (se pasó, se reemplazó, se apartó) desde que abrió PAILA: hay que volver a contar. */
  salidas?: number
  /** Cuántos reemplazó solo el modo automático desde que se abrió PAILA. */
  autoHechos: number
  /** Los archivos que todavía no se revisaron (ruta entera; hasta 300): la Bandeja los muestra aparte mientras compara. */
  porRevisar?: string[]
}

export interface InboxPlanItem { path: string; name: string; fileId: number; rel: string; newRel: string; oldGrade: string | null; newGrade: string; inRekordbox: boolean; warnings: string[] }
/** La simulación de "Reemplazar todos": qué se reemplaza y qué va a `no-sirvió/` (nada se hace hasta confirmar). `reject.fileId`: la tuya, por la que se aparta (sin eso, se aparta por lo que es). */
export interface InboxPlan { replace: InboxPlanItem[]; reject: { path: string; name: string; reason: string; fileId?: number }[]; rekordbox: number }
export interface InboxApplyResult { replaced: number; rejected: number; failed: { name: string; error: string }[] }
/**
 * La vista previa de "Pasar a tu Música" (core/inboxadd.ts): los temas de la Bandeja que no tenías y adónde irían
 * (`rel`, dentro de la carpeta de música `root`). Nada se toca hasta confirmar.
 */
/** Un tema tuyo que se nombra al lado de uno que llegó. `igual`: tiene el mismo artista y título. `dura`: además dura otra cosa (es otra versión): cuánto dura el tuyo. */
export interface TuyoAlLado { fileId: number; rel: string; title: string; igual: boolean; dura?: number }
export interface InboxAddPlan {
  root: string | null
  folder: string | null
  /** `disco`: la carpeta de Recibidos del disco con el que llegó (null = va suelto). Lo que no es nuevo vino con su disco o se eligió a mano. */
  items: { path: string; name: string; rel: string; decision: InboxDecision; artist: string | null; title: string | null; why: string; disco: string | null; /** shared/llegadas.ts, `tuyoAlLado` */ tuyo?: TuyoAlLado | null }[]
}
export interface InboxAddResult { added: number; failed: { name: string; error: string }[]; batch: number; folder: string }
