// Atajos de teclado según el sistema: en Mac la tecla de los atajos es Cmd (⌘), no Ctrl. Los textos de la interfaz se
// escriben con "Ctrl" y pasan por `teclas()`, que en Mac los muestra con "Cmd". Los atajos ya andan con las dos teclas
// (`e.ctrlKey || e.metaKey`); esto es solo lo que se lee en pantalla.

/** ¿La ventana corre en una Mac? (en el proceso principal, process.platform; en la interfaz, lo que dice el navegador) */
export const esMac: boolean = typeof process !== 'undefined' && typeof process.platform === 'string'
  ? process.platform === 'darwin'
  : typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent)

/** "Ctrl+K" → "Cmd+K" en Mac (también "Ctrl + →" y "Ctrl+clic"); en Windows queda igual. */
export const teclas = (texto: string, mac = esMac): string => (mac ? texto.replace(/\bCtrl\b/g, 'Cmd') : texto)

/**
 * Lo que en Windows se llama de una manera y en Mac de otra (el Explorador es el Finder; la salida "de Windows", la de la Mac). Frases
 * enteras y no la palabra suelta: por acá pasan también nombres de temas y carpetas, y hay textos que hablan de Windows a propósito
 * ("de Windows a Mac", los signos que Windows no deja usar). Cada frase está en algún texto (tests/mac-textos.test.ts lo revisa).
 */
export const FRASES_MAC: [string, string][] = [
  ['Abrir en el Explorador', 'Abrir en el Finder'], ['Open in File Explorer', 'Open in Finder'],
  ['Mostrar en el Explorador', 'Mostrar en el Finder'], ['Show in File Explorer', 'Show in Finder'],
  ['Abre la carpeta en el Explorador', 'Abre la carpeta en el Finder'], ['Opens the folder in Explorer', 'Opens the folder in Finder'],
  ['esa carpeta desde el Explorador', 'esa carpeta desde el Finder'], ['delete that folder in File Explorer', 'delete that folder in Finder'],
  ['(el Explorador, un reproductor', '(el Finder, un reproductor'], ['(File Explorer, a player', '(Finder, a player'],
  ['suena por la de Windows', 'suena por la de la Mac'], ['plays through the Windows one', "plays through the Mac's own"],
  ['lo que usa el resto de Windows', 'lo que usa el resto de la Mac'], ['what the rest of Windows uses', 'what the rest of the Mac uses'],
  ['vuelve a la salida de Windows', 'vuelve a la salida de la Mac'], ['goes back to the Windows output', "goes back to the Mac's output"],
  ['la salida que tengas en Windows', 'la salida que tengas en la Mac'], ['whichever output Windows uses', 'whichever output the Mac uses'],
  ['La de Windows (la de siempre)', 'La de la Mac (la de siempre)'], ['The Windows one (as usual)', "The Mac's own (as usual)"],
  ['suena a través de Windows', 'suena a través de la Mac'], ['plays through Windows,', 'plays through the Mac,'],
  ['el mezclador de Windows', 'el mezclador de la Mac'], ['the Windows mixer', "the Mac's mixer"],
  ['expulsalo desde Windows', 'expulsalo desde el Finder'], ['eject it from Windows', 'eject it from Finder'],
  ['Windows no pudo expulsar', 'La Mac no pudo expulsar'], ["Windows couldn't eject", "The Mac couldn't eject"],
  ['Windows no te da permiso para', 'La Mac no te da permiso para'], ["Windows doesn't give you permission", "The Mac doesn't give you permission"],
  ['Windows no dejó abrirlo', 'la Mac no dejó abrirlo'], ["Windows didn't let it be opened", "the Mac didn't let it be opened"],
  ['Windows dio un error que', 'la Mac dio un error que'], ['Windows gave an error', 'the Mac gave an error'],
  ['tu usuario de Windows tenga permiso', 'tu usuario de la Mac tenga permiso'], ['your Windows user has permission', 'your Mac user has permission'],
  ['Versión de PAILA, Windows,', 'Versión de PAILA, macOS,'], ['PAILA version, Windows,', 'PAILA version, macOS,'],
  // NAPIA
  ['con tu usuario de Windows', 'con tu usuario de la Mac'], ['with your Windows user', 'with your Mac user'],
  ['si se reinstala Windows', 'si se reinstala macOS'], ['if Windows is reinstalled', 'if macOS is reinstalled'],
  ['si se reinstaló Windows', 'si se reinstaló macOS'], ['if Windows was reinstalled', 'if macOS was reinstalled'],
  ['en la bandeja de Windows', 'en la barra de menú'], ['in the Windows tray', 'in the menu bar'],
  ['cuando Windows arranca NAPIA', 'cuando la Mac arranca NAPIA'], ['as Windows starts NAPIA', 'as the Mac starts NAPIA'],
  [': Windows no deja escribir en', ': la Mac no deja escribir en'], [": Windows won't allow writing", ": the Mac won't allow writing"],
  ['el ícono de la bandeja', 'el ícono de la barra de menú'], ['the tray icon', 'the menu bar icon'],
  ['NAPIA sigue al lado del reloj', 'NAPIA sigue en la barra de menú'], ['NAPIA stays next to the clock', 'NAPIA stays in the menu bar'],
  ['como un ícono junto al reloj', 'como un ícono en la barra de menú'], ['as an icon next to the clock', 'as an icon in the menu bar'],
  ['recursos\\sockseek\\AVISO.txt', 'recursos/sockseek/AVISO.txt'],
  ['(sigue junto al reloj)', '(sigue en la barra de menú)'], ["(it's still next to the clock)", "(it's still in the menu bar)"],
  ['ocultos o de sistema en Windows', 'ocultos'], ['Files marked hidden or system in Windows', 'Hidden files'],
  // lo que en Mac además es distinto: los restos del sistema, el diagnóstico y el Android por cable (core/mtp.ts es solo de Windows)
  ['que arma Windows solo', 'que arma el sistema solo'], ['Windows makes on its own', 'the system makes on its own'],
  ['versión de PAILA y de Windows', 'versión de PAILA y de macOS'], ['tu usuario de Windows ni', 'tu usuario de la Mac ni'], ['con el Bloc de notas', 'con TextEdit'],
  ['directo por cable o a una carpeta de la compu, con', 'a una carpeta de la compu, con'], ['straight over a cable or to a folder on your computer, with', 'to a folder on your computer, with'],
  ['lo más fácil es "Al celular conectado por cable", acá arriba. A mano: conectalo, elegí "Transferencia de archivos" en el celular y copiá la carpeta a',
    'desde la Mac, PAILA no le copia directo. Prepará los temas en una carpeta de la compu y, con un programa que pase archivos a Android, copiala a'],
  ['the easiest way is "To a phone connected by cable", up above. By hand: plug it in, pick "File transfer" on the phone and copy the folder to',
    "from the Mac, PAILA can't copy straight to it. Prepare the tracks in a folder on the computer and, with a program that moves files to Android, copy it to"],
]
/** Un texto como se lee en Mac: los atajos con Cmd y los nombres de la Mac; en Windows queda igual. */
export const textoSegunSistema = (texto: string, mac = esMac): string =>
  mac ? FRASES_MAC.reduce((t, [win, enMac]) => t.replaceAll(win, () => enMac), teclas(texto, true)) : texto

