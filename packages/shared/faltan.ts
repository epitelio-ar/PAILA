// Lo que falta, con su lista (el autor, 09/12): "de Fiesta te faltan 8", "de Signos te faltan 3 temas". Solo de lo que pediste:
// una lista traída a «Lista» o un disco que pediste completar (Discos completos). Sin eso, nunca se ve "te faltan". Los arma
// @paila/core/faltan-grupos; los muestra «Lista» con su "Bajar con NAPIA".

export interface TemaQueFalta {
  artist: string; title: string; album: string | null; duration: number | null
  /** "Los dos": la versión de la lista, que pediste además de la tuya (NAPIA no la saltea aunque tengas una con ese nombre). */
  version?: boolean
}

export interface GrupoQueFalta {
  tipo: 'lista' | 'disco'
  /** "lista:<id del pedido>" o "disco:<disco plegado>". */
  clave: string
  /** El nombre de la lista o del disco. */
  nombre: string
  /** El artista del disco (null en una lista). */
  artista: string | null
  /** La playlist de la lista traída: "Bajar con NAPIA" manda lo que le falta (null en un disco). */
  playlistId: number | null
  temas: TemaQueFalta[]
  /** En un disco: habías anotado temas que el disco, como está hoy según internet, ya no pide (cambió la edición, o ya los tenés). */
  anotadosDeMas?: boolean
}

/** Lo que agrega «Lista» a `window.paila`. */
export interface FaltanApi {
  faltanGrupos: () => Promise<GrupoQueFalta[]>
  /** Abre NAPIA con lo que le falta a ese disco (null: ya no le falta nada). */
  discoANapia: (clave: string) => Promise<{ count: number; bandeja: string | null } | null>
}
