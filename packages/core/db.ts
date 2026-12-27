// Base de datos de PAILA (SQLite integrado en Node, sin módulos nativos).
import fs from 'node:fs'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import { MIGRATIONS } from './migrations'
import { backupAntesDeActualizar } from './backup'
import { textos } from '@paila/shared/idioma'
import { deEstaVersion } from './fecha-archivo'

/** El aviso de una base de una PAILA más nueva (revisión del 13/12, M3). */
export const TB = textos({
  masNueva: {
    es: (v: number, conoce: number) => `Esta base es de una PAILA más nueva (versión ${v} de la base; esta PAILA conoce hasta la ${conoce}). Se abre solo para mirar: no se escribe nada en la base ni se toca ningún archivo. Instalá la última PAILA para seguir usándola.`,
    en: (v: number, conoce: number) => `This database is from a newer PAILA (database version ${v}; this PAILA knows up to ${conoce}). It opens just for looking: nothing is written to the database and no file is touched. Install the latest PAILA to keep using it.`,
  },
})

export type Db = DatabaseSync

const col = (alias: string | undefined, c: string) => (alias ? `${alias}.${c}` : c)

/**
 * Condición SQL de "tema visible": no está en la papelera, no desapareció del disco y no está en una carpeta sacada o
 * excluida. `visible('f')` = con el alias de la tabla. Todo estado nuevo que oculte temas se agrega acá, una sola vez.
 */
export const visible = (alias?: string) =>
  `${col(alias, 'trashed_at')} IS NULL AND ${col(alias, 'missing_at')} IS NULL AND ${col(alias, 'excluded_at')} IS NULL`

/**
 * ¿Sigue en PAILA? Lo de una carpeta que sacaste de PAILA (`roots.removed_at`) ya no se toca: deshacer lo deja como está y el
 * Historial lo dice (core/history-files.ts). `enPaila('m.root_id')` para una carpeta; `temaEnPaila('t.file_id')` para un tema.
 */
export const enPaila = (rootCol: string) => `NOT EXISTS (SELECT 1 FROM roots q WHERE q.id = ${rootCol} AND q.removed_at IS NOT NULL)`
export const temaEnPaila = (fileCol: string) => `NOT EXISTS (SELECT 1 FROM files fq JOIN roots q ON q.id = fq.root_id WHERE fq.id = ${fileCol} AND q.removed_at IS NOT NULL)`

/**
 * ¿La huella del sonido guardada (`analysis.audio_md5`) sigue valiendo para el archivo como está hoy? Solo si el tamaño y la
 * fecha son los mismos que cuando se sacó. `huellaVigente('a', 'f')` = analysis `a` del tema `f`.
 */
export const huellaVigente = (a: string, f: string) => deEstaVersion(a, f, 'audio_')

/** ¿Los dos temas son la misma grabación? Solo si los dos tienen la huella del sonido vigente y es la misma. Sin huella, no se sabe: no. */
export function mismaGrabacion(db: Db, id: number, otro: number): boolean {
  return !!db.prepare(
    `SELECT 1 FROM files t JOIN analysis a ON a.file_id = t.id, files x JOIN analysis o ON o.file_id = x.id
     WHERE t.id = ? AND x.id = ? AND a.audio_md5 IS NOT NULL AND a.audio_md5 = o.audio_md5 AND ${huellaVigente('a', 't')} AND ${huellaVigente('o', 'x')}`,
  ).get(id, otro)
}

/**
 * Como `visible`, pero con los desaparecidos: la tabla los muestra marcados, las playlists los conservan y el escaneo los
 * reconecta si vuelven a aparecer.
 */
export const listed = (alias?: string) => `${col(alias, 'trashed_at')} IS NULL AND ${col(alias, 'excluded_at')} IS NULL`

/** Cuántas consultas preparadas distintas se guardan por base (las que se usan menos se sueltan primero). */
const PREPARED_CACHE = 500

/**
 * Las consultas preparadas se reusan: preparar cuesta más que correr una consulta chica, y muchas se corren una vez por tema
 * (dentro de bucles). Ninguna se usa con `iterate()` ni con opciones propias, así que compartirlas es seguro.
 */
function reusePrepared(db: DatabaseSync) {
  const prepare = db.prepare.bind(db)
  const cache = new Map<string, StatementSync>()
  db.prepare = ((sql: string) => {
    let st = cache.get(sql)
    if (st) { cache.delete(sql); cache.set(sql, st); return st }
    st = prepare(sql)
    cache.set(sql, st)
    if (cache.size > PREPARED_CACHE) cache.delete(cache.keys().next().value!)
    return st
  }) as DatabaseSync['prepare']
}

