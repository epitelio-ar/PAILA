// Los nombres que no son un disco: una sola lista para las carpetas y para el dato «disco» del tag. Había dos distintas (carpetas de sueltos, en
// core/albums.ts, y álbumes de relleno, en claves-disco.ts), y «Completar desde las carpetas» no miraba ninguna: a ocho temas de `Sueltos/FLAC` les
// proponía «FLAC» de nombre de disco, ya tildado (prueba con personas, 29/12). Tests: tests/no-es-disco.test.ts.

/** Cajones de sastre: donde cae lo que no tiene lugar. */
const CAJON = String.raw`(?:mis\s+)?(?:temas\s+)?(?:sueltos?|singles?|varios|misc(?:elaneous|el[aá]neas?)?|otros|others?|descargas?|descargados?|downloads?|downloaded|bajad[oa]s?|recibidos|received|nuevos|para\s+(?:revisar|ordenar|escuchar)|sin\s+ordenar|unsorted|youtube|soundcloud|spotify|playlists?|enganchados?|sets?|mix(?:es)?|new\s+folder|nueva\s+carpeta|musica?|música|audios?|temas|tracks?|celular|pendrive|usb|desktop|escritorio)`
/** Formatos y calidades, solos o juntos: «FLAC», «MP3 320 kbps», «WAV 24-96», «Hi-Res». Sin «Opus», «Ape» ni «Wave», que también son discos. */
const FORMATO = String.raw`(?:flacs?|mp3s?|wavs?|aiff?|m4a|aac|alac|ogg|wma|dsd|dsf|(?:hi|high)[\s-]*res|lossless|lossy|cbr|vbr|cd[\s-]*rip|web[\s-]*(?:dl|rip)|vinyl[\s-]*rip|(?:96|128|160|192|224|256|320)\s*(?:k(?:bps|bit)?)?|(?:16|24|32)\s*-?\s*bits?|(?:16|24|32)\s*[-/x]\s*(?:44|48|88|96|176|192)(?:[.,]\d)?|(?:44|48|88|96|176|192)(?:[.,]\d)?\s*khz)`
const ES_CAJON = new RegExp(`^${CAJON}$`, 'i')
const ES_FORMATO = new RegExp(String.raw`^[\s([]*${FORMATO}(?:[\s,._+()[\]&/-]+${FORMATO})*[\s)\]]*$`, 'i')
const FORMATO_Y_CAJON = new RegExp(String.raw`^(?:${CAJON}[\s_()[\]-]+${FORMATO}|${FORMATO}[\s_()[\]-]+${CAJON})[\s)\]]*$`, 'i')
/** Una carpeta «CD1», «Disco 2» o «Vol. 3» dice qué parte es, no cómo se llama el disco. En el tag no se descarta: ahí lo puso alguien. */
const ES_PARTE = /^(?:(?:cd|dis[ck]o?|disc|vol(?:umen|ume)?\.?)\s*\d{1,2}|(?:lado|side)\s*[ab])$/i

/** ¿Es solo un cajón de sastre, un formato o una calidad? Eso no nombra a un disco, venga del tag o de la carpeta. */
export const noNombraDisco = (nombre: string) => { const v = nombre.trim(); return !v || ES_CAJON.test(v) || ES_FORMATO.test(v) || FORMATO_Y_CAJON.test(v) }

/** «Charly García - Sueltos», «Singles 2020»: la carpeta sin de quién es ni de cuándo. */
const pelada = (carpeta: string) => carpeta.trim().replace(/^.*\s[-–]\s/, '').replace(/\s+\(?\d{2,4}\)?$/, '')
/**
 * Una carpeta de sueltos: aunque varios temas digan el mismo álbum, no es un disco para completar («Sueltos», «Singles 2020», «Charly García -
 * Sueltos»; no «Nuevos días», que puede ser un disco). Un formato no cuenta: «Artista/Disco/FLAC» sí es la carpeta de ese disco.
 */
export const carpetaDeSueltos = (carpeta: string) => ES_CAJON.test(carpeta.trim()) || ES_CAJON.test(pelada(carpeta))
/** ¿El nombre de esta carpeta puede ser el de un disco? */
export const carpetaNombraDisco = (carpeta: string) => !noNombraDisco(carpeta) && !ES_PARTE.test(carpeta.trim()) && !noNombraDisco(carpeta.replace(/^\d{4}\s*[-–]\s*/, '')) && !carpetaDeSueltos(carpeta)
