// ¿Esta copia es OTRA MEZCLA que la tuya (una mono y la otra estéreo, o un estéreo distinto)? Es la parte de «¿son el mismo?» que
// necesita todo lo que cambia una copia por otra mejor: una mejor nota no alcanza si al aceptarla se pierde la mezcla que tenías.
// Lo contesta lo MEDIDO en los dos archivos (los canales y cuánto se parecen), nunca el nombre: que a un nombre le falte «Mono» no
// dice nada. Si falta medir uno, no se afirma nada (null). Dos canales iguales y un solo canal son la misma mezcla: mono.
// Lo usan el módulo (mismo.ts), la Bandeja, «Reemplazar» a mano, y mejorar, limpiar o fusionar playlists. Tests: tests/otra-mezcla.test.ts.
import type { Db } from '../db'
import { deEstaVersion } from '../fecha-archivo'
import { claseCanales, type ClaseCanales, type OtraMezcla } from '@paila/shared/canales'

/** Cuánto puede cambiar el parecido entre canales entre dos copias de la misma mezcla: comprimir lo mueve hasta 0,048 (medido; con los primeros 8 temas parecía 0,009). */
export const TOLERA_CANALES = 0.05

/** Lo medido de un archivo: su clase y cuánto se parecen sus dos canales (1 = mono). null = no se midió. */
export interface Canales { canales: ClaseCanales | null; corr?: number | null }

/** De los canales del archivo y la medición del análisis. Con uno solo no hace falta medir; con más de dos, no se sabe. */
export const canalesDe = (canales: number | null | undefined, corr: number | null | undefined): Canales =>
  ({ canales: claseCanales(canales ?? null, corr ?? null), corr: canales === 1 ? 1 : canales === 2 ? corr ?? null : null })

/** Las columnas para `canalesDe`, en una consulta con files `f` y analysis `a`: la medición, solo si es del archivo como está hoy. */
export const COLUMNAS_CANALES = `f.channels, CASE WHEN ${deEstaVersion('a', 'f', 'src_')} THEN a.stereo_corr END AS corr`

/** Lo medido de un tema de tu música. */
export function canalesDeTema(db: Db, id: number): Canales {
  const r = db.prepare(`SELECT ${COLUMNAS_CANALES} FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?`).get(id) as { channels: number | null; corr: number | null } | undefined
  return canalesDe(r?.channels, r?.corr)
}

/** ¿La nueva es otra mezcla que la tuya? null: nada de lo medido lo dice, o falta medir una. */
export function otraMezcla(tuya: Canales, nueva: Canales): OtraMezcla | null {
  if (tuya.canales === 'mono' && nueva.canales === 'estereo') return 'mono-estereo'
  if (tuya.canales === 'estereo' && nueva.canales === 'mono') return 'estereo-mono'
  return tuya.corr != null && nueva.corr != null && Math.abs(tuya.corr - nueva.corr) > TOLERA_CANALES ? 'estereo-distinto' : null
}
