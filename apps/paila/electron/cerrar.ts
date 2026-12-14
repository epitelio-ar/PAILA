// Cerrar la ventana con PAILA cambiando archivos (Organizar, papelera, deshacer, copiar): antes se cerraba igual, en el
// medio y sin avisar. Lo hecho quedaba bien anotado, pero la tanda quedaba a medias y nadie se enteraba (corte con la
// app, 22/10). Ahora pregunta; "Frenar y cerrar" pide Cancelar y cierra cuando la operación suelta el candado.
// Vivía en main.ts; pasó a su archivo el 13/12 (main.ts pasaba el tope de renglones al unir el análisis en segundo plano).
import { dialog, type BrowserWindow } from 'electron'
import type { Library } from '@paila/core/library'
import type { Jobs } from '@paila/core/jobs'
import { T } from './main.textos'

/** Le pone a la ventana la pregunta al cerrar mientras PAILA cambia archivos. */
export function preguntarAlCerrar(w: BrowserWindow, lib: Library, jobs: Jobs): void {
  let closing = false
  w.on('close', (e) => {
    const what = lib.ops.unsafeToClose
    if (closing || !what) return
    e.preventDefault()
    void dialog.showMessageBox(w, {
      type: 'warning', title: T.trabajando, buttons: [T.seguir, T.frenar], defaultId: 0, cancelId: 0, noLink: true,
      message: T.esta(what),
      detail: T.siCerras,
    }).then(async ({ response }) => {
      if (response !== 1 || closing) return
      closing = true
      jobs.cancelAll()
      await lib.ops.free()
      if (!w.isDestroyed()) w.close()
    })
  })
}
