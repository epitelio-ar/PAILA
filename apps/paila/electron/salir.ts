// Lo que PAILA cierra al salir (la base, los trabajos, mpv), una sola vez y se salga como se salga. Electron avisa distinto según cómo:
// si se cierra la ventana, `window-all-closed`; si se sale con app.quit() (en Mac, Cmd+Q o «Salir» del menú y del Dock; también al
// instalar una versión), solo `will-quit`. Con nada más que el primero, en Mac mpv podía seguir tocando con PAILA cerrada (25/12).
import type { App } from 'electron'

/** Corre `cerrar` una vez, al irse la última ventana o al salir sin eso; y sin ventanas, sale. */
export function alSalir(app: Pick<App, 'on' | 'quit'>, cerrar: () => void): void {
  let hecho = false
  const unaVez = () => { if (hecho) return; hecho = true; cerrar() }
  app.on('window-all-closed', () => {
    unaVez()
    // también en Mac: la base ya se cerró, así que PAILA no puede quedar abierta sin ventana (como hacen otros programas de Mac)
    app.quit()
  })
  app.on('will-quit', unaVez)
}
