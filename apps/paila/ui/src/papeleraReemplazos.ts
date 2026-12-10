// Los reemplazos de la Papelera, en dos partes: los que todavía se pueden deshacer, a la vista, y los que ya no (se deshicieron, o
// se vació la papelera donde estaba el archivo de antes), al fondo y plegados. Antes salían todos mezclados por fecha y lo primero
// que se veía era una tira de renglones con los que no se podía hacer nada (auditoría del 09/12; el autor: al fondo y plegados).
import type { ReplacementEntry } from '@paila/shared/types'

/** ¿Se puede deshacer todavía? */
export const seDeshace = (r: Pick<ReplacementEntry, 'undone' | 'purgedAt'>) => !r.undone && !r.purgedAt

/** `vivos`: los que se pueden deshacer; `viejos`: el resto. Cada parte queda en el orden en que venía. */
export function partirReemplazos<R extends Pick<ReplacementEntry, 'undone' | 'purgedAt'>>(reps: readonly R[]): { vivos: R[]; viejos: R[] } {
  return { vivos: reps.filter(seDeshace), viejos: reps.filter((r) => !seDeshace(r)) }
}
