// Lo carga scripts/medir-onda-app.ts adentro de Electron: una ventana oculta dibuja 1 cuadro por segundo, así que para medir se muestra,
// pero fuera de los monitores, sin foco y sin aparecer en la barra de tareas. La que está usando la compu no ve nada.
if (process.type === 'browser') setImmediate(() => {
  const { app } = require('electron')
  app.on('browser-window-created', (_e, w) => {
    w.webContents.once('did-finish-load', () => { if (w.isDestroyed() || !w.isResizable()) return; w.setSkipTaskbar(true); w.setPosition(-6000, 0); w.showInactive(); w.setPosition(-6000, 0) })
  })
})
