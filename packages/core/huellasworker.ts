// Hilo de la Bandeja que compara por la huella acústica (core/printmatch.ts, `matchByPrint`): abre la base solo para leer y
// contesta cada pedido (`{ id, print, opts }` → `{ id, ok, result }`), de a uno y en orden. Queda abierto mientras haya pedidos
// (core/huellas-hilo.ts lo cierra cuando se queda quieto), así el índice de la biblioteca (soundindex.ts) se arma una sola vez.
// En el proceso principal trababa la ventana: con 97 archivos nuevos, 35 s de cálculo en un minuto, unos 11 s seguidos (14/12).
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from './db'
import { matchByPrint, type MatchOptions } from './printmatch'

/** Un pedido al hilo: la huella del archivo nuevo (comprimida) y las opciones de `matchByPrint`. */
export interface HuellaPedido { id: number; print: string; opts: MatchOptions }

const db = new DatabaseSync((workerData as { file: string }).file, { readOnly: true }) as unknown as Db
let fila: Promise<unknown> = Promise.resolve()
parentPort!.on('message', (m: HuellaPedido) => {
  fila = fila.then(async () => {
    try { parentPort!.postMessage({ id: m.id, ok: true, result: await matchByPrint(db, m.print, m.opts) }) } catch (e) { parentPort!.postMessage({ id: m.id, ok: false, error: (e as Error).message }) }
  })
})
