// El menú de arriba de NAPIA (Archivo, Edición, Ver, Ayuda), en el idioma de PAILA. Antes salía el de Electron, en inglés y con
// cosas que no sirven (recargar, herramientas de programador, enlaces de Electron): el autor, 08/12. Cada renglón hace algo de
// NAPIA (abrir una lista, la carpeta de lo bajado, la cuenta de Soulseek, Bajar o Historial) o lo de siempre (copiar y pegar,
// el tamaño de la letra). Puro: devuelve la plantilla para `Menu.buildFromTemplate`; main.ts la arma con el idioma ya puesto.
// En Mac van además el menú del programa (Acerca de, Ajustes, Ocultar, Salir) y el de Ventana, de @paila/shared/menumac.
// `menuDock`: lo que NAPIA suma, en Mac, al clic derecho de su ícono en el Dock (abrir-paila.ts).
import { macMenu, type MacMenuItem } from '@paila/shared/menumac'
import { textos } from '@paila/shared/idioma'
import type { AccionMenu } from '@paila/shared/napia-cuenta'

const T = textos({
  archivo: { es: 'Archivo', en: 'File' },
  abrirLista: { es: 'Abrir una lista…', en: 'Open a list…' },
  carpeta: { es: 'Abrir la carpeta de lo bajado', en: 'Open the downloads folder' },
  cuenta: { es: 'Cuenta de Soulseek…', en: 'Soulseek account…' },
  abrirPaila: { es: 'Abrir PAILA', en: 'Open PAILA' },
  ajustesMac: { es: 'Ajustes…', en: 'Settings…' },
  salir: { es: 'Salir', en: 'Quit' },
  edicion: { es: 'Edición', en: 'Edit' },
  deshacer: { es: 'Deshacer', en: 'Undo' },
  rehacer: { es: 'Rehacer', en: 'Redo' },
  cortar: { es: 'Cortar', en: 'Cut' },
  copiar: { es: 'Copiar', en: 'Copy' },
  pegar: { es: 'Pegar', en: 'Paste' },
  todo: { es: 'Seleccionar todo', en: 'Select all' },
  ver: { es: 'Ver', en: 'View' },
  buscar: { es: 'Buscar', en: 'Search' },
  bajando: { es: 'Bajando', en: 'Downloading' },
  historial: { es: 'Historial', en: 'History' },
  compartir: { es: 'Compartir', en: 'Share' },
  ajustes: { es: 'Ajustes', en: 'Settings' },
  normal: { es: 'Letra normal', en: 'Normal text size' },
  grande: { es: 'Letra más grande', en: 'Bigger text' },
  chico: { es: 'Letra más chica', en: 'Smaller text' },
  completa: { es: 'Pantalla completa', en: 'Full screen' },
  programador: { es: 'Herramientas de programador', en: 'Developer tools' },
  ayuda: { es: 'Ayuda', en: 'Help' },
  sockseek: { es: 'Página de sockseek', en: 'sockseek website' },
  acercaDe: { es: 'Acerca de NAPIA', en: 'About NAPIA' },
})

const sep: MacMenuItem = { type: 'separator' }

/** El renglón va directo a abrir PAILA: el del menú de arriba se lo pide a la ventana, y compartiendo sin ventana no haría nada. */
export const menuDock = (abrirPaila: () => void): MacMenuItem[] => [{ label: T.abrirPaila, click: abrirPaila }]

export interface OpcionesMenu {
  mac: boolean
  /** Sin instalar (desarrollo): suma las herramientas de programador en Ver. */
  desarrollo: boolean
  /** Lo que hace la pantalla (abrir una lista, ir a Historial…): main.ts se lo pasa a la ventana. */
  enviar: (a: AccionMenu) => void
  /** "Acerca de NAPIA" (en Windows; en Mac lo hace el menú del programa). */
  acercaDe: () => void
}

export function menuNapia({ mac, desarrollo, enviar, acercaDe }: OpcionesMenu): MacMenuItem[] {
  const ir = (label: string, a: AccionMenu, accelerator?: string): MacMenuItem => ({ label, click: () => enviar(a), ...(accelerator ? { accelerator } : {}) })
  // en Mac: el menú del programa, con los ajustes, y el de Ventana (minimizar, cerrar)
  const deMac = mac ? macMenu('NAPIA', undefined, { label: T.ajustesMac, click: () => enviar('ajustes') }) : []
  return [
    ...deMac.slice(0, 1),
    {
      label: T.archivo,
      submenu: [
        ir(T.abrirLista, 'abrirLista', 'CmdOrCtrl+O'),
        ir(T.carpeta, 'carpeta'),
        sep,
        ir(T.cuenta, 'cuenta'),
        sep,
        ir(T.abrirPaila, 'abrirPaila'),
        // en Mac, Salir está en el menú del programa (Cmd+Q)
        ...(mac ? [] : [sep, { role: 'quit', label: T.salir, accelerator: 'Ctrl+Q' }]),
      ],
    },
    {
      label: T.edicion,
      submenu: [
        { role: 'undo', label: T.deshacer },
        { role: 'redo', label: T.rehacer },
        sep,
        { role: 'cut', label: T.cortar },
        { role: 'copy', label: T.copiar },
        { role: 'paste', label: T.pegar },
        { role: 'selectAll', label: T.todo },
      ],
    },
    {
      label: T.ver,
      submenu: [
        // las cinco secciones de la barra lateral (14/12), en el mismo orden
        ir(T.buscar, 'buscar', 'CmdOrCtrl+1'),
        ir(T.bajando, 'bajando', 'CmdOrCtrl+2'),
        ir(T.historial, 'historial', 'CmdOrCtrl+3'),
        ir(T.compartir, 'compartir', 'CmdOrCtrl+4'),
        ir(T.ajustes, 'ajustes', 'CmdOrCtrl+5'),
        sep,
        { role: 'resetZoom', label: T.normal },
        { role: 'zoomIn', label: T.grande },
        { role: 'zoomOut', label: T.chico },
        sep,
        { role: 'togglefullscreen', label: T.completa },
        ...(desarrollo ? [sep, { role: 'toggleDevTools', label: T.programador }] : []),
      ],
    },
    ...deMac.slice(-1),
    {
      label: T.ayuda,
      submenu: [
        ir(T.sockseek, 'sockseek'),
        ...(mac ? [] : [sep, { label: T.acercaDe, click: acercaDe }]),
      ],
    },
  ]
}
