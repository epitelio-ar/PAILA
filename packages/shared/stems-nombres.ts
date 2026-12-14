// Separar en 4: el nombre de la cuarta parte (todo lo que no es voz, batería ni bajo). Uno solo y fácil de cambiar: lo usan
// la sección (SepararVoz.textos.ts) y el nombre de los archivos (core/stems/separar.ts, en castellano: los nombres que PAILA
// escribe en tu disco no se traducen). «Instrumentales», en plural, para que no se confunda con el «Instrumental» de Separar voz
// (el autor, 13/12; hasta ese día los archivos decían «Instrumental»).

/** El nombre, en castellano y en inglés (cambiarlo acá cambia la sección y los archivos nuevos). */
export const RESTO = { es: 'Instrumentales', en: 'Instruments' }
/** Su ⓘ: qué es. */
export const RESTO_TIP = {
  es: 'Todo lo que no es voz, batería ni bajo: sintes, guitarras, teclados, pads y lo demás.',
  en: "Everything that isn't vocals, drums or bass: synths, guitars, keys, pads and the rest.",
}

/**
 * Cuántas veces más tarda la opción lenta de Separar voz (el BS-RoFormer de anvuew) que la de todos los días (SCNet), medido
 * con el motor de PAILA en temas enteros (docs/pruebas/2026-12-13-separar-opciones.md). Lo usan el texto («x3,5») y el
 * tiempo estimado de la cola.
 */
export const VECES_MAS_LENTA = 3.5
