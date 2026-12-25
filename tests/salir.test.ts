// Al salir, PAILA cierra lo suyo (la base, los trabajos, mpv) una sola vez, se salga como se salga (electron/salir.ts). Con Cmd+Q en Mac
// Electron no avisa que se cerraron las ventanas: antes no se cerraba nada, y la música podía seguir con PAILA cerrada.
import { EventEmitter } from 'node:events'
import { expect, it } from 'vitest'
import { alSalir } from '../apps/paila/electron/salir'

/** Un Electron de mentira: app.quit() avisa `will-quit`, y nunca `window-all-closed` (así es el de verdad). */
function abierta() {
  const hecho: string[] = []
  const app = Object.assign(new EventEmitter(), { quit: () => { hecho.push('sale'); app.emit('will-quit') } })
  alSalir(app as never, () => { hecho.push('cierra lo suyo') })
  return { app, hecho }
}
it('cerrando la ventana: cierra lo suyo y sale', () => {
  const { app, hecho } = abierta()
  app.emit('window-all-closed')
  expect(hecho).toEqual(['cierra lo suyo', 'sale'])
})
it('con Cmd+Q o al instalar una versión, sin que se avise que se fueron las ventanas: también cierra lo suyo', () => {
  const { app, hecho } = abierta()
  app.quit()
  expect(hecho).toEqual(['sale', 'cierra lo suyo'])
})
