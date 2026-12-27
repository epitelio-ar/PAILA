// Tipos de lo que PAILA hizo y está haciendo: Historial, recuperación tras un corte y procesos en segundo plano.
import type { AvanceAplicar } from '../aplicar-cuenta'

/**
 * Recuperación tras un corte (core/recovery.ts): lo que PAILA encontró a medias al abrir y qué hizo con cada cosa.
 * completado = ya se había hecho, se terminó de anotar; no-hecho = no se llegó a tocar; vuelto-atras = quedó a medias y
 * volvió a como estaba; revisar = no se pudo resolver solo; pendiente = está en un disco que no está conectado;
 * sin-terminar = el disco está, pero terminarlo falló (el motivo va en `message`): PAILA vuelve a probar sola;
 * dejado = lo mismo, pero ya probó muchas veces y no prueba cada rato: espera a que se vaya lo que lo frena o a que la persona lo pida (`recoveryRetry`).
 */
export interface RecoveryItem { id: number; op: string; result: 'completado' | 'no-hecho' | 'vuelto-atras' | 'revisar' | 'pendiente' | 'sin-terminar' | 'dejado'; message: string; startedAt: string }
/** `pending`: lo que todavía no está resuelto (pendiente, sin-terminar o dejado). */
export interface RecoveryReport { items: RecoveryItem[]; pending: number }

/**
 * Historial único (core/history.ts): todo lo que PAILA hizo sobre archivos, del más nuevo al más viejo, con deshacer por tanda.
 * 'organizar' = Organizar carpetas; 'limpieza' = archivos que no son música mandados a la papelera desde Espacio;
 * 'conversion' = WAV/AIFF → FLAC (Espacio) o WMA/OGG/Opus → MP3/FLAC (Rekordbox), agrupadas por corrida; 'recorte' = silencios
 * recortados (core/trim.ts, con el Reemplazo: el original en la papelera);
 * 'playlist' = Mejorar playlist (no toca archivos, cambia qué versión está en la lista); 'pedido' = una lista traída de
 * otro lado (core/requests.ts: crea una playlist y suma lo que falta a la lista «Faltan o suenan mal»; tampoco toca archivos);
 * 'listas' = playlists fusionadas o limpiadas (core/playlistops.ts; deshacer las devuelve como estaban).
 * 'bandeja' = temas de la Bandeja que no tenías, pasados a tu Música (core/inboxadd.ts; deshacer los devuelve a la Bandeja).
 */
/** vaciado: una vez que se vació la papelera (no se deshace). copia: lo copiado afuera de tu Música (pendrive, celular, otros programas; core/history-copies.ts): no se deshace, tu Música no se tocó. */
/** aplicar: todo lo que se aplicó junto con un solo Aplicar (MASTERPLAN-5, 3.3: papelera → tags → mover → tapas), que se deshace de una. */
export type HistoryKind = 'aplicar' | 'tags' | 'papelera' | 'organizar' | 'limpieza' | 'reemplazo' | 'conversion' | 'recorte' | 'playlist' | 'pedido' | 'traidas' | 'bandeja' | 'listas' | 'vaciado' | 'comprimido' | 'comprimido-papelera' | 'copia' | 'separar' | 'carpetas' | 'juntadas'
export interface HistoryEntry {
  kind: HistoryKind
  /** Número de tanda (en conversiones, el del primer reemplazo de la corrida). Con `kind` identifica la entrada. */
  id: number
  at: string
  /** Cuántos temas o archivos tocó. */
  files: number
  /** Qué se hizo, en castellano ("Se cambió el género de 12 temas"). */
  summary: string
  /** Ya se deshizo entera. */
  undone: boolean
  canUndo: boolean
  /** Por qué no se puede deshacer (null si se puede). */
  whyNot: string | null
  /** Aviso para tener en cuenta antes de deshacer (una parte ya se deshizo, algunos temas se movieron después…). */
  note: string | null
  /**
   * Dónde quedó el respaldo de los archivos de esta tanda (core/ops/backup.ts), si se hizo uno (antes de aplicar o de deshacer).
   * `light` false = copias completas (como las hacía la 0.5.3). `id`: para borrarlo desde el Historial ("Todo bien").
   */
  backups?: { id: number; dir: string; files: number; bytes: number; op: string; exists: boolean; light: boolean }[]
  /** Cuántos cambios de esta tanda siguen hechos y cuántos se deshicieron (se puede deshacer por partes: ./deshacer.ts). Solo en lo que toca archivos. */
  cuenta?: { hechos: number; deshechos: number }
  /** En un Aplicar: sus partes, en el orden en que se aplicaron (cada una es una tanda de su registro). */
  partes?: HistoryRef[]
  /**
   * Lo que vino después y la toca (los mismos temas, el mismo lugar o una carpeta que creó): deshacer esta deshace antes esas, de la
   * más nueva a la más vieja, de una (MASTERPLAN-5, 3.4). Vacío o ausente: se deshace sola.
   */
  cadena?: (HistoryRef & { summary: string; at: string; files: number })[]
  /**
   * Cuántos archivos que esta tanda mandó a la papelera (o reemplazó) se borraron para siempre después, con «Borrar definitivo» o al
   * vaciar la papelera: esos no vuelven al deshacer. No frena nada ni cuenta como falla: se deshace lo demás y se dice (D229).
   */
  borrados?: number
  /**
   * Acá no queda nada por deshacer y nunca se deshizo nada: todo lo que faltaba se borró para siempre, o es de una carpeta que sacaste
   * de PAILA (eso queda como está). No se puede deshacer (no hay qué traer; `whyNot` lo dice) y no frena a nadie: ni a su Aplicar, ni
   * a una cadena, ni a «Volver a como estaba».
   */
  agotada?: boolean
}
export interface HistoryRef { kind: HistoryKind; id: number }
/**
 * "Volver a como estaba": un punto por cada Aplicar. Deshace ese Aplicar y todo lo que tocó archivos después, de lo más nuevo a lo más
 * viejo (`entradas`, en ese orden). Las playlists y las listas traídas no se tocan.
 */
