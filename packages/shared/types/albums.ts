// Tipos de la pantalla Discos: discos completos (lista de temas oficial), tapas para todo y volumen parejo (ReplayGain).
import type { Visto } from './tags'

/** Una edición de un disco (MusicBrainz o Discogs), lo justo para mostrarla y elegirla. */
export interface AlbumEdition {
  /** "musicbrainz:<id>", "deezer:<id>" o "discogs:<id>". */
  ref: string
  source: 'musicbrainz' | 'deezer' | 'discogs'
  title: string
  artist: string
  date: string | null
  country: string | null
  format: string | null
  tracks: number
  /** "Deluxe", "Remaster 2011", la nota de la edición si la tiene. */
  note: string | null
  /** Cuántos de tus temas coinciden con esta edición y cuántos le faltan. */
  matched: number
  missing: number
}
export interface AlbumMissingTrack { disc: number; pos: number; title: string; artist: string; length: number | null }
/**
 * completo / faltan temas / elegir la edición a mano (dos ediciones coinciden igual de bien) / no se encontró / todavía
 * no se buscó / ignorado (lo marcaste como "no es un disco" o "no me interesa completarlo").
 */
export type AlbumStatus = 'completo' | 'faltan' | 'elegir' | 'no_encontrado' | 'sin_buscar' | 'ignorado'
export interface AlbumReport {
  key: string
  dir: string
  artist: string
  album: string
  year: string | null
  tracks: number
  status: AlbumStatus
  /** La edición elegida (sola o a mano). */
  edition: AlbumEdition | null
  /** Se eligió a mano. */
  manual: boolean
  missing: AlbumMissingTrack[]
  /** De los que internet da por faltantes en la carpeta, cuántos ya tenés en otro lado (core/falta-del-disco.ts): no están en `missing`. */
  enOtroLado?: number
  /** Los que también le faltan a otro disco tuyo con la misma edición (es el mismo disco): se cuentan y se piden en ese, no acá. */
  enOtroDisco?: { disco: string; n: number }
  /** Los títulos de esa edición, los tengas o no. */
  lista?: string[]
  /** No hay lista de internet con qué comparar: `missing` es lo que anotaste para ese disco (core/faltan-grupos.ts), sin número de pista. */
  segunAnotado?: true
  /** Temas que tenés dos veces (el mismo tema del disco en dos archivos). */
  repeated: { title: string; files: string[] }[]
  /** Archivos tuyos que no están en esa edición (un bonus de otra edición, o algo que no es del disco). */
  extra: string[]
  /** Las ediciones que se pueden elegir (las que coinciden). */
  options: AlbumEdition[]
  /** Si está completo, la edición más grande que existe (deluxe, con bonus) y cuántos temas más tiene. */
  bigger: { edition: AlbumEdition; more: number } | null
}
/** ¿A ese disco le faltan temas? El mismo sí o no que en Sonido, con o sin su lista de internet. */
export const leFaltanTemas = (r: Pick<AlbumReport, 'status' | 'missing' | 'segunAnotado'>): boolean => (r.status === 'faltan' && r.missing.length > 0) || !!r.segunAnotado
export interface AlbumsSummary {
  reports: AlbumReport[]
  /** Discos que no se revisan (carpeta-playlist o con menos de 3 temas): para que se sepa por qué no aparecen. */
  skipped: number
  discogs: boolean
  deezer: boolean
  /** Por disco (`key`): cuántos de los que le faltan no anotaste todavía (core/lo-que-falta.ts). */
  porAnotar?: Record<string, number>
}

/** Una tapa propuesta para un disco. */
export interface CoverProposal {
  key: string
  dir: string
  artist: string
  album: string
  tracks: number
  /** La tapa de hoy (la más chica entre los temas), en píxeles; null = algún tema no tiene. */
  current: { width: number; height: number; trackId: number } | null
  /** Cuántos temas no tienen tapa embebida. */
  without: number
  /** Lo que hay como cover.jpg / folder.jpg en la carpeta (si es carpeta propia del disco). */
  folder: { name: string; width: number; height: number } | null
  /** La tapa nueva: dirección paila://tapa/<huella> para verla, tamaño y de dónde salió. */
  proposed: { sha: string; width: number; height: number; bytes: number; source: string } | null
  /** Qué se haría: embeber en N temas, poner cover.jpg en la carpeta. */
  embed: number
  folderFile: boolean
  /** En cuántas carpetas se escribe el cover.jpg: en un disco doble, solo donde mejora lo que hay (core/tapa-carpeta.ts). */
  carpetas?: number
  /** Además se reemplaza el Folder.jpg chico (oculto) que armaba el Reproductor de Windows Media. */
  windowsFolder: boolean
  /** Por qué no se propone nada (ya tiene una buena, no se encontró…). */
  why: string | null
  /** Ya está en la lista de lo que hay para aplicar (no se vuelve a ofrecer hasta buscar de nuevo, salvo `sinElegir`). */
  staged?: boolean
  /**
   * Está en la lista pero la barra de arriba no la aplica: la sumó «Ordenar todo» sola, la destildaste ahí o falló. Discos y tapas
   * la muestra como una tapa nueva para elegir (al sumarla queda elegida) y no la cuenta como «ya está para aplicar».
   */
  sinElegir?: boolean
  /**
   * Lo que la barra de arriba va a poner en este disco, cuando no es `proposed`: se muestra esto, nunca una imagen que no se va a
   * aplicar. `sha` null = saca la tapa. Con en cuántos temas y en cuántas carpetas va cada imagen, y
   * los renglones de la lista que se mostraron (con su huella), para sacarlos.
   */
  enLista?: { sha: string | null; width: number; height: number; temas: number; carpetas: number; vistos: Visto[] }[]
  /** Ya se puso (se aplicó después de buscar): no se vuelve a ofrecer. */
  puesta?: boolean
  /** Los temas del disco hoy (para "Dejar como está"; core/covers-guardadas.ts). */
  ids?: number[]
  /** La tapa más grande que ya tienen algunos temas del disco, cuando a otros les falta: se puede usar para los que no tienen en
   *  vez de la nueva (el autor, 16/12: la de la fuente a veces viene mal de color y la propia es mejor). */
  propia?: { width: number; height: number; trackId: number } | null
}

/** Qué hacer con la tapa de un disco al sumarla: la nueva en todos (lo de siempre), la nueva solo en los que no tienen, o en los
 *  que no tienen la que ya tienen los demás temas del disco. */
export type ModoTapa = 'todos' | 'faltantes' | 'propia'

/** Volumen parejo de un tema. */
/** `wrong`: el volumen parejo del tema que había puesto otro programa y no coincide con lo que se escucha (se corrige). */
export interface GainTrack { id: number; rel: string; lufs: number | null; gain: number | null; peak: number | null; albumGain: number | null; current: string | null; why: string | null; wrong: number | null }
export interface GainAlbum { key: string | null; artist: string; album: string; gain: number | null; peak: number | null; tracks: GainTrack[] }
export interface GainPlan {
  albums: GainAlbum[]
  /** Temas listos para escribir, sin analizar todavía, que ya tienen el mismo valor y que no se pueden escribir. */
  ready: number
  notAnalyzed: number
  same: number
  /** Ya tienen el volumen parejo de otro programa y coincide con lo que mide PAILA (menos de 1 dB): se deja. */
  other: number
  /** Tenían el de otro programa mal puesto (1 dB o más de diferencia): van con los listos, para corregirlos. */
  wrong: number
  cantWrite: number
}
