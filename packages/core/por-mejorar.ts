// Por qué conviene conseguir un tema en mejor calidad (el autor, 09/12): la nota mala según "Cuenta como mala desde"
// (core/nota-desde.ts), un falso sin pérdida, un inflado y, si tildaste esas casillas, lo que Rekordbox no lee o lo que
// puede venir de un MP3. Lo usan la lista «Mejorar calidad» (core/wanted.ts) y el estado de la colección
// (core/estado-grupos.ts → el botón del Inicio): así cuentan lo mismo. Tests: tests/mejorar-calidad.test.ts.
import { visible, type Db } from './db'
import { RB_UNSUPPORTED } from './rekordbox'
import { setReason } from './sets'
import { notaDesde } from './nota-desde'
import { esMala, NOTA_DESDE_FABRICA } from '@paila/shared/nota-mala'
import type { WantedCriteria, WantedReason } from '@paila/shared/types'

const FAKE_FLAGS = ['fake_lossless', 'maybe_transcoded']
const INFLATED_FLAGS = ['upscaled', 'reencoded']
export const DEFAULT_CRITERIA: WantedCriteria = { desde: NOTA_DESDE_FABRICA, fakes: true, rekordbox: false, mp3like: false }
/** Dónde se guardan las casillas de "Qué incluir" (tabla settings). */
export const CLAVE_CRITERIOS = 'wanted.criterios'

/** Por qué conviene conseguir este tema (vacío = no entra con estas casillas). */
export function razones(r: { grade: string | null; flags: string | null; ext: string }, c: WantedCriteria): WantedReason[] {
  const out: WantedReason[] = []
  const flags = (r.flags ?? '').split(',')
  const desde = c.desde === undefined ? NOTA_DESDE_FABRICA : c.desde
  if (desde && esMala(r.grade, desde)) out.push('nota')
  if (c.fakes && flags.some((f) => FAKE_FLAGS.includes(f))) out.push('lossless_falso')
  if (c.fakes && flags.some((f) => INFLATED_FLAGS.includes(f))) out.push('inflado')
  if (c.rekordbox && RB_UNSUPPORTED.has(r.ext.toLowerCase())) out.push('rekordbox')
  if (c.mp3like && flags.includes('cut20_mp3like')) out.push('puede_mp3')
  return out
}

/** Las casillas guardadas, con la nota desde la que cuenta como mala. */
export function criteriosGuardados(db: Db): WantedCriteria {
  const v = (db.prepare('SELECT value FROM settings WHERE key = ?').get(CLAVE_CRITERIOS) as { value: string } | undefined)?.value
  let guardado: Partial<WantedCriteria> = {}
  try { guardado = JSON.parse(v ?? '{}') as Partial<WantedCriteria> } catch { /* roto: las de fábrica */ }
  return { ...DEFAULT_CRITERIA, ...guardado, desde: notaDesde(db) }
}

export interface TemaPorMejorar { id: number; rel: string; artist: string | null; title: string | null; duration: number | null; grade: string | null }

/**
 * Los temas que tenés y conviene conseguir mejor: los mismos que muestra «Mejorar calidad» (los que entran por las casillas y los
 * que ya tienen un estado: pendiente, pedido o llegó), sin los que marcaste "Ignorar" ni los que ya se reemplazaron. Los sets y
 * enganchados no se consiguen "en mejor calidad".
 */
export function temasPorMejorar(db: Db, c: WantedCriteria = criteriosGuardados(db)): TemaPorMejorar[] {
  const estado = new Map((db.prepare('SELECT file_id AS id, status FROM wanted WHERE file_id IS NOT NULL').all() as { id: number; status: string }[]).map((r) => [r.id, r.status]))
  const fuera = (id: number) => { const e = estado.get(id); return e === 'ignorar' || e === 'reemplazado' }
  const filas = db.prepare(
    `SELECT f.id, f.rel_path AS rel, f.artist, f.title, f.duration, f.ext, a.grade, a.flags FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar') ORDER BY a.grade DESC, f.rel_path`,
  ).all() as unknown as (TemaPorMejorar & { ext: string; flags: string | null })[]
  return filas.filter((r) => !fuera(r.id) && (razones(r, c).length || estado.has(r.id)) && !setReason(r.rel, r.duration, r))
    .map(({ id, rel, artist, title, duration, grade }) => ({ id, rel, artist, title, duration, grade }))
}
