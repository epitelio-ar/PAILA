// NAPIA, «Qué se llevan de tu carpeta» (D215, 20/12/2026): el contrato entre el proceso principal y la pantalla Compartir para el
// historial completo de lo que se llevaron, los temas que más se bajan y la lista entera de lo que se comparte. Lo arma
// core/sockseek/compartidos.ts; lo pide apps/napia/electron/compartidos.ts; lo muestra apps/napia/ui/src/Compartidos.tsx.
// Nunca dice quién se llevó cada tema: sockseek no lo informa (E38).

/** Un tema de lo que se llevaron, para leerlo: el nombre del archivo sin número de pista ni extensión, y las carpetas donde está. */
export interface TemaCompartido {
  titulo: string
  /** Las carpetas entre la compartida y el archivo («Soda Stereo › Canción Animal»); vacío si está suelto en la carpeta. */
  donde: string
}

/**
 * Todo lo que se llevaron, de una sola leída del registro. En columnas (una por dato, un renglón por subida) para que 100.000
 * subidas pasen rápido a la pantalla. Lo más nuevo primero.
 */
export interface HistorialCompartido {
  /** El registro existe (si no, nadie se llevó nada todavía o nunca se compartió). */
  hay: boolean
  /** La primera subida anotada: desde ahí hay registro (lo de antes no está). null: ninguna. */
  desde: number | null
  /** Renglones del registro que no se pudieron leer (se saltean y no cuentan). */
  rotos: number
  /** Bajadas con fecha más adelante que el reloj de la PC: no se muestran hasta esa hora (como en la vista de hoy). */
  futuras: number
  /** La más cercana de esas fechas (null: ninguna). */
  proxima: number | null
  /** Cada tema una sola vez. */
  temas: TemaCompartido[]
  /** Por subida: cuándo terminó, cuánto pesaba y cuál fue (su lugar en `temas`). */
  fecha: number[]
  bytes: number[]
  cual: number[]
  /** Los más bajados, de más a menos (a igual cantidad, el más reciente primero): cuál, cuántas veces y la última. */
  ranking: { cual: number[]; veces: number[]; ultima: number[] }
  /** `temas`: cuántas bajadas (no temas distintos: esos son `temas.length`). */
  total: { temas: number; bytes: number }
}

/** La lista entera de lo que se comparte, carpeta por carpeta (como la cuenta sockseek: solo audio y nada de lo privado). */
export interface ListaCompartida {
  /** La carpeta compartida; null: no se comparte ninguna. */
  carpeta: string | null
  existe: boolean
  /** Cada carpeta con temas: dónde está (relativa a la compartida, «Artista › Disco»; vacía = la compartida misma) y sus archivos. */
  carpetas: { donde: string; archivos: string[] }[]
  total: number
  /** Se cortó en el tope (la carpeta tiene más temas de los que se cuentan). */
  tope: number | null
  /** Cuánto tardó en leer la carpeta (ms), para medirlo. */
  ms: number
  /** Cuándo se leyó la carpeta. */
  leida: number
  /** Por qué ahora no se comparte nada aunque haya carpeta: sockseek no sabe compartir, la base de PAILA no se pudo leer (no se sabe
   * qué es privado y sockseek no comparte nada) o la carpeta no se puede compartir. null: se comparte. */
  nada: 'no-sabe' | 'sin-base' | 'no-se-puede' | null
  /** La conexión a Soulseek está prendida (si no, es lo que se va a compartir cuando se conecte). */
  prendido: boolean
  /** Lo que dijo sockseek la última vez que leyó la carpeta (con la conexión prendida). */
  soulseek: { temas: number; cuando: number | null } | null
  /** En PAILA se marcó algo privado (o se sacó) y el servidor prendido todavía comparte con la lista anterior: mientras, no se sube nada.
   *  'pronto': se reinicia en la próxima vuelta (menos de 30 s); 'al-terminar': cuando termine lo que NAPIA está bajando. */
  pendiente: 'pronto' | 'al-terminar' | null
  /** Un sockseek anterior a la napia.12: comparte también lo privado de PAILA, la papelera, Ableton y las notas de voz. */
  viejo: boolean
  /** En Windows no se pudo preguntar qué está oculto: alguno de la lista puede no compartirse. */
  ocultosSinMirar: boolean
  /** Carpetas que no se pudieron leer (tampoco se comparten). */
  sinLeer: number
}

