// El registro de los pedidos de la pantalla de NAPIA a su proceso principal: todos entran por `pedido(canal, fn)` (en vez de
// `ipcMain.handle` a mano; lo cuida tests/pedidos.test.ts). El envoltorio es el mismo de PAILA (core/pedidos.ts): si un pedido
// falla o deja la ventana sin respuesta más de medio segundo, lo anota con el nombre del canal, y a la pantalla le llega lo mismo
// que antes. De paso enchufa el registro de fallas del núcleo (core/fallas.ts), que NAPIA no tenía: va a
// `<datos de NAPIA>/registro/errores.log`, con el mismo formato y tope de tamaño que el de PAILA.
import path from 'node:path'
import { app, ipcMain } from 'electron'
import { ErrorLog } from '@paila/core/errorlog'
import { fallasHacia } from '@paila/core/fallas'
import { anotarPedidoFallado, anotarPedidoLento, cuidar } from '@paila/core/pedidos'

// recién con la primera falla: main.ts pone la carpeta de datos después de cargar este archivo
let registro: ErrorLog | null = null
fallasHacia((donde, msg) => {
  registro ??= new ErrorLog(path.join(app.getPath('userData'), 'registro'))
  registro.add(`falla: ${donde}`, msg)
})

/** Registra un pedido de la pantalla (lo que llama con `ipcRenderer.invoke(canal, …)`), ya envuelto. */
export const pedido: typeof ipcMain.handle = (canal, fn) => ipcMain.handle(canal, cuidar(canal, fn, { falla: anotarPedidoFallado, medida: anotarPedidoLento }))
