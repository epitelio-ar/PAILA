// Hilo de las propuestas de Disco, año y pista (core/musicbrainz.ts, `proposals`): arma desde la caché lo que se puede completar de
// cada tema, con la base abierta solo para leer. Con la biblioteca del autor tardaba ~1,6 s la primera vez y trababa la ventana
// (banco de velocidad del 14/12, `mb:proposals`). Uno por pedido; lo lanza core/mb-hilo.ts con core/hilo.ts (out/main/mb-worker.js).
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import type { Db } from './db'
import { MusicBrainz } from './musicbrainz'

/** La base y el idioma. */
export interface MbJob { file: string; idioma: Idioma }

const job = workerData as MbJob
try {
  ponerIdioma(job.idioma)
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const result = new MusicBrainz(db, 'PAILA').proposals() // solo lee la caché: no pide nada a internet
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
