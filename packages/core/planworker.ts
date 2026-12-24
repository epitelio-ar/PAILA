// Hilo del plan de carpetas (core/organizer.ts): lo que haría Organizar con una regla, sobre la base abierta solo para leer. Con 5.000
// temas tarda ~0,7 s; en el proceso principal trababa la ventana al abrir Organizar y con cada tilde de Ordenar (medido el 08/12:
// 930 ms por clic). Uno por pedido; lo lanzan ipc/ordenar.ts e ipc/cleanup.ts con core/hilo.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import type { OrganizeOptions } from '@paila/shared/types'
import type { Db } from './db'
import { Organizer } from './organizer'
import type { Futuro } from './organizer-futuro'

/** La base, la carpeta de cada raíz conectada (por id), el idioma, la regla, si va sobre cómo van a quedar y los que no se mueven. */
export interface PlanJob { file: string; roots: Record<number, string>; idioma: Idioma; opts: OrganizeOptions; futuro: Futuro; quietos?: number[] }

const job = workerData as PlanJob
try {
  ponerIdioma(job.idioma)
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const result = new Organizer(db, (id) => job.roots[id] ?? null).plan(job.opts, job.futuro, job.quietos ? new Set(job.quietos) : undefined)
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