/** Los `<input>` que no son para escribir (un atajo de una letra sí tiene que andar con el foco en una casilla). */
const NO_ES_TEXTO = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image'])

/**
 * ¿El foco está en un campo donde se escribe? Ahí los atajos de una letra (S, R, M, Q, E, la barra espaciadora, G + letra)
 * no se disparan. Un `<input>` sin `type` también es de texto: el de Ctrl+K no lo tenía y la S, la R o la M se las comía
 * el reproductor ("Duplicados" quedaba "Duplicado" y se prendía el aleatorio; prueba de usabilidad con teclado, 27/10/2026).
 */
export function escribiendo(el: EventTarget | Element | null | undefined): boolean {
  const e = el as HTMLElement | null
  if (!e || typeof e.tagName !== 'string') return false
  const tag = e.tagName.toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT' || e.isContentEditable) return true
  if (tag !== 'INPUT') return !!e.closest?.('[contenteditable=true]')
  return !NO_ES_TEXTO.has(((e as HTMLInputElement).type || 'text').toLowerCase())
}

const SE_ACTIVA_CON_ESPACIO = 'button, summary, a[href], input[type=checkbox], input[type=radio], [role=button], [role=checkbox], [role=tab], [role=switch]'
/**
 * ¿La barra espaciadora es de este control y no del reproductor? Sí cuando llegaste con el teclado (Tab) a un botón, una casilla o
 * un renglón que se abre: ahí Espacio lo aprieta, como en cualquier programa. Si el foco quedó ahí por un clic del mouse, Espacio
 * sigue siendo play/pausa. Antes el reproductor se la quedaba siempre: con el teclado solo, ningún botón ni casilla se podía
 * apretar con Espacio, y los renglones que se abren hacían las dos cosas a la vez (auditoría del 09/12).
 */
export function espacioEsDelControl(el: EventTarget | Element | null | undefined): boolean {
  const e = el as HTMLElement | null
  if (!e || typeof e.matches !== 'function') return false
  try { return e.matches(SE_ACTIVA_CON_ESPACIO) && e.matches(':focus-visible') } catch { return false }
}
