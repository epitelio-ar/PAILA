// Hilo del resumen de la papelera (core/purge.ts `trashSummary`): recorre todas las tandas de `_PAILA/papelera` para sumar cuánto
// ocupan. La barra lateral lo pide al cambiar de pantalla; en el proceso principal solía tardar ~50 ms, pero con el disco frío
// trabó la ventana 16 s (medido el 08/12). Acá, con la base abierta solo para leer. Lo lanza ipc/cleanup.ts con core/hilo.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from './db'
import { trashSummary } from './purge'

/** La base y las carpetas de música (con su disponibilidad y sus reglas, como las da Library.roots()). */
export interface PapeleraJob { file: string; roots: Parameters<typeof trashSummary>[1] extends () => infer R ? R : never }

const job = workerData as PapeleraJob
try {
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const result = trashSummary(db, () => job.roots)
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
