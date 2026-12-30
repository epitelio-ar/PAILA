// "12 temas nuevos para ordenar" (MASTERPLAN-5, 2.2; pendiente M11): lo que llegó a la Música (Bandeja, NAPIA, una carpeta copiada)
// desde la última vez que ordenaste. La marca es el número de tema más alto de ese momento: los temas nuevos tienen números más
// altos. Avanza al aplicar algo de Ordenar, o la última parte de lo nuevo en Arreglar (core/aplicar.ts), y cuando Ordenar queda al día (ipc/ordenar.ts). Antes de la primera
// vez no hay marca y no se avisa nada: ahí todo está por ordenar. El mismo número lo dicen Ordenar y el Inicio (core/estado.ts).
import { visible, type Db } from './db'
import type { RevisionOrdenar } from '@paila/shared/types'
import { guardarAjuste, leerAjuste } from './datos/ajustes'

const CLAVE = 'ordenar.hastaId'

/** Ordenaste: lo que hay hasta ahora deja de ser nuevo. */
export function marcarOrdenado(db: Db) {
  const m = (db.prepare('SELECT MAX(id) AS m FROM files').get() as { m: number | null }).m
  if (m == null) return
  guardarAjuste(db, CLAVE, String(m))
}

/** Aplicaste una sola parte de Arreglar: si de lo nuevo ya no queda nada para aplicar (`temas`, lo que sigue en la lista), también está ordenado. */
export function marcarSiNoQueda(db: Db, temas: number[]) {
  const desde = Number(leerAjuste(db, CLAVE) ?? 0)
  if (!temas.some((id) => id > desde)) marcarOrdenado(db)
}

/** Cuántos temas de música llegaron desde la última vez que ordenaste (0 si nunca ordenaste). */
export function temasNuevos(db: Db): number {
  const v = leerAjuste(db, CLAVE)
  const desde = Number(v)
  if (v == null || !Number.isFinite(desde)) return 0
  return (db.prepare(`SELECT COUNT(*) AS n FROM files f WHERE f.id > ? AND ${visible('f')} AND f.error IS NULL AND f.kind = 'musica'`)
    .get(desde) as { n: number }).n
}

/** ¿Ordenar no tiene nada para mostrar? (ni cambios, tildados o no, ni preguntas) */
export const revisionAlDia = (r: Pick<RevisionOrdenar, 'grupos' | 'decidir'>) =>
  r.decidir.length === 0 && Object.values(r.grupos).every((g) => g.length === 0)
