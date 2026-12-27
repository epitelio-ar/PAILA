// Por qué conviene conseguir un tema en mejor calidad (el autor, 09/12): la nota mala según "Cuenta como mala desde"
// (core/nota-desde.ts), un falso sin pérdida, un inflado y, si tildaste esas casillas, lo que Rekordbox no lee o lo que
// puede venir de un MP3. Lo usan la lista «Mejorar calidad» (core/wanted.ts) y el estado de la colección
// (core/estado-grupos.ts → el botón del Inicio): así cuentan lo mismo. Tests: tests/mejorar-calidad.test.ts.
import { visible, type Db } from './db'
import { RB_UNSUPPORTED } from './rekordbox'
import { setReason } from '@paila/shared/sets'
import { notaDesde } from './nota-desde'
import { esMala, NOTA_DESDE_FABRICA } from '@paila/shared/nota-mala'
import { MARCAS_FALSO } from '@paila/shared/trackinfo'
import { siguePorMejorar, type WantedCriteria, type WantedReason, type WantedStatus } from '@paila/shared/types'
import { leerAjuste } from './datos/ajustes'

const FAKE_FLAGS: readonly string[] = MARCAS_FALSO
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
  const v = leerAjuste(db, CLAVE_CRITERIOS)
  let guardado: Partial<WantedCriteria> = {}
  try { guardado = JSON.parse(v ?? '{}') as Partial<WantedCriteria> } catch { /* roto: las de fábrica */ }
  return { ...DEFAULT_CRITERIA, ...guardado, desde: notaDesde(db) }
}

const CUALQUIERA: WantedCriteria = { desde: 'B', fakes: true, rekordbox: true, mp3like: true }
/** ¿Hoy está bien, mires lo que mires? (Sin analizar no se sabe: no.) Que no entre por las casillas elegidas no alcanza: eso no es que mejoró. */
const estaBien = (r: { grade: string | null; flags: string | null; ext: string }) => !!r.grade && !razones(r, CUALQUIERA).length
/** La persona puso a mano como pendiente (o pedido) un tema que hoy suena bien: lo quiere igual. Queda sin motivo y no sale solo de la lista. */
export function buscarIgual(db: Db, id: number) {
  const r = db.prepare('SELECT f.ext, a.grade, a.flags FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(id) as { ext: string; grade: string | null; flags: string | null } | undefined
  if (r && estaBien(r)) db.prepare("UPDATE wanted SET reason = '' WHERE file_id = ?").run(id)
}

const SIGUE_MAL = new Set(['D', 'F'])
/** Lo guardado de un tema tuyo. `cambiado`: entró una copia nueva por un reemplazo de PAILA; `deshecho`: ese reemplazo se deshizo. */
export interface Guardado { status: WantedStatus; reason: string; cambiado: boolean; deshecho: boolean }

/**
 * El estado de un tema tuyo HOY, para la lista «Mejorar calidad» y para todo lo que cuenta lo que suena mal (E206): el guardado, salvo
 * que se haya deshecho su reemplazo (hay que conseguirlo de nuevo), que lo hayas dejado como está en el Inicio (no se busca), o que
 * entró por sonar mal y hoy suena bien, porque lo cambiaste por otro camino: ya está, no se vuelve a pedir. Uno ya cambiado cuya copia
 * nueva también quedó en D o peor vuelve a la lista (el autor, 23/12); si quedó en B, no.
 */
export function estadoDeHoy(r: { grade: string | null; flags: string | null; ext: string }, s: Guardado | null, dejado: boolean): WantedStatus {
  const e = !s ? 'pendiente' : s.status === 'reemplazado' && (s.deshecho || (s.cambiado && SIGUE_MAL.has(r.grade ?? ''))) ? 'pedido' : s.status
  if (!siguePorMejorar(e)) return e
  if (dejado) return 'ignorar'
  return s?.reason && estaBien(r) ? 'reemplazado' : e
}

/** Los temas a los que se les mira la calidad (con `mas` columnas): de acá salen la cuenta del Inicio y la lista de Sonido y «Mejorar calidad». Los sets los saca cada una. */
export function temasMejorables<R>(db: Db, mas = ''): (R & { rel: string; duration: number | null })[] {
  return db.prepare(
    `SELECT f.id, f.rel_path AS rel, f.artist, f.title, f.duration, f.ext, a.grade, a.flags${mas && `, ${mas}`} FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar') ORDER BY a.grade DESC, f.rel_path`,
  ).all() as unknown as (R & { rel: string; duration: number | null })[]
}

export interface TemaPorMejorar { id: number; rel: string; artist: string | null; title: string | null; duration: number | null; grade: string | null }

/**
 * Los temas que tenés y conviene conseguir mejor: los que «Mejorar calidad» muestra «por mejorar» y Sonido cuenta en «Suenan mal»
 * (pendientes y pedidos, `estadoDeHoy`). Ni los que ya llegaron o se reemplazaron, ni los que marcaste "Ignorar". Los que dejaste
 * como están no salen de acá: el estado los muestra aparte (estado-grupos.ts). Los sets no se consiguen "en mejor calidad".
 */
export function temasPorMejorar(db: Db, c: WantedCriteria = criteriosGuardados(db)): TemaPorMejorar[] {
  const guardado = new Map((db.prepare(
    `SELECT w.file_id AS id, w.status, w.reason, w.replacement_id IS NOT NULL AS cambiado, r.undone_at IS NOT NULL AS deshecho FROM wanted w LEFT JOIN replacements r ON r.id = w.replacement_id WHERE w.file_id IS NOT NULL`,
  ).all() as { id: number; status: WantedStatus; reason: string; cambiado: number; deshecho: number }[]).map((r) => [r.id, { ...r, cambiado: !!r.cambiado, deshecho: !!r.deshecho }]))
  const filas = temasMejorables<TemaPorMejorar & { ext: string; flags: string | null }>(db)
  return filas.filter((r) => (guardado.has(r.id) || razones(r, c).length) && siguePorMejorar(estadoDeHoy(r, guardado.get(r.id) ?? null, false)) && !setReason(r.rel, r.duration, r))
    .map(({ id, rel, artist, title, duration, grade }) => ({ id, rel, artist, title, duration, grade }))
}
