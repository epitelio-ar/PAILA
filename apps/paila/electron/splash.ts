// La ventanita de carga de PAILA: sin marco, transparente y sin sombra, con la oreja que se va derritiendo y el nombre. Se muestra al
// arrancar y se cierra cuando la ventana principal ya está lista (o a los 25 s, por si algo falla). El HTML y las reglas: @paila/shared/carga.
import fs from 'node:fs'
import path from 'node:path'
import { BrowserWindow } from 'electron'
import { htmlDeCarga, TOPE_CARGA_MS } from '@paila/shared/carga'

/**
 * Abre la pantalla de carga. `cerrar` se puede llamar cuantas veces haga falta; `lista` se cumple cuando ya se ve (o a los 1,5 s):
 * conviene esperarla antes de seguir con lo pesado (abrir la base), si no la ventanita aparece recién cuando todo terminó.
 */
export function abrirCarga(): { cerrar: () => void; lista: Promise<void> } {
  let w: BrowserWindow | null = null
  let tope: NodeJS.Timeout | null = null
  let avisar: () => void = () => {}
  const lista = new Promise<void>((ok) => { avisar = ok; setTimeout(ok, 1500) })
  const cerrar = () => { if (tope) clearTimeout(tope); tope = null; if (w && !w.isDestroyed()) w.destroy(); w = null }
  try {
    const cuadros = [1, 2, 3, 4, 5].map((n) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '../../build/carga', `oreja-${n}.png`)).toString('base64'))
    w = new BrowserWindow({
      width: 380, height: 440, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      skipTaskbar: true, focusable: false, alwaysOnTop: true, show: false, backgroundColor: '#00000000', title: 'PAILA',
      webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false },
    })
    w.setMenuBarVisibility(false)
    w.once('ready-to-show', () => { w?.showInactive(); setTimeout(avisar, 120) }) // un respiro para que alcance a pintarse
    void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlDeCarga({ nombre: 'PAILA', color: '#ff9a3c', cuadros })))
    tope = setTimeout(cerrar, TOPE_CARGA_MS)
  } catch { avisar(); cerrar() } // sin el dibujo (o sin ventana) PAILA abre igual, solo que sin esta pantalla
  return { cerrar, lista }
}
