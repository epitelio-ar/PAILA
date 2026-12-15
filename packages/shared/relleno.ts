// ¿Este artista, título o disco es un relleno que significa «no sé»? «[unknown]», «Unknown Artist», «Track 11», «-», «N/A»…
// Cuenta como vacío en todo PAILA: Ordenar, Organizar, Track ID, Para revisar (core) y lo que se muestra en la tabla, la ficha y
// el reproductor (shared/trackinfo.ts, `display`). Antes vivía en core/names.ts; la interfaz no lo veía (repaso del 15/12).
export const isPlaceholder = (v: string) =>
  // "Track11", "Pista 12": un título que es un "no sé" (corrida supervisada de Ordenar, 13/11)
  /^\s*(?:<?unknown(?: artist| album)?>?|(?:artista?|[áa]lbum) (?:desconocid[oa]|sconosciuto)|desconocid[oa]|artista sconosciuto|album|untitled|sin t[íi]tulo|track\s*\d{1,3}|pista\s*\d{1,3})\s*(?:\(.*)?$/i.test(v)
  || /^\s*(?:unknown (?:artist|album)|(?:artista?|[áa]lbum) (?:desconocid[oa]|sconosciuto))\b/i.test(v) // con lo que venga después
  // entre corchetes o paréntesis: «[unknown]» y «[untitled]» de MusicBrainz/Picard, «[non-album tracks]», «(sin artista)». En la
  // ficha de «Night-Rider» el artista decía «[unknown]» y no salía como «sin artista» (repaso del 15/12); Track ID lo resolvía
  // aparte desde el 13/12, ahora vale para todo PAILA
  || /^\s*[[(<]\s*(?:unknown(?: artist| album| title)?|no artist|no title|untitled|non-album tracks?|sin (?:artista|t[íi]tulo|nombre)|desconocid[oa])\s*[\])>]\s*$/i.test(v)
  // «N/A», o solo rayas, puntos o signos de pregunta («-», «?», «...»); «!!!» es una banda de verdad: no entra
  || /^\s*(?:n\/a|[-–—_.?¿\s]+)\s*$/i.test(v)
