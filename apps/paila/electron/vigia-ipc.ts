// El vigía de trabas en PAILA (core/vigia.ts): cada pedido de la ventana se mide; lo que deja ocupado el proceso principal más de
// TRABA_MS queda en la consola y, con el modo creador, en los tropiezos ('lento'). Con PAILA_MEDIR_IPC=<archivo.jsonl> anota todas
// las medidas (para comparar antes y después: docs/pruebas/). Se carga al importarse: antes de que se registre ningún pedido.
import fs from 'node:fs'
import { ipcMain } from 'electron'
import { TRABA_MS, Pulso, medido, type Medida } from '@paila/core/vigia'
import { tropiezo } from './creador'

const archivo = process.env.PAILA_MEDIR_IPC || null
const anotar = (m: Medida) => {
  if (archivo) { try { fs.appendFileSync(archivo, `${JSON.stringify({ ...m, traba: Math.round(m.traba), total: Math.round(m.total), at: Date.now() })}\n`) } catch { /* medir nunca traba */ } }
  if (m.traba > TRABA_MS) {
    console.warn(`[vigía] ${m.canal} trabó la ventana ${Math.round(m.traba)} ms`)
    tropiezo('lento', { canal: m.canal, ms: Math.round(m.traba) })
  }
}
const pulso = new Pulso((ms, ultimo) => {
  if (archivo) { try { fs.appendFileSync(archivo, `${JSON.stringify({ canal: '(pulso)', traba: ms, total: ms, ultimo, at: Date.now() })}\n`) } catch { /* idem */ } }
})
setInterval(() => pulso.latido(), 50).unref()

const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (canal, fn) => handle(canal, medido(canal, (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => { pulso.pedido(canal); return fn(e, ...a) }, anotar))
