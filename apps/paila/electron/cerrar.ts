// Cerrar la ventana con PAILA cambiando archivos (Organizar, papelera, deshacer, copiar): antes se cerraba igual, en el
// medio y sin avisar. Lo hecho quedaba bien anotado, pero la tanda quedaba a medias y nadie se enteraba (corte con la
// app, 22/10). Ahora pregunta; "Frenar y cerrar" pide Cancelar y cierra cuando la operación suelta el candado.
// Vivía en main.ts; pasó a su archivo el 13/12 (main.ts pasaba el tope de renglones al unir el análisis en segundo plano).
// Con un trabajo largo en curso (aplicar, nombres, convertir, el análisis que pediste), ofrece además «Seguir en segundo plano»:
// PAILA queda junto al reloj hasta terminar, avisa y se cierra sola (el autor, 14/12; electron/bandeja.ts y core/cerrar-largo.ts).
import { dialog, type BrowserWindow } from 'electron'
import type { Library } from '@paila/core/library'
import type { Jobs } from '@paila/core/jobs'
import { trabajosLargos } from '@paila/core/cerrar-largo'
import { seguirEnBandeja } from './bandeja'
import { T } from './main.textos'

/** Le pone a la ventana la pregunta al cerrar mientras PAILA cambia archivos o hace algo largo. */
export function preguntarAlCerrar(w: BrowserWindow, lib: Library, jobs: Jobs): void {
  let closing = false
  const frenarYCerrar = async () => {
    if (closing) return
    closing = true
    jobs.cancelAll()
    lib.stop() // el escaneo o el análisis que pediste (el que arranca solo se frena igual al cerrar la base)
    await lib.ops.free()
    if (!w.isDestroyed()) w.close()
  }
  w.on('close', (e) => {
    const what = lib.ops.unsafeToClose
    const largos = trabajosLargos(lib.status, jobs.list())
    if (closing || (!what && !largos.length)) return
    e.preventDefault()
    if (largos.length) {
      // botones: seguir en segundo plano (lo de siempre), frenar y cerrar, o no cerrar
      void dialog.showMessageBox(w, {
        type: 'question', title: T.trabajando, buttons: [T.enSegundoPlano, T.frenar, T.noCerrar], defaultId: 0, cancelId: 2, noLink: true,
        message: T.enCurso([...new Set(largos.map((t) => t.nombre))].join(', ')),
        detail: T.siSigue,
      }).then(({ response }) => {
        if (response === 0 && !w.isDestroyed()) seguirEnBandeja(w, lib, jobs, frenarYCerrar)
        else if (response === 1) void frenarYCerrar()
      })
      return
    }
    void dialog.showMessageBox(w, {
      type: 'warning', title: T.trabajando, buttons: [T.seguir, T.frenar], defaultId: 0, cancelId: 0, noLink: true,
      message: T.esta(what!),
      detail: T.siCerras,
    }).then(({ response }) => { if (response === 1) void frenarYCerrar() })
  })
}
