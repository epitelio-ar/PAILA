// NAPIA: la lista que se le pasa a sockseek y sus argumentos. Funciones puras (sin procesos ni archivos), con tests.
// Siempre se le da un CSV propio (Artist,Title,Album,Length, el mismo de "Exportar para sockseek" de PAILA): así cualquier
// entrada (Chosic, Exportify, texto pegado, la lista «Faltan o suenan mal») llega igual, con la duración que mejora la búsqueda.
// sockseek guarda lo bajado en <destino>/<nombre de la lista>/ y anota todo en su índice: con el mismo nombre, la próxima
// vez saltea lo que ya bajó. NAPIA le da como destino su carpeta de trabajo y el índice en sus datos (ver carpetas.ts), y
// reemplaza las acciones al terminar de la config de sockseek (por ejemplo "mover a Completo") por una que no hace nada:
// lo que se pasa por la línea de comandos pisa la config y sus perfiles automáticos.
import { sockseekCsv, type ExportTrack } from '../listexport'
import { requestTitle, sameSong, titleParts } from '../listmatch'
import { versionRe } from '../versionwords'
import type { Calidad, NapiaOptions, NotaMinima } from '@paila/shared/napia'

/** Un nombre que sirve de archivo y de carpeta en Windows ("80s Mood", no "80s: Mood?"). */
export function listFileName(name: string): string {
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '')
  return (/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean} (lista)` : clean).slice(0, 80) || 'Lista'
}

type Pide = Pick<NapiaOptions, 'sacarRemaster' | 'primeros'> & Partial<NapiaOptions>
/** Un tema como se le pide a sockseek, según las opciones. */
export const comoSePide = <T extends ExportTrack>(t: T, o: Pide): T & { estudio?: boolean } => { const r = o.sacarRemaster ? { ...t, title: requestTitle(t.title) } : t; return o.preferirEstudio ? deEstudio(r) : r }
/** ¿Es el mismo pedido? El mismo tema aunque cambie "feat." o un remaster (sameSong). `clave`: dos repetidos la tienen igual, así no se compara cada tema con todos. */
export const repetido = Object.assign(
  (a: ExportTrack, b: ExportTrack) => a.artist.toLowerCase() === b.artist.toLowerCase() && a.title.toLowerCase() === b.title.toLowerCase() || sameSong(a, b),
  { clave: (t: ExportTrack) => titleParts(t.title).base || t.title.toLowerCase() },
)

/**
 * Los temas tal como van a sockseek: con `sacarRemaster`, sin " - 2011 Remaster" (casi nadie lo usa en Soulseek); sin
 * repetidos ni renglones sin título (`repetido`; el mismo tema de otro disco ya viene en otra lista: otro-disco.ts); con `primeros`, solo esos. Son también las filas del avance (sockseek las nombra igual).
 */
export function listRows<T extends ExportTrack>(tracks: T[], o: Pide): (T & { estudio?: boolean })[] {
  const seen = new Map<string, T[]>()
  const rows = tracks.map((t) => comoSePide(t, o)).filter((t) => {
    if (!t.title.trim()) return false
    const k = repetido.clave(t)
    const same = seen.get(k) ?? []
    if (same.some((s) => repetido(s, t))) return false
    seen.set(k, [...same, t]); return true
  })
  return o.primeros ? rows.slice(0, o.primeros) : rows
}

/**
 * Lo que dice que una grabación no es la de estudio: en vivo, acústico, unplugged, demo, otra toma. No "remix" ni "acapella":
 * esas se piden a propósito. Desde el 23/12 (D233) solo si la persona prende la opción: viene apagada, y una copia en vivo se mejora
 * con ese mismo vivo.
 */
const NO_ESTUDIO = versionRe(['vivo'], { extra: ['unplugged', 'acoustic', 'acustico', 'acustica', 'demo', 'alternate', 'outtake', 'concierto', 'concert', 'sinfonico', 'orchestral', 'session', 'sessions', 'bbc'] })
/** Un paréntesis o corchete, o lo que va después de " - ", que dice una de esas. */
const PARTE_NO_ESTUDIO = /\s*[([]([^)\]]*)[)\]]/g
/**
 * Con «Buscar la de estudio en vez de la pedida»: "De Música Ligera (En Vivo)" se busca como "De Música Ligera", y un disco en vivo ("El Último
 * Concierto", "MTV Unplugged") no se usa para buscar (sockseek prefiere las carpetas con el nombre del disco: llevaría al vivo otra vez).
 * Solo se toca lo que está entre paréntesis o después de " - ": "Live Forever" (Oasis) queda igual. `estudio`: se le sacó algo.
 */
export function deEstudio<T extends ExportTrack>(t: T): T & { estudio?: boolean } {
  const [head, ...tails] = t.title.split(/\s+[-–—]\s+/)
  const cabeza = head.replace(PARTE_NO_ESTUDIO, (m, g: string) => (NO_ESTUDIO.test(g) ? '' : m)).trim() || head
  const colas = tails.filter((x) => !NO_ESTUDIO.test(x))
  const title = [cabeza, ...colas].join(' - ')
  const albumVivo = !!t.album && NO_ESTUDIO.test(t.album)
  if (title === t.title && !albumVivo) return t
  // la duración era la de la copia en vivo: con ella, sockseek elegía justo la versión en vivo (prueba real 05/12)
  return { ...t, title, duration: null, ...(albumVivo ? { album: null } : {}), estudio: true }
}

/** El CSV para sockseek (Artist,Title,Album,Length). */
export const listCsv = (tracks: ExportTrack[], o: Pick<NapiaOptions, 'sacarRemaster' | 'primeros'> & Partial<NapiaOptions>) => sockseekCsv(listRows(tracks, o))

const SIN_PERDIDA = 'flac,wav,aiff,aif'

/**
 * Qué se le pide a sockseek según la calidad elegida: lo obligatorio (--format, --min-bitrate: lo que no cumple no se baja) y
 * lo preferido (--pref-…: entre los que sirven, cuáles van primero). sockseek ordena primero por que sea el tema (título,
 * artista, duración), después por el formato preferido y después por los kbps preferidos (ResultSorter de sockseek 3.0.6 y 3.1.0).
 * De fábrica prefiere MP3 (--pref-format mp3): sin esto, "Buena calidad" elegía un MP3 de 320 antes que un FLAC.
 */
export const CALIDAD_ARGS: Record<Calidad, string[]> = {
  // nada obligatorio, pero primero lo mejor: sin pérdida, después 320, después lo que haya
  cualquiera: ['--pref-format', SIN_PERDIDA, '--pref-min-bitrate', '320'],
  // obligatorio 320 o sin pérdida (los FLAC y WAV pasan siempre: tienen más kbps; los MP3 de menos de 320 no); primero sin pérdida
  buena: ['--min-bitrate', '320', '--pref-format', SIN_PERDIDA],
  // obligatorio sin pérdida; primero FLAC (más liviano que un WAV o un AIFF, y con tags de verdad)
  sinperdida: ['--format', SIN_PERDIDA, '--pref-format', 'flac'],
}

/** Lo que se le agrega a sockseek para la nota A+: más de 48 kHz (lo que no lo anuncia pasa igual y se revisa al llegar); sockseek
 * trae «preferido hasta 48 kHz» y 16 bits: se da vuelta, primero 24 bits. */
const HI_RES = ['--min-samplerate', '48001', '--pref-max-samplerate', '384000', '--pref-min-bitdepth', '24']

/**
 * Lo que se le pide a sockseek con la calidad y la nota mínima (NotaMinima). Las notas son las de PAILA (core/analysis/grade.ts):
 * - A y A+ solo las saca un sin pérdida de verdad (un MP3, aunque sea de 320, es B como mucho): se pide solo sin pérdida, y para A+
 *   además más de 48 kHz. Que llegue arriba de verdad (y no sea un CD pasado a 96 kHz) se ve al llegar (calidad.ts).
 * - B: un MP3 de 320 real o un sin pérdida. Con «la que haya» se pide como «Buena calidad»; con las otras ya está.
 */
export function argsDeCalidad(calidad: Calidad, nota?: NotaMinima | null): string[] {
  if (nota === 'A' || nota === 'A+') return [...CALIDAD_ARGS.sinperdida, ...(nota === 'A+' ? HI_RES : [])]
  if (nota === 'B' && calidad === 'cualquiera') return CALIDAD_ARGS.buena
  return CALIDAD_ARGS[calidad]
}

/** La vuelta «otro formato» de lo pendiente (relevo.ts): la preferencia al revés, como condición preferida del renglón (entrada.ts). */
export const OTRO_FORMATO: Record<Calidad, string> = { cualquiera: 'format=mp3', buena: 'format=mp3', sinperdida: 'format=wav,aiff,aif' }
/** Lo mismo con la nota mínima: con A o A+, la otra vuelta sigue siendo sin pérdida (WAV o AIFF en vez de FLAC). */
export const otroFormato = (calidad: Calidad, nota?: NotaMinima | null) => (nota === 'A' || nota === 'A+' ? OTRO_FORMATO.sinperdida : OTRO_FORMATO[calidad])

export interface ArgsInput {
  /** El CSV armado con listCsv. */
  csvPath: string
  /** null: la carpeta de la config de sockseek (output-dir). */
  outputDir: string | null
  options: NapiaOptions
  /** El puerto que NAPIA abrió en el router: se le dice a sockseek para estar seguros de que escucha en ese. */
  listenPort?: number | null
  /** Es el sockseek con freno: las búsquedas duran 8 s en vez de 5 (con el freno, las respuestas llegan más espaciadas). */
  freno?: boolean
  /** El sockseek entiende --wildcard-retry (config.ts, aceptaComodin): lo que vuelve sin ni un archivo se busca otra vez con comodines. */
  comodin?: boolean
  /**
   * El sockseek entiende --search-gap y --retry-starved (config.ts, aceptaRepetir; SEPARAR_BUSQUEDAS): las búsquedas salen
   * separadas y la que vuelve con pocos resultados mientras el freno descartaba respuestas se repite una vez. Sin esto, la primera
   * tanda de búsquedas de una lista salía casi vacía (bajada real del 14/12).
   */
  repite?: boolean
  /**
   * El sockseek usa los datos de cada resultado (config.ts, aceptaDatos): revisa lo que anuncia cada archivo antes de elegirlo
   * y descarta lo que dura muy distinto del tema pedido (DURACION_MAX).
   */
  datos?: boolean
  /** El archivo con los usuarios que NAPIA prefiere, deja al fondo o no usa (fama.ts). Solo con `datos`. */
  notas?: string
  /** Dónde va el índice de sockseek (en vez de <destino>/<lista>/_index.csv, mezclado con la música). */
  indexPath?: string
  /** Que no corran las acciones al terminar de la config de sockseek (NAPIA mueve lo bajado). */
  sinAcciones?: boolean
  /** Usuarios que no hay que usar: los que compartían una copia trucha (al buscar otra fuente, core/sockseek/control.ts). */
  vetados?: string[]
  /** La entrada es una lista de sockseek (renglones con CSV y condiciones: entrada.ts), no un CSV. */
  lista?: boolean
  /** Cuántos temas a la vez (--concurrent-jobs; sockseek trae 20). */
  jobs?: number
  /** Cuántas búsquedas puede hacer este sockseek en la ventana de Soulseek (--searches-per-time: presupuesto.ts). */
  busquedas?: number
  /** Cuántas búsquedas a la vez (--concurrent-searches; sockseek trae 2). */
  juntas?: number
  /** El archivo donde sockseek anota cada búsqueda y cuenta las de los últimos 220 s (--search-ledger; config.ts, aceptaVentana). */
  ventana?: string
  /** sockseek 4.0 (beta): no tiene --concurrent-jobs (baja lo que encuentra; lo frenan las búsquedas a la vez). */
  v4?: boolean
}

/**
 * Cuánto puede durar distinto un archivo del tema pedido, en segundos: más que eso es otra versión (un remix, un extended, en
 * vivo) o un archivo cortado, y no se baja. Con menos, sockseek ya prefiere los que duran igual (±3 s, de fábrica). No es más
 * justo porque la duración de la lista puede salir de tu copia, que es la que se quiere cambiar: en la prueba del 08/12 «Anabel»
 * bien elegido duraba 18 s más, y el remix de «Besame» que se coló, 101 s más (docs/pruebas/napia-a-fondo-2026-12-08.md).
 */
export const DURACION_MAX = 30
/**
 * Las búsquedas a la vez (sockseek 3.1.0-napia.9, config.ts aceptaRepetir; bajada real del 14/12): dos búsquedas nunca salen con
 * menos de 3 s entre una y otra (--search-gap: las que salían juntas, o una 3 s después de otra muy popular, volvían casi vacías) y la
 * que igual perdió respuestas en el freno y trajo poco, o nada de lo preferido, se repite una vez, sola (--retry-starved). Con 34
 * búsquedas cada 220 s (una cada 6,5 s en promedio) la pausa no frena el ritmo: solo separa las que salían en el mismo segundo.
 */
export const SEPARAR_BUSQUEDAS = ['--search-gap', '3000', '--retry-starved']

/** Lo que se le pide al sockseek que usa los datos de cada resultado (config.ts, aceptaDatos; anuncio.ts). */
export const DATOS = ['--announced-check', '--length-tol', String(DURACION_MAX)]

/** Una acción al terminar que no hace nada: pisa las de la config (sockseek pide un comando después de "--"). */
export const ACCION_VACIA = process.platform === 'win32' ? 'when=success scope=track hidden -- cmd /c rem' : 'when=success scope=track hidden -- true'
/** Lo mismo para sockseek 4.0, que dice `scope=file` (con `scope=track` no arranca: probado el 08/12). */
export const ACCION_VACIA_4 = ACCION_VACIA.replace('scope=track', 'scope=file')

/**
 * Los argumentos de sockseek. `--progress-json` da el avance tema por tema en líneas JSON (lo lee core/sockseek/progress.ts).
 * La cuenta nunca va acá: la toma sockseek de su config.
 */
export function buildArgs({ csvPath, outputDir, options, listenPort, freno, comodin, repite, datos, notas, indexPath, sinAcciones, vetados, lista, jobs, busquedas, juntas, ventana, v4 }: ArgsInput): string[] {
  return [
    csvPath, '--input-type', lista ? 'list' : 'csv',
    ...(outputDir ? ['-o', outputDir] : []),
    ...argsDeCalidad(options.calidad, options.notaMinima),
    ...(listenPort ? ['--listen-port', String(listenPort)] : []),
    ...(freno ? ['--search-timeout', '8000'] : []),
    ...(comodin ? ['--wildcard-retry'] : []),
    ...(repite ? SEPARAR_BUSQUEDAS : []),
    ...(datos ? [...DATOS, ...(notas ? ['--user-notes', notas] : [])] : []),
    ...(indexPath ? ['--index-path', indexPath] : []),
    ...(sinAcciones ? ['--on-complete', v4 ? ACCION_VACIA_4 : ACCION_VACIA] : []),
    ...(vetados?.length ? ['--banned-users', vetados.join(',')] : []),
    ...(jobs && !v4 ? ['--concurrent-jobs', String(jobs)] : []),
    ...(busquedas ? ['--searches-per-time', String(busquedas)] : []),
    ...(juntas ? ['--concurrent-searches', String(juntas)] : []),
    ...(ventana ? ['--search-ledger', ventana] : []),
    ...RAPIDO,
    '--progress-json',
  ]
}

/**
 * Para que baje más rápido y más parejo (el autor, 05/12: "debería ser más proactivo"):
 * - SIN `--fast-search`: se probó (05/12, prueba real) y en sockseek 3.0.6 deja temas en "no se pudo" ("Sequence contains no
 *   elements") con el archivo ya bajado entero. No volver a ponerlo sin probarlo de verdad.
 * - `--pref-strict-album`: entre los que sirven, primero los que están en una carpeta con el nombre del disco de la lista: el tema
 *   del disco original, no el de un compilado ni el de un disco en vivo, y los temas de un mismo disco salen de la misma edición.
 * - `--remove-ft`: busca sin el "feat. Fulano" (en el artista o en el título). Casi nadie lo escribe en Soulseek: "Ariana Grande feat.
 *   Missy Elliott - borderline" no encontraba nada (notas del autor, 05/12). Al elegir, el título y el artista siguen contando.
 * - NO `--pref-strict-title`: ya viene prendido en sockseek (prefiere el título en el nombre del archivo). Igual, cuando el tema se
 *   llama como su disco y el archivo lleva el nombre del disco ("Daddy Yankee - Talento de barrio - 04 - Pose.flac"), sockseek lo
 *   cuenta como que tiene el título y elegía otro tema de esa carpeta (prueba real 08/12). Lo arregla el parche de NAPIA en
 *   sockseek 3.1.0-napia.1 (apps/napia/sockseek-freno): un título que aparece solo antes de un número de tema es el del disco.
 * - La duración NO se exige justa (la 3.1.0 la usa para ordenar; la 3.0.6 pedía ±3 s): en la prueba del 08/12, "Los Gardelitos -
 *   Anabel" bien elegido duraba 18 s más que la copia de la lista, y la duración sale de esa copia, que puede ser justo la mala que
 *   se quiere reemplazar. Lo que dura muy distinto (un remix de 101 s más) sí se descarta antes de bajar, con el sockseek que
 *   usa los datos de cada resultado (DATOS, DURACION_MAX); lo que igual se cuele lo ve la revisión por sonido (huellas.ts).
 * - Con la 3.1.0, la primera búsqueda ya reintenta sola con cada artista por separado (--fallback-level 2, de fábrica).
 */
export const RAPIDO = ['--pref-strict-album', '--remove-ft']

/** El comando como lo escribiría alguien en la consola (para "Ver detalle"): rutas con espacios entre comillas. */
export const commandLine = (exe: string, args: string[]) => [exe, ...args].map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ')
