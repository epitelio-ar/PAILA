// Hilo de Arreglar nombres (core/tidyserver.ts): abre la base solo para leer y hace una de tres cosas. Los nombres que Ordenar
// suma sola (core/revision-armar.ts, ~2 s con 5.000 temas), cuenta cuánto propone
// cada perfil (`tidyProfiles`, core/tidy.ts), o calcula los nombres limpios de la lista «Faltan o suenan mal» (`namesTidy`,
// core/wanted-limpios.ts). Cada una es una pasada entera por la Música (~6 s con 100.000 temas): acá no traba la ventana. Uno por pedido.
// También los nombres oficiales de esa lista (`oficiales`, core/nombres-oficiales.ts), que hacen la misma pasada. Y lo de Nombres y tags
// que trababa la ventana mientras se buscaban los nombres oficiales (tropiezos del 14/12): la franja de esa búsqueda (`estadoNombres`,
// core/estado-nombres.ts) y sus temas (`filasNombres`), las palabras aprendidas (`aprendidas`) y Arreglar nombres al entrar o al sumar a Cambios pendientes (`tidy`).
import path from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { DatabaseSync } from 'node:sqlite'
import { ponerIdioma } from '@paila/shared/idioma'
import { tidyFirst, tidy, tidyProfiles, toProposals } from './tidy'
import { estadoNombres } from './estado-nombres'
import { junkWordsOf } from './tidy-learned'
import { proponerNombres } from './revision-armar'
import { namesTidy } from './wanted-limpios'
import { calcularOficiales } from './nombres-oficiales'
import type { AprendidasJob, ArmarJob, EstadoNombresJob, FilasNombresJob, NamesJob, OficialesJob, ProfilesJob, TidyJob } from './tidyserver'
import { cleanedRows } from './official-run'

const job = workerData as ProfilesJob | NamesJob | ArmarJob | OficialesJob | EstadoNombresJob | FilasNombresJob | AprendidasJob | TidyJob
try {
  ponerIdioma(job.idioma)
  const db = new DatabaseSync(job.file, { readOnly: true })
  let result: unknown
  if ('oficiales' in job) result = [...calcularOficiales(db)]
  else if ('estadoNombres' in job) result = estadoNombres(db, job.rules, job.activas)
  else if ('filasNombres' in job) result = cleanedRows(db, job.rules)
  else if ('aprendidas' in job) result = junkWordsOf(db).report()
  else if (job.nombres) result = namesTidy(db, job.rules)
  else {
    const file = db.prepare('SELECT root_id AS root, rel_path AS rel FROM files WHERE id = ?')
    // las rutas, con la carpeta de cada raíz que mandó el proceso principal (con la letra de unidad de hoy)
    const roots = job.roots
    const pathOf = (id: number) => {
      const f = file.get(id) as { root: number; rel: string } | undefined
      const base = f && roots[f.root]
      return base ? path.join(base, ...f.rel.split('/')) : null
    }
    result = 'armar' in job ? proponerNombres({ db, pathOf, reglas: job.rules })
      : 'tidy' in job ? (job.tidy === 'primero' ? tidyFirst(db, pathOf, job.rules) : toProposals(tidy(db, job.steps, pathOf, job.rules).changes))
      : tidyProfiles(db, pathOf, job.rules, job.changes)
  }
  db.close()
  parentPort!.postMessage({ ok: true, result })
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message })
}
