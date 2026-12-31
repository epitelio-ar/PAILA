// NAPIA: cuántos temas de tu música suenan mal, leído de la base de PAILA sin tocarla. Es la misma cuenta que hace PAILA en «Algunos suenan
// mal» y en el Inicio (por-mejorar.ts, sin lo que dejaste como está): los dos programas dicen el mismo número. Tests: tests/napia-portada.test.tsx.
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { dejadosDe } from '../estado-dejar'
import { temasPorMejorar } from '../por-mejorar'

/** null: PAILA no está, o su base no se deja leer (ocupada, o de otra versión): no se dice ningún número. */
export function cuantosSuenanMal(dbFiles: string[]): number | null {
  for (const f of dbFiles) {
    if (!fs.existsSync(f)) continue
    try {
      const db = new DatabaseSync(f, { readOnly: true })
      try { const dejados = dejadosDe(db, 'sonido'); return temasPorMejorar(db).filter((t) => !dejados.has(t.id)).length } finally { db.close() }
    } catch { /* se prueba la siguiente */ }
  }
  return null
}
