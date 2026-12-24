// Hilo del resumen de la papelera (core/purge.ts `trashSummary`): recorre todas las tandas de `_PAILA/papelera` para sumar cuánto
// ocupan. La barra lateral lo pide al cambiar de pantalla; en el proceso principal solía tardar ~50 ms, pero con el disco frío
// trabó la ventana 16 s (medido el 08/12). Acá, con la base abierta solo para leer. Lo lanza ipc/cleanup.ts con core/hilo.ts.
// `que: 'tandas'`: la lista de tandas con lo que se pierde si se vacía cada una (Vaciar papelera, core/papelera-pierde.ts, E154):
// mira la base y si cada «otra copia» sigue en el disco, que con miles de temas tampoco tiene que trabar la ventana.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from './db'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import { trashSummary } from './purge'
import { tandasPapelera } from './papelera-pierde'

/** La base, las carpetas de música (con su disponibilidad y sus reglas, como las da Library.roots()) y el idioma (los nombres de las tandas). */
export interface PapeleraJob { file: string; roots: Parameters<typeof trashSummary>[1] extends () => infer R ? R : never; idioma: Idioma; que?: 'resumen' | 'tandas' }

const job = workerData as PapeleraJob
try {
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const roots = () => job.roots
  ponerIdioma(job.idioma)
  const result = job.que === 'tandas' ? tandasPapelera(db, roots, job.idioma) : trashSummary(db, roots)
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
