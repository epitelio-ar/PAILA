// Los textos de las ventanas de una playlist (pendrive, mejorar, limpiar, fusionar), en castellano y en inglés (ver @paila/shared/idioma).
import { textos, cant, num, plural } from '@paila/shared/idioma'

export const T = textos({
  repetidoTip: {
    es: 'Duplicado: el mismo tema (mismo artista y título, misma versión, duración parecida) guardado en otra calidad, por ejemplo un MP3 de 128 y un FLAC. Se queda el mejor; los demás se sacan de la lista, pero los archivos no se tocan.',
    en: 'Duplicate: the same track (same artist and title, same version, similar length) saved in another quality, for example a 128 MP3 and a FLAC. The best one stays; the others are removed from the list, but the files are not touched.',
  },
  desaparecidoTip: {
    es: 'Desaparecido: un archivo que PAILA ya no encuentra en el disco (lo moviste o borraste por fuera, o el disco no está). Sigue en la lista por si vuelve; si hace más de 30 días que no está, podés sacarlo.',
    en: "Missing: a file PAILA can't find on the disk anymore (you moved or deleted it outside PAILA, or the drive isn't connected). It stays in the list in case it comes back; if it has been gone for over 30 days, you can remove it.",
  },
  // Pendrive o carpeta
  // Mejorar
  tituloMejorar: { es: (nombre: string) => `Mejorar la playlist: ${nombre}`, en: (nombre: string) => `Improve the playlist: ${nombre}` },
  introMejorar: {
    es: 'PAILA busca en toda tu biblioteca otra versión del mismo tema (mismo artista y título, duración parecida) con mejor nota o sin pérdida, y la cambia en la lista, en el mismo lugar. No mueve ni borra archivos.',
    en: 'PAILA looks through your whole library for another version of the same track (same artist and title, similar length) with a better grade or lossless, and swaps it in the list, in the same spot. It does not move or delete files.',
  },
  buscandoMejores: { es: 'Buscando versiones mejores…', en: 'Looking for better versions…' },
  sinMejores: { es: 'No hay versiones mejores en tu biblioteca para los temas de esta playlist.', en: "There are no better versions in your library for the tracks in this playlist." },
  cambiarN: { es: (c: number) => `Cambiar ${cant(c, 'tema', 'temas')}`, en: (c: number) => `Swap ${cant(c, 'track', 'tracks')}` },
  seDeshace: { es: 'Se puede deshacer.', en: 'You can undo this.' },
  mejoradas: {
    es: (c: number) => (c === 1 ? 'Listo: se cambió 1 tema por una versión mejor. El archivo viejo sigue en tu biblioteca (si ya no lo querés, usá Duplicados).' : `Listo: se cambiaron ${num(c)} temas por versiones mejores. Los archivos viejos siguen en tu biblioteca (si ya no los querés, usá Duplicados).`),
    en: (c: number) => (c === 1 ? "Done: 1 track was swapped for a better version. The old file is still in your library (if you don't want it anymore, use Duplicates)." : `Done: ${num(c)} tracks were swapped for better versions. The old files are still in your library (if you don't want them anymore, use Duplicates).`),
  },
  mejoradasUndo: { es: (c: number) => `Se deshizo: ${cant(c, 'tema volvió', 'temas volvieron')} a su versión anterior.`, en: (c: number) => `Undone: ${cant(c, 'track went', 'tracks went')} back to the previous version.` },
  deshacerEstos: { es: 'Deshacer estos cambios', en: 'Undo these changes' },
  // Limpiar
  tituloLimpiar: { es: (nombre: string) => `Limpiar la playlist: ${nombre}`, en: (nombre: string) => `Clean up the playlist: ${nombre}` },
  introLimpiar1: { es: 'Saca los temas duplicados', en: 'Removes duplicate tracks' },
  introLimpiar2: { es: ' (queda la mejor versión) y, si querés, los que desaparecieron hace rato', en: ' (the best version stays) and, if you want, the ones that went missing a while ago' },
  introLimpiar3: { es: '. No mueve ni borra archivos.', en: '. It does not move or delete files.' },
  buscandoRepetidos: { es: 'Buscando duplicados…', en: 'Looking for duplicates…' },
  nadaLimpiar: { es: 'No hay nada para limpiar: ningún tema duplicado ni desaparecido hace rato.', en: 'Nothing to clean up: no duplicate tracks and none missing for a while.' },
  repetidosTitulo: { es: (c: string) => `Duplicados en otra calidad (${c})`, en: (c: string) => `Duplicates in another quality (${c})` },
  queda: { es: 'Queda:', en: 'Stays:' },
  seSaca: { es: 'Se saca:', en: 'Removed:' },
  desaparecidosTitulo: { es: (c: string) => `Desaparecidos hace más de 30 días (${c})`, en: (c: string) => `Missing for over 30 days (${c})` },
  tambienSacar: { es: (c: number) => (c === 1 ? 'También sacar este de la playlist' : `También sacar estos ${num(c)} de la playlist`), en: (c: number) => (c === 1 ? 'Also remove this one from the playlist' : `Also remove these ${num(c)} from the playlist`) },
  sacarN: { es: (c: number) => `Sacar ${cant(c, 'tema', 'temas')}`, en: (c: number) => `Remove ${cant(c, 'track', 'tracks')}` },
  limpiada: {
    es: (c: number) => (c === 0 ? 'No se sacó ningún tema: lo que había para limpiar ya no está en la playlist.' : `Listo: ${plural(c, 'se sacó', 'se sacaron')} ${cant(c, 'tema', 'temas')} de la playlist. Los archivos siguen en tu biblioteca. Se puede deshacer desde acá o desde el Historial.`),
    en: (c: number) => (c === 0 ? 'No tracks were removed: what there was to clean up is no longer in the playlist.' : `Done: ${cant(c, 'track was', 'tracks were')} removed from the playlist. The files are still in your library. You can undo this from here or from History.`),
  },
  limpiadaUndo: {
    es: (c: number) => (c === 0 ? 'Se deshizo, pero no volvió ningún tema: ya estaban en la playlist, o ya no están en tu biblioteca.' : `Se deshizo: ${plural(c, 'volvió', 'volvieron')} a la playlist ${cant(c, 'tema', 'temas')} de los que sacó esta limpieza.`),
    en: (c: number) => (c === 0 ? 'Undone, but no tracks came back: they were already in the playlist, or are no longer in your library.' : `Undone: ${cant(c, 'track', 'tracks')} removed by this cleanup ${plural(c, 'is', 'are')} back in the playlist.`),
  },
  deshacer: { es: 'Deshacer', en: 'Undo' },
  // Fusionar
  tituloFusionar: { es: 'Fusionar playlists', en: 'Merge playlists' },
  introFusionar1: { es: 'Arma una playlist nueva con los temas de las que elijas, sin duplicados', en: 'Makes a new playlist from the tracks of the ones you pick, with no duplicates' },
  introFusionar2: {
    es: ': el mismo archivo no entra dos veces y, si un tema está en dos calidades, queda la mejor. No toca archivos.',
    en: ": the same file doesn't go in twice and, if a track is in two qualities, the best one stays. It doesn't touch files.",
  },
  nombreFusionada: { es: (nombre: string) => `${nombre} (fusionada)`, en: (nombre: string) => `${nombre} (merged)` },
  fusionada: {
    es: (nombre: string, c: number) => `Listo: la playlist «${nombre}» tiene ${cant(c, 'tema', 'temas')}. Se puede deshacer desde el Historial.`,
    en: (nombre: string, c: number) => `Done: the playlist «${nombre}» has ${cant(c, 'track', 'tracks')}. You can undo this from History.`,
  },
  cuentaTemas: { es: (c: number) => cant(c, 'tema', 'temas'), en: (c: number) => cant(c, 'track', 'tracks') },
  inteligente: { es: ' (inteligente)', en: ' (smart)' },
  nombreNueva: { es: 'Nombre de la nueva', en: 'Name of the new one' },
  sacarOriginales: { es: 'Sacar las playlists originales', en: 'Remove the original playlists' },
  sacarOriginalesTip: {
    es: 'Las originales se sacan de la lista de playlists (los temas no se tocan). Si te arrepentís, Deshacer en el Historial las devuelve.',
    en: 'The originals are removed from the playlist list (the tracks are not touched). If you change your mind, Undo in History brings them back.',
  },
  alMenosDos: { es: 'Elegí al menos dos playlists.', en: 'Pick at least two playlists.' },
  fusionResumen: {
    es: (total: number, unicos: number) => `${cant(total, 'tema', 'temas')} en total → ${plural(unicos, 'queda', 'quedan')} ${num(unicos)}. `,
    en: (total: number, unicos: number) => `${cant(total, 'track', 'tracks')} in total → ${num(unicos)} ${plural(unicos, 'remains', 'remain')}. `,
  },
  fusionMasDeUna: { es: (c: number) => `${cant(c, 'estaba', 'estaban')} en más de una lista. `, en: (c: number) => `${num(c)} ${plural(c, 'was', 'were')} in more than one list. ` },
  fusionOtraCalidad: { es: (c: number) => `${cant(c, 'se saca', 'se sacan')} por estar también en otra calidad.`, en: (c: number) => (c === 1 ? '1 is removed because it is also in another quality.' : `${num(c)} are removed because they are also in another quality.`) },
  fusionEjemplo: {
    es: (saca: string, d1: string, queda: string, d2: string) => `Se saca ${saca} (${d1}); queda ${queda} (${d2})`,
    en: (saca: string, d1: string, queda: string, d2: string) => `Removing ${saca} (${d1}); keeping ${queda} (${d2})`,
  },
  fusionar: { es: 'Fusionar', en: 'Merge' },
})
