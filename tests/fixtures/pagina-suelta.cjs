// Una página de Chromium de verdad (la de Electron), sin mostrarse: corre el JavaScript del archivo que le pasan y escribe lo que
// devuelve. Para los tests que necesitan saber cómo reparte los avisos una página real (tests/audio-saltos-pagina.test.ts).
// Uso: electron pagina-suelta.cjs <carpeta de datos> <codigo.js> <salida.json>. No abre ventana ni toca los datos de PAILA.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const [datos, codigo, salida] = process.argv.slice(-3)
const cerrar = (r, n) => { fs.writeFileSync(salida, JSON.stringify(r)); app.exit(n) }
process.on('uncaughtException', (e) => cerrar({ error: String(e) }, 1)) // sin el cartel de «Error» de Electron
app.setPath('userData', datos)
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false })
  await w.loadURL('about:blank')
  cerrar(await w.webContents.executeJavaScript(fs.readFileSync(codigo, 'utf8')), 0)
}).catch((e) => cerrar({ error: String(e) }, 1))
