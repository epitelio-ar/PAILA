// NAPIA: dónde queda lo bajado (la carpeta de NAPIA) y el disco de esa carpeta. Los tipos, para la pantalla y el proceso principal.

/** El disco de una carpeta: cuánto espacio queda y si es externo (puede no estar enchufado la próxima vez). */
export interface Disco {
  /** C:\, F:\ o \\servidor\carpeta. */
  raiz: string
  etiqueta: string | null
  libre: number | null
  total: number | null
  /** USB o extraíble. null si no se sabe. */
  externo: boolean | null
  red: boolean
}

/**
 * Dónde queda lo bajado: una carpeta propia de NAPIA (por defecto Música\NAPIA), con una subcarpeta por lista
 * ("<lista>", sin el día: lo nuevo de la misma lista se suma ahí). No depende de la config de sockseek. Lo que está bajando y los archivos de sockseek quedan en los
 * datos de NAPIA, nunca mezclados con la música.
 */
export interface Destino {
  folder: string
  /** Es la de siempre (Música\NAPIA), no una que elegiste. */
  porDefecto: boolean
  /** Ya dijiste que está bien (la primera vez NAPIA muestra dónde va a guardar y pregunta). */
  confirmado: boolean
  /** La carpeta que vigila la Bandeja de PAILA, si se sabe. */
  bandeja: string | null
  disco: Disco | null
}
