// Cuánto duran y cuánto ocupan unos temas elegidos (la barra de lo elegido), y cuáles ya no están en PAILA. En una biblioteca grande la
// interfaz no tiene todos los temas: la cuenta se hace acá, de una sola vez. Cuenta los mismos que se ven en las listas (`listed`).
import type { SumaTemas } from '@paila/shared/types'
import { listed, type Db } from './db'

export function sumaTemas(db: Db, ids: number[]): SumaTemas {
  const filas = db.prepare(`SELECT f.id AS id, f.duration AS duration, f.size AS size FROM files f WHERE f.id IN (SELECT value FROM json_each(?)) AND ${listed('f')}`)
    .all(JSON.stringify(ids)) as { id: number; duration: number | null; size: number | null }[]
  const estan = new Set(filas.map((f) => f.id))
  let segundos = 0, bytes = 0
  for (const f of filas) { segundos += f.duration ?? 0; bytes += f.size ?? 0 }
  return { temas: filas.length, segundos, bytes, noEstan: ids.filter((id) => !estan.has(id)) }
}
