// Hilo de los repetidos (core/duplicates.ts `findDuplicates`): comparar las huellas de 5.000 temas lleva varios segundos de cuenta
// seguida. El estado de la colección (core/estado.ts) los vuelve a contar solo cada vez que el análisis suma huellas, y en el
// proceso principal eso trababa la ventana hasta 3 s en medio de un clic (medido el 08/12). Acá, con la base abierta solo para
// leer. Uno por pedido; lo lanza ipc/estado.ts con core/hilo.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import type { Db } from './db'
import { findDuplicates } from './duplicates'
import { toAbs } from './files'

/** La base, la carpeta de cada raíz conectada (por id) y el idioma. */
export interface DupsJob { file: string; roots: Record<number, string>; idioma: Idioma }

const job = workerData as DupsJob
void (async () => {
  try {
    ponerIdioma(job.idioma)
    const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
    const lugar = db.prepare('SELECT root_id, rel_path FROM files WHERE id = ?')
    const pathOf = (id: number) => {
      const f = lugar.get(id) as { root_id: number; rel_path: string } | undefined
      return f && job.roots[f.root_id] ? toAbs(job.roots[f.root_id], f.rel_path) : null
    }
    const result = await findDuplicates(db, pathOf)
    db.close()
    parentPort!.postMessage({ ok: true, result })
  } catch (e) {
    parentPort!.postMessage({ ok: false, error: (e as Error).message })
  }
})()
