// Del lado del proceso principal: las propuestas de Disco, año y pista (core/mbworker.ts) en un hilo aparte, guardadas mientras la base no
// cambie. Si el hilo falla, se arman acá, como antes. Las pide ipc/tags.ts (`mb:proposals` y `mb:stage`).
import type { MbProposal } from '@paila/shared/types'
import { idioma } from '@paila/shared/idioma'
import type { Db } from './db'
import { Hilo } from './hilo'
import { guardarPorMarcaLuego, type GuardadoLuego } from './marca-base'
import type { MbJob } from './mbworker'

/** `armarAca`: cómo se arman en el proceso principal si el hilo no sirve. `script`: out/main/mb-worker.js; `archivo`: la base. */
export function propuestasEnHilo(db: Db, script: string, archivo: string, armarAca: () => MbProposal[]): GuardadoLuego<MbProposal[]> {
  const hilo = new Hilo<MbJob, MbProposal[]>(script, false)
  return guardarPorMarcaLuego(db, async () => {
    try { const r = await hilo.correr({ file: archivo, idioma: idioma() }); if (r) return r } catch { /* acá, como antes */ }
    return armarAca()
  }, { vigencia: 60_000 })
}
