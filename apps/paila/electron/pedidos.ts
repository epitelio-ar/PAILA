// El registro de los pedidos de la ventana al proceso principal: todos entran por `pedido(canal, fn)` (en vez de `ipcMain.handle`
// a mano; lo cuida tests/pedidos.test.ts). El envoltorio (core/pedidos.ts) no cambia lo que el pedido devuelve ni sus errores:
// - si falla, queda en el registro (`errores.log`, sale en "Exportar diagnóstico") con el nombre del canal;
// - si deja ocupado el proceso principal más de medio segundo, también (`pedido lento <canal>`);
// - el vigía de trabas (core/vigia.ts): más de TRABA_MS queda en la consola y, con el modo creador, en los tropiezos ('lento');
// - con PAILA_MEDIR_IPC=<archivo.jsonl> anota todas las medidas (para comparar antes y después: docs/pruebas/).
import fs from 'node:fs'
import { ipcMain } from 'electron'
import { anotarPedidoFallado, anotarPedidoLento, cuidar } from '@paila/core/pedidos'
import { TRABA_MS, Pulso, type Medida } from '@paila/core/vigia'
import { tropiezo } from './creador'

const archivo = process.env.PAILA_MEDIR_IPC || null
const anotar = (m: Medida) => {
  if (archivo) { try { fs.appendFileSync(archivo, `${JSON.stringify({ ...m, traba: Math.round(m.traba), total: Math.round(m.total), at: Date.now() })}\n`) } catch { /* medir nunca traba */ } }
  if (m.traba <= TRABA_MS) return
  console.warn(`[vigía] ${m.canal} trabó la ventana ${Math.round(m.traba)} ms`)
  tropiezo('lento', { canal: m.canal, ms: Math.round(m.traba) })
  anotarPedidoLento(m)
}
const pulso = new Pulso((ms, ultimo) => {
  if (archivo) { try { fs.appendFileSync(archivo, `${JSON.stringify({ canal: '(pulso)', traba: ms, total: ms, ultimo, at: Date.now() })}\n`) } catch { /* idem */ } }
})
setInterval(() => pulso.latido(), 50).unref()

/** Registra un pedido de la ventana (lo que la pantalla llama con `ipcRenderer.invoke(canal, …)`), ya envuelto. */
export const pedido: typeof ipcMain.handle = (canal, fn) => ipcMain.handle(canal, cuidar(canal, (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => {
  pulso.pedido(canal)
  return fn(e, ...a)
}, { falla: anotarPedidoFallado, medida: anotar }))