const masNuevas = new WeakMap<Db, { version: number; conoce: number }>()
/**
 * ¿La base es de una PAILA más nueva que esta? Entonces `openDb` la abrió solo para leer (SQLite no deja escribir nada) y esto dice
 * de qué versión es. null: es de esta PAILA o de una más vieja (que se pone al día).
 */
export const baseMasNueva = (db: Db) => masNuevas.get(db) ?? null

const versionDe = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version

export function openDb(file: string, o: { respaldos?: string } = {}): Db {
  // Primero se mira la versión sin poder escribir: una base de una PAILA más nueva no se toca (ni el modo WAL, ni las migraciones,
  // ni el cierre, que en WAL también escribe). Antes la abría callada y seguía (revisión del 13/12, M3).
  if (file !== ':memory:' && fs.existsSync(file)) {
    const ro = new DatabaseSync(file, { readOnly: true })
    let v = 0
    try { v = versionDe(ro) } catch { /* no se pudo leer: se abre como siempre */ }
    if (v > MIGRATIONS.length) {
      reusePrepared(ro)
      ro.exec('PRAGMA query_only = ON')
      masNuevas.set(ro, { version: v, conoce: MIGRATIONS.length })
      return ro
    }
    // de una PAILA anterior: antes de ponerla al día, una copia de cómo estaba en `respaldos` (core/backup.ts); si no se puede, abre igual
    if (o.respaldos && v > 0 && v < MIGRATIONS.length) backupAntesDeActualizar(ro, file, o.respaldos)
    ro.close()
  }
  const db = new DatabaseSync(file)
  reusePrepared(db)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let v = version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v])
      db.exec(`PRAGMA user_version = ${v + 1}`)
    })
  }
  repasar(db)
  return db
}

const SE_REPITE = /^(CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS|INSERT OR IGNORE)\b/i
/** Las migraciones que se pueden volver a correr sin riesgo (solo crean tablas o índices si no están), con las tablas que crean. */
const REPASABLES = MIGRATIONS.map((m, i) => ({ i, tablas: [...m.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/gi)].map((x) => x[1]) }))
  .filter(({ i, tablas }) => tablas.length && MIGRATIONS[i].split(';').map((x) => x.trim()).filter(Boolean).every((x) => SE_REPITE.test(x)))

/**
 * Si a la base le falta una tabla de una migración que ya figura como corrida, se vuelve a correr esa (solo las que se pueden repetir).
 * Pasó el 13/12 (revisión de código, M3): dos ramas usaron el mismo número de migración y una base abierta con la equivocada quedó en
 * la versión 64 sin `pending_nota`; con la versión siguiente no se creaba nunca y Cambios pendientes fallaba con «no such table».
 */
function repasar(db: Db) {
  const hay = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name))
  for (const { i, tablas } of REPASABLES) if (tablas.some((t) => !hay.has(t))) transaction(db, () => db.exec(MIGRATIONS[i]))
}

const depth = new WeakMap<Db, number>()

/** ¿Hay una transacción abierta (de transaction())? */
export const inTransaction = (db: Db) => (depth.get(db) ?? 0) > 0

/** Corre `fn` en una transacción. Si ya hay una abierta (una dentro de otra), se suma a esa: todo o nada. */
export function transaction<T>(db: Db, fn: () => T): T {
  const d = depth.get(db) ?? 0
  if (d > 0) {
    depth.set(db, d + 1)
    try { return fn() } finally { depth.set(db, d) }
  }
  db.exec('BEGIN')
  depth.set(db, 1)
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  } finally { depth.set(db, 0) }
}

/**
 * Como `db.prepare(sql).all(...params)`, pero cada fila es un objeto común. Los de node:sqlite no tienen forma fija para el
 * motor de JavaScript: con 100.000 temas, copiarlos (`{ ...r }`) es ~30 veces más lento y leerles un campo, ~15 veces
 * (medido el 23/10). Para las consultas grandes que después se recorren mucho (Arreglar nombres, Duplicados). Mismos campos,
 * en el mismo orden; leerlas así cuesta lo mismo que de la otra forma.
 */
export function allRows<T>(db: Db, sql: string, ...params: SQLInputValue[]): T[] {
  const st = db.prepare(sql)
  // la consulta preparada se comparte (reusePrepared): se vuelve a dejar como estaba
  st.setReturnArrays(true)
  let rows: unknown[][]
  try { rows = st.all(...params) as unknown as unknown[][] } finally { st.setReturnArrays(false) }
  const names = st.columns().map((c) => c.name)
  return rows.map((a) => {
    const o: Record<string, unknown> = {}
    for (let i = 0; i < names.length; i++) o[names[i]] = a[i]
    return o as T
  })
}
