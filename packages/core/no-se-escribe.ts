// Por qué a un tema no se le puede armar a mano un cambio de tags (un WMV, un WebM que se llama .mp3, un WMA con la tapa adentro).
// Para decirlo cuando la persona edita un campo: antes el cambio se descartaba callado y el campo volvía a lo de antes (09/12).
import type { Db } from './db'
import { cantWrite } from './tagio'

/** Lo que no va adentro del archivo (cambiarle el nombre, recortarlo, la tapa de la carpeta) sí se puede con cualquiera. */
const AFUERA = new Set(['filename', 'extension', 'trim', 'folderCover'])

/** null si ese campo se le puede escribir; si no, el motivo en palabras. */
export function porQueNoSeEscribe(db: Db, pathOf: (id: number) => string | null, id: number, field: string): string | null {
  if (AFUERA.has(field)) return null
  const f = db.prepare('SELECT ext, codec FROM files WHERE id = ?').get(id) as { ext: string; codec: string | null } | undefined
  return f ? cantWrite(f, () => pathOf(id)) : null
}
