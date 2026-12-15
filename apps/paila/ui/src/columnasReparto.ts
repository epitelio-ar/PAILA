// Cómo se reparte el ancho entre las columnas de la tabla de temas (lógica pura, sin pantalla: tests/columnas-reparto.test.ts).
// Cada columna pide su mínimo (lo que ocupa su contenido más ancho o su encabezado, medidos en la ventana) y cuánto crece:
// las de números y chips (BPM, tono, año, nota, formato, kbps) quedan justas; Artista y Título se llevan lo que sobra, Álbum
// un poco menos. Si no entran: primero el sello de calidad va en su versión corta; después las columnas de texto se aprietan
// (Artista y Título hasta ~11 letras); recién después, como último recurso (una ventana angosta o columnas agregadas a mano),
// se esconden las de menor prioridad y el encabezado lo avisa. Las columnas clave del modo (en cabina Grilla, BPM, tono y nota;
// si no, nota, formato y kbps) quedan para el final: antes se esconde cualquier otra (el autor, 14/12: «Grilla siempre»).
// Desplazarse de costado queda solo si ni Artista y Título entran.

export interface ColMedida {
  key: string
  /** Ancho mínimo en px (contenido o encabezado, lo más ancho, con su margen). */
  min: number
  /** Mínimo con la versión corta de lo que tiene una (el sello de calidad en kbps). */
  minCorto?: number
  /** Hasta dónde se puede apretar una columna de texto antes de esconder otra (menos letras a la vista). */
  minApretado?: number
  /** Cuánto del ancho que sobra se lleva (0 = ancho justo). */
  crece: number
  /** Más alta = se esconde más tarde. Las de `INTOCABLE` para arriba no se esconden nunca. */
  prioridad: number
}

export interface Reparto {
  /** Ancho final de cada columna a la vista, en px. */
  anchos: Map<string, number>
  /** Las que no entraron (de menor a mayor prioridad). */
  ocultas: string[]
  /** El sello de calidad va en su versión corta. */
  corto: boolean
  /** Ni escondiendo entra: la tabla se desplaza de costado. */
  desborda: boolean
  /** Las columnas de texto van apretadas (menos letras a la vista). */
  apretado?: boolean
}

export const INTOCABLE = 100

/** Prioridad de cada columna (más alta = queda más). Artista y Título no se esconden nunca. */
export const PRIORIDAD: Record<string, number> = {
  title: 101, artist: 100, grade: 80, bpm: 76, camelot: 75, kbps: 70, format: 66, album: 62, year: 58, grid: 54,
  energy: 46, genre: 44, duration: 40, sampleRate: 36, size: 32, folder: 28,
}
/** Una columna agregada a mano pasa adelante de las de fábrica: si no, tildarla no mostraría nada. */
export const PRIORIDAD_A_MANO = 90
/** Las columnas clave de cada modo: se esconden después de todas las demás (también de las agregadas a mano). */
export const PRIORIDAD_CLAVE = 95
export const CLAVES_CABINA = ['grid', 'bpm', 'camelot', 'grade']
export const CLAVES_NORMAL = ['grade', 'format', 'kbps']

/** Cuánto del sobrante se lleva cada columna flexible (las demás, nada). */
export const CRECE: Record<string, number> = { title: 1.6, artist: 1.2, album: .8, folder: .7, genre: .35 }

/** Caracteres que se ven como mínimo en Artista y Título; Álbum y las otras de texto, menos. */
export const CARACTERES_MIN: Record<string, number> = { title: 17, artist: 17, album: 9, folder: 10, genre: 7 }
/** Las mismas, apretadas: antes de esconder una columna se achican hasta acá. */
export const CARACTERES_APRETADO: Record<string, number> = { title: 11, artist: 11, album: 6, folder: 6, genre: 5 }

const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

