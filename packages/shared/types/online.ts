// Tipos de la Fase C: claves de los servicios de internet, búsqueda de nombres oficiales y diccionario de artistas.

/** `acoustidUser`: la clave personal de AcoustID (desde el 1/1/2027 la piden en cada búsqueda; core/online/acoustid.ts). */
export type KeyService = 'discogs' | 'acoustid' | 'acoustidUser' | 'audd'
/** Resultado de la última prueba de una clave. */
export interface KeyTest { ok: boolean; msg: string; at: string }
/** Estado de una clave (nunca viaja la clave en sí a la interfaz). */
export interface KeyStatus {
  /** El usuario pegó una clave propia. */
  own: boolean
  /** Discogs: clave de aplicación (key + secret) o código personal. */
  kind?: 'app' | 'token'
  /** PAILA trae una clave incluida (armada en el instalador). */
  builtIn: boolean
  test: KeyTest | null
}
/** Los sitios de cada servicio que la pantalla puede abrir (dónde sacar una clave, de dónde son los datos). */
export type SitioServicio = 'acoustidClave' | 'discogsClave' | 'discogs'
/**
 * La página de Discogs donde están los datos que se muestran (sus condiciones piden enlazar a esa página, no a la portada):
 * una edición (`release`, su número) o, cuando los datos salen de varias ediciones, la búsqueda de ese tema en Discogs.
 */
export type PaginaDiscogs = { release: string } | { buscar: string }
export interface SitiosApi {
  /** Abre en el navegador el sitio de un servicio (dónde sacar una clave, de dónde son los datos). Solo los de la lista. */
  onlineAbrirSitio(sitio: SitioServicio): Promise<void>
  /** Abre la página de Discogs de esos datos (la arma el proceso principal: nunca una dirección que venga de la pantalla). */
  onlineAbrirDiscogs(p: PaginaDiscogs): Promise<void>
}
export interface OnlineKeysStatus {
  /** La clave personal de AcoustID; `acoustidFalta`: si falta, 'ya' (es 2027 o después: AcoustID no se usa) o 'pronto'. */
  acoustidUser: KeyStatus; acoustidFalta: 'ya' | 'pronto' | null
  discogs: KeyStatus; acoustid: KeyStatus; audd: KeyStatus; deezer: boolean; /** AudD (tipo Shazam) prendido: viene apagado */ auddOn: boolean; secure: boolean }
/** Lo que se pega en la configuración. null = borrar la clave propia. */
export type DiscogsKeyInput = { key: string; secret: string } | { token: string }

export type NameSource = 'musicbrainz' | 'deezer' | 'discogs' | 'acoustid' | 'audd'
export interface NamesStatus {
  /** Temas con artista y título, artistas distintos y temas sin nombre con huella acústica. */
  tracks: number; artists: number; unnamed: number; /** Sin artista o sin título: los que se preguntan por cómo suenan. */ reconocer: number
  /** Temas a los que les falta alguna búsqueda (un tema puede necesitar varias: `left`). El mismo número que dice el Inicio. */
  temas: number
  /** Pedidos que faltan por fuente (0 si la fuente no se usa). */
  left: Record<NameSource, number>
  /** Pedidos ya hechos (bien y con error) por fuente. */
  done: Partial<Record<NameSource, { ok: number; error: number }>>
  /** Minutos que faltan, aproximado (las fuentes trabajan a la vez). */
  minutes: number
  /** De qué fuente depende ese tiempo: la más lenta de las que tienen algo para preguntar (null: nada que preguntar). */
  limita?: Exclude<NameSource, 'audd'> | null
  /** Temas con algo para revisar (un nombre oficial distinto del que tienen): lo que se ve en "Arreglar nombres y tags". */
  proposals: number
}

export type DictOrigin = 'edicion' | 'aceptado' | 'importado' | 'a mano'
export interface DictEntry { from: string; to: string; origin: DictOrigin; createdAt: string }
export interface DictImport { added: number; same: number; clashes: { from: string; mine: string; theirs: string }[] }
