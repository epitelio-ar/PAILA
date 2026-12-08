// Ayudas del inspector de un tema (core/inspector.ts): consultas que toleran una base más vieja y cómo se muestra un valor.
import type { InspectRow } from '@paila/shared/types'
import type { Db } from './db'
import { fechaHora, num } from '@paila/shared/idioma'

export type Rec = Record<string, unknown>
/** Filas de una consulta; si falta una tabla (una base de una versión anterior), no hay filas. */
export const rowsOf = (db: Db, sql: string, ...p: (string | number)[]): Rec[] => {
  try { return db.prepare(sql).all(...p) as Rec[] } catch { return [] }
}
export const oneOf = (db: Db, sql: string, ...p: (string | number)[]): Rec | undefined => rowsOf(db, sql, ...p)[0]

export const dash = '—'
/** Una fecha guardada como texto ISO ("2026-10-24T17:26:52.000Z"): se muestra como fecha y hora de acá. */
const ISO = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/
/** Cómo se lee un valor: números con la coma de acá (hasta 3 decimales) y fechas como fecha y hora, no "2026-10-24T17:26:52Z" (el autor, 04/12: "una chotada básica"). */
export const show = (v: unknown): string => (v == null || v === '' ? dash
  : typeof v === 'number' ? num(Math.round(v * 1000) / 1000)
  : typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v)) ? fechaHora(v) : String(v))
export const row = (label: string, v: unknown): InspectRow => ({ label, value: show(v) })
export const json = (v: unknown): unknown[] => { try { return v ? (JSON.parse(String(v)) as unknown[]) : [] } catch { return [] } }
