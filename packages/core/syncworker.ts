// Hilo de lo que llegó por la Bandeja (core/requests.ts, `syncLuego`): arma la Música entera para parear lo que llegó con los temas
// que faltaban (~1 s con 5.000 temas) con la base abierta solo para leer, y devuelve qué archivo es cada uno. Lo que escribe en la
// base lo hace después el proceso principal. Uno por pedido; se lanza con core/hilo.ts (out/main/sync-worker.js).
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import { Requests } from './requests'
import type { Db } from './db'
import type { Playlists } from './playlists'
import type { Wanted } from './wanted'

/** La base y el idioma. */
export interface SyncJob { file: string; idioma: Idioma }

const job = workerData as SyncJob
try {
  ponerIdioma(job.idioma)
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const result = new Requests(db, null as unknown as Playlists, null as unknown as Wanted, () => null).buscarLlegados()
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