export interface HistoryPunto {
  tanda: number; at: string; summary: string
  entradas: (HistoryRef & { summary: string; at: string; files: number })[]
  canUndo: boolean; whyNot: string | null
  /** Cuántos archivos no vuelven al volver a este punto: se borraron para siempre (D229). Se avisa antes; no frena. */
  borrados?: number
}
/** `fileId`: el tema, si sigue en tu Música (el nombre abre su ficha). `clave`: para deshacer solo ese renglón (./deshacer.ts). */
export interface HistoryDetailRow { name: string; folder: string; what: string; before: string | null; after: string | null; undone: boolean; fileId?: number; clave?: string }
export interface HistoryDetail { rows: HistoryDetailRow[]; total: number }
export interface HistoryUndoResult {
  /** `tuyo`: no se deshizo porque la persona lo cambió después; queda como lo dejó, y no frena lo demás. */
  done: number; failed: { rel: string; error: string; tuyo?: boolean }[]
  /** Si entre lo deshecho hay un Aplicar: cuántos cambios se deshicieron, en lo mismo que cuenta su botón «Deshacer los N» (core/history-cuenta.ts). */
  cambios?: number
  /** Lo mismo, haya o no un Aplicar, cuando se deshace con su cadena: para sumar las elegidas en el Historial. Los temas (`done`) se repiten de una tanda a otra; los cambios, no. 0 en lo que no toca archivos. */
  renglones?: number
  /** Archivos de lo deshecho que no volvieron porque se borraron para siempre (D229): no es una falla, se dice aparte. */
  borrados?: number
  /** Tapas de carpeta (cover.jpg) que no volvieron: el tema desde el que se pusieron se borró para siempre y su carpeta ya no está. Tampoco es una falla. */
  tapasSinCarpeta?: number
  /** Deshacer en cadena o volver a un punto: cuántas tandas se deshicieron, y las carpetas vacías que había creado PAILA y se sacaron. */
  tandas?: number; carpetas?: number
}

/**
 * Una fuente de un proceso que trabaja con varias a la vez, cada una a su ritmo (los servicios de internet de "Buscar nombres
 * oficiales" y de "Buscar géneros"). El panel muestra una por renglón, con su avance y su tiempo: sumadas en un solo número,
 * el ritmo se desplomaba cuando terminaban las rápidas y parecía que algo se había roto (el autor, 11/12).
 */
export interface JobFuente {
  /** Cómo se ve: "MusicBrainz". */
  nombre: string
  done: number; total: number
  /** Por qué va a ese ritmo, si es una regla del servicio que conviene explicar (se ve en su ⓘ). */
  regla?: string
  /** Su ritmo en una frase corta, si es una regla del servicio («Discogs deja 60 por minuto»): se dice cuando el tiempo es largo. */
  ritmo?: string
  /** Se cortó (la clave, internet): el motivo. */
  cortada?: string
  /** De las que faltan, cuántas se calcula que al final no va a hacer falta hacer: solo para estimar el tiempo. */
  sobran?: number
}

/** Un proceso largo en segundo plano (ver core/jobs.ts). */
export interface JobState {
  kind: string; label: string; running: boolean; done: number; total: number; current: string
  /** Cuánto va del que está en curso (0 a 1): la barra avanza de a poco con archivos lentos (celular). */
  parcial?: number
  /** Un Aplicar: cuántos cambios de cada tipo lleva y, al terminar, el comprobante (core/aplicar-avance.ts, core/aplicar-recibo.ts). */
  aplicar?: AvanceAplicar
  found: number; errors: number; startedAt: number; finishedAt: number | null; summary: string | null; cancelling: boolean; failed: boolean
  /** Qué archivos tuvieron problemas y por qué. */
  problems: { name: string; error: string }[]
  /** En fila: espera a que termine `job` (su nombre), porque los dos usan `service` (MusicBrainz, Discogs). */
  waiting: { job: string; service: string } | null
  /** Si trabaja con varias fuentes a la vez: el avance de cada una (el panel estima el tiempo con la más lenta, no con la suma). */
  fuentes?: JobFuente[]
}