/**
 * El sello largo («SIN PÉRDIDA», «PUEDE VENIR DE UN MP3») va solo si después a las columnas de texto les queda al menos esta
 * parte de su mínimo de más: si no, el sello ocupa lo que les falta a Artista y Título (14/12: «Orienta Voice Sou…» al lado de
 * un kbps con aire de sobra).
 */
export const HOLGURA_SELLO_LARGO = .5

/**
 * Reparte `disponible` px entre `cols` (en el orden en que se ven). `fijo`: lo que ocupan las columnas sin dato (la tapita,
 * el botón de columnas). `aviso`: lo que suma el aviso «+N ocultas» al botón de columnas cuando hay que esconder alguna.
 */
export function repartir(cols: ColMedida[], disponible: number, fijo = 0, aviso = 0): Reparto {
  const lugar = Math.max(0, disponible - fijo)
  // `aprieta`: cuánto (de 0 a 1) se achican las de texto hacia su mínimo apretado
  let aprieta = 0
  const min = (c: ColMedida, corto: boolean) => {
    const m = corto && c.minCorto != null ? c.minCorto : c.min
    return c.minApretado != null && c.minApretado < m ? Math.round(m - (m - c.minApretado) * aprieta) : m
  }
  const necesita = (cs: ColMedida[], corto: boolean) => suma(cs.map((c) => min(c, corto)))
  /** Lo justo de apretado para que `cs` entre (1 si ni apretando del todo). */
  const apretarPara = (cs: ColMedida[], corto: boolean, extra: number) => {
    aprieta = 0
    const falta = necesita(cs, corto) + extra - lugar
    if (falta <= 0) return
    const margen = suma(cs.map((c) => (c.minApretado != null ? Math.max(0, min(c, corto) - c.minApretado) : 0)))
    aprieta = margen > 0 ? Math.min(1, falta / margen) : 1
    if (necesita(cs, corto) + extra > lugar) aprieta = 1
  }
  const holgura = (cs: ColMedida[]) => HOLGURA_SELLO_LARGO * suma(cs.filter((c) => c.crece > 0).map((c) => c.min))
  let corto = necesita(cols, false) + holgura(cols) > lugar && cols.some((c) => c.minCorto != null)
  let vis = [...cols]
  const ocultas: string[] = []
  apretarPara(vis, corto, 0)
  // último recurso: esconder de a una, la de menor prioridad primero (nunca Artista ni Título)
  while (necesita(vis, corto) + (ocultas.length ? aviso : 0) > lugar) {
    const candidatas = vis.filter((c) => c.prioridad < INTOCABLE)
    if (!candidatas.length) break
    const sale = candidatas.reduce((a, b) => (b.prioridad < a.prioridad ? b : a))
    vis = vis.filter((c) => c !== sale)
    ocultas.push(sale.key)
    apretarPara(vis, corto, aviso)
  }
  // si escondiendo quedó lugar para el sello largo (sin apretar el texto), vuelve el largo
  if (corto) { const a = aprieta; aprieta = 0; if (necesita(vis, false) + holgura(vis) + (ocultas.length ? aviso : 0) <= lugar) corto = false; else aprieta = a }
  apretarPara(vis, corto, ocultas.length ? aviso : 0)
  const usado = necesita(vis, corto) + (ocultas.length ? aviso : 0)
  const desborda = usado > lugar
  const anchos = new Map(vis.map((c) => [c.key, min(c, corto)]))
  const sobra = lugar - usado
  const pesos = suma(vis.map((c) => c.crece))
  if (sobra > 0 && pesos > 0) {
    let repartido = 0
    for (const c of vis) {
      const extra = Math.floor((sobra * c.crece) / pesos)
      anchos.set(c.key, anchos.get(c.key)! + extra)
      repartido += extra
    }
    // lo que quedó del redondeo, a la que más crece
    const mayor = vis.reduce((a, b) => (b.crece > a.crece ? b : a))
    anchos.set(mayor.key, anchos.get(mayor.key)! + (sobra - repartido))
  }
  return { anchos, ocultas, corto, desborda, apretado: aprieta > 0 }
}