/** Lo que suma el estado de Compartir (EstadoCompartir, napia.ts) sobre si de verdad se comparte ahora. */
export interface CompartirAhora {
  /** Hay carpeta pero no se comparte nada, y por qué (como ListaCompartida.nada); `temas` es 0. */
  nada?: 'no-sabe' | 'sin-base' | 'no-se-puede' | null
  /** La conexión a Soulseek está prendida: si no, la carpeta está lista para compartir pero todavía no se comparte (el punto va gris). */
  conectada?: boolean
  /** Lo guardado (la carpeta o los límites) no es con lo que se prendió la conexión de ahora: vale cuando NAPIA se vuelva a conectar. */
  porAplicar?: boolean
}

export interface CompartidosApi {
  historialCompartido: () => Promise<HistorialCompartido>
  /** `deNuevo`: volver a leer la carpeta (Actualizar). */
  listaCompartida: (deNuevo?: boolean) => Promise<ListaCompartida>
}

const sinExtension = (archivo: string) => archivo.replace(/\.[a-z0-9]{2,5}$/i, '')
/**
 * El número de pista adelante: una o dos cifras seguidas de «-», «_», «)» o de un punto y un espacio; o dos cifras con cero adelante y
 * un espacio («01 Intro»). El disco adelante («1-03 Persiana») solo si después vienen dos cifras y un espacio. Tres cifras no («311 -
 * Amber» es la banda 311), ni un número sin separador («99 Luftballons», «10 Years»), ni «2.0 Remix».
 */
const PISTA = /^(?:\d[-.](?=\d{2}(?:\s*[-_.)])?\s))?(?:\d{1,2}(?:\s*[-_)]|\.(?=\s))\s*|0\d\s+)/
/**
 * «03 - Té para tres.flac» → «Té para tres»: sin extensión ni número de pista. En la duda, el nombre entero: si lo que queda empieza
 * con otra cifra es que el número era parte del nombre («24-7», «2-4-6-8 Motorway», «1-800-273-8255 - Logic», «1_2_3 go»), y si no
 * queda nada, también.
 */
export function tituloDeArchivo(archivo: string): string {
  const sinExt = sinExtension(archivo)
  const m = PISTA.exec(sinExt)
  const resto = m ? sinExt.slice(m[0].length).trim() : ''
  return resto && !/^\d/.test(resto) ? resto : sinExt
}
/** Los títulos de los archivos de una misma carpeta: sin número de pista, salvo los que quedarían iguales a otro («01 - Preludio» y
 * «07 - Preludio»): esos, con su número. */
export function nombresDeCarpeta(archivos: string[]): string[] {
  const titulos = archivos.map(tituloDeArchivo)
  const cuantos = new Map<string, number>()
  for (const t of titulos) cuantos.set(t.toLowerCase(), (cuantos.get(t.toLowerCase()) ?? 0) + 1)
  return titulos.map((t, i) => ((cuantos.get(t.toLowerCase()) ?? 0) > 1 ? sinExtension(archivos[i]) : t))
}

/** La ruta que anota sockseek («Biblioteca\Soda Stereo\Canción Animal\03 - Té para tres.flac», la primera carpeta es la compartida),
 * para leerla. */
export function temaLegible(ruta: string): TemaCompartido {
  const partes = ruta.split(/[\\/]+/).filter(Boolean)
  const archivo = partes.pop() ?? ruta
  return { titulo: tituloDeArchivo(archivo), donde: partes.slice(1).join(' › ') }
}
