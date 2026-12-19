// Abre una ventana sin pantalla (offscreen, hasta 240 cuadros por segundo), corre la medición y guarda el resultado en OUT.
const { app, BrowserWindow } = require('electron')
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1700, height: 400, webPreferences: { offscreen: true, backgroundThrottling: false } }); w.webContents.setFrameRate(240)
  await w.loadFile(process.env.HTML)
  const r = await w.webContents.executeJavaScript('correr()')
  require('fs').writeFileSync(process.env.OUT, JSON.stringify(r)); app.quit()
})
