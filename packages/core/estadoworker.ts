// Hilo del estado de la colección (core/estado.ts, `pesadas`): las cuentas que tardan (sin buscar en internet: los nombres limpios
// de toda la Música, ~1 s con 5.000 temas; fuera de su carpeta: el plan entero de Organizar, ~0,7 s; nombres rotos y tapas) se hacen acá, con la
// base abierta solo para leer. En el proceso principal trababan la ventana después de cada clic (el autor, 08/12: «"no son repetidos"
// clava un segundo el programa»). Uno por pedido; lo lanza core/estado-hilo.ts.
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import type { Db } from './db'
import { Organizer } from './organizer'
import { carpetas, internet, nombres, tapas } from './estado-grupos'
import { dejadosDe, reglaElegida } from './estado-dejar'
import type { FuentesActivas } from './official-run'

/** Lo que recibe el hilo: la base, la carpeta de cada raíz conectada (por id) y el idioma. */
export interface EstadoJob { file: string; roots: Record<number, string>; idioma: Idioma; /** Qué fuentes de internet están activas (el hilo no tiene las claves). */ fuentes?: FuentesActivas }

const job = workerData as EstadoJob
try {
  ponerIdioma(job.idioma)
  const db = new DatabaseSync(job.file, { readOnly: true }) as unknown as Db
  const organizer = new Organizer(db, (id) => job.roots[id] ?? null)
  const seguro = <T,>(f: () => T) => { try { return f() } catch (e) { return { n: null, filas: [], dejados: 0, espera: 'error' as const, error: (e as Error).message } } }
  const result = {
    internet: seguro(() => internet(db, dejadosDe(db, 'internet'), job.fuentes)), carpetas: seguro(() => carpetas(db, organizer, reglaElegida(db))),
    nombres: seguro(() => nombres(db, dejadosDe(db, 'nombres'))), tapas: seguro(() => tapas(db, dejadosDe(db, 'tapas'))),
  }
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
