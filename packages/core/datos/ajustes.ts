// Los ajustes guardados (tabla `settings`: una clave y un texto). Es el único archivo que consulta esa tabla
// (lo controla tests/estilo.test.ts): leer, saber si está, guardar, borrar y traer varios por el comienzo de la clave.
// Para los que guardan JSON: `leerAjusteJson` dice si falta, si está bien o si vino roto, en vez de devolver vacío como si
// nada. El roto se anota (core/fallas.ts) y lo que había queda aparte en `<clave>.roto`, así el próximo guardado no lo pierde.
// `leerArchivoJson` y `guardarArchivoJson` hacen lo mismo con un ajuste que vive en un archivo (NAPIA: napia.json).
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from '../db'
import { anotarFalla } from '../fallas'

const UPSERT = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'

/** El texto guardado en un ajuste, o `null` si no está. */
export function leerAjuste(db: Db, clave: string): string | null {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(clave) as { value: string } | undefined)?.value ?? null
}
/** Si el ajuste está guardado (aunque sea vacío). */
export const hayAjuste = (db: Db, clave: string): boolean => !!db.prepare('SELECT 1 FROM settings WHERE key = ?').get(clave)
/** Guarda el ajuste (si ya estaba, lo reemplaza). */
export function guardarAjuste(db: Db, clave: string, valor: string): void { db.prepare(UPSERT).run(clave, valor) }
/** Guarda varios de una vez (la misma consulta preparada). */
export function guardarAjustes(db: Db, pares: Iterable<{ key: string; value: string }>): void {
  const ins = db.prepare(UPSERT)
  for (const p of pares) ins.run(p.key, p.value)
}
/** Borra el ajuste (si no estaba, no pasa nada). */
export function borrarAjuste(db: Db, clave: string): void { db.prepare('DELETE FROM settings WHERE key = ?').run(clave) }

const escapar = (s: string) => s.replace(/[\\%_]/g, '\\$&')
/** Los ajustes cuya clave empieza con `comienzo` (por ejemplo `claves.`), ordenados por clave. */
export function ajustesQueEmpiezan(db: Db, comienzo: string): { key: string; value: string }[] {
  return db.prepare("SELECT key, value FROM settings WHERE key LIKE ? ESCAPE '\\' ORDER BY key").all(`${escapar(comienzo)}%`) as { key: string; value: string }[]
}
/** Borra los ajustes cuya clave empieza con `comienzo`. */
export function borrarAjustesQueEmpiezan(db: Db, comienzo: string): void {
  db.prepare("DELETE FROM settings WHERE key LIKE ? ESCAPE '\\'").run(`${escapar(comienzo)}%`)
}
/** Todos los ajustes, ordenados por clave (para el diagnóstico). */
export function todosLosAjustes(db: Db): { key: string; value: string }[] {
  return db.prepare('SELECT key, value FROM settings ORDER BY key').all() as { key: string; value: string }[]
}

// ---- ajustes en JSON ----

/** Lo que salió de leer un ajuste en JSON: no está, está bien, o está guardado pero no se pudo leer. */
export type AjusteJson<T> = { estado: 'falta' } | { estado: 'ok'; valor: T } | { estado: 'roto'; crudo: string }

/** Dónde queda lo que no se pudo leer del ajuste `clave`. */
export const claveRoto = (clave: string) => `${clave}.roto`

/** Guarda aparte el valor que no se pudo leer (una sola vez: no pisa un rescate anterior). */
function apartar(db: Db, clave: string): void {
  try {
    db.prepare('INSERT OR IGNORE INTO settings (key, value) SELECT ?, value FROM settings WHERE key = ?').run(claveRoto(clave), clave)
  } catch { /* base de solo lectura: queda la nota */ }
}

function interpretar<T>(crudo: string | null, valido?: (v: unknown) => boolean): AjusteJson<T> & { error?: unknown } {
  if (crudo == null || crudo === '') return { estado: 'falta' }
  try {
    const valor = JSON.parse(crudo) as T
    if (valido && !valido(valor)) return { estado: 'roto', crudo, error: new Error('El ajuste guardado no tiene la forma esperada') }
    return { estado: 'ok', valor }
  } catch (error) { return { estado: 'roto', crudo, error } }
}

/**
 * Lee un ajuste guardado como JSON. Si vino roto (no es JSON, o `valido` dice que no tiene la forma esperada) **no devuelve
 * vacío**: devuelve `{ estado: 'roto' }`, anota la falla con `donde` y deja lo que había en `<clave>.roto`.
 */
export function leerAjusteJson<T>(db: Db, clave: string, donde: string, valido?: (v: unknown) => boolean): AjusteJson<T> {
  const { error, ...r } = interpretar<T>(leerAjuste(db, clave), valido)
  if (r.estado === 'roto') { anotarFalla(donde, error); apartar(db, clave) }
  return r
}

/** Como `leerAjusteJson`, para quien solo necesita el valor: si falta o vino roto (ya anotado y apartado), `porDefecto`. */
export function ajusteJsonO<T>(db: Db, clave: string, donde: string, porDefecto: T, valido?: (v: unknown) => boolean): T {
  const r = leerAjusteJson<T>(db, clave, donde, valido)
  return r.estado === 'ok' ? r.valor : porDefecto
}

/**
 * Guarda un ajuste como JSON. Si lo que estaba guardado no se podía leer, primero lo deja en `<clave>.roto`: un guardado
 * nunca pisa sin copia algo que no se llegó a leer.
 */
export function guardarAjusteJson(db: Db, clave: string, valor: unknown): void {
  if (interpretar(leerAjuste(db, clave)).estado === 'roto') apartar(db, clave)
  guardarAjuste(db, clave, JSON.stringify(valor))
}

// ---- lo mismo, para un ajuste que vive en un archivo ----

/** Dónde queda la copia de un archivo de ajustes que no se pudo leer (`napia.json` → `napia.roto.json`). */
export const archivoRoto = (archivo: string) => path.join(path.dirname(archivo), `${path.basename(archivo, path.extname(archivo))}.roto${path.extname(archivo)}`)

/** Lee un archivo de ajustes en JSON: si no existe, `falta`; si no se puede leer, `roto` (anotado y copiado aparte, una sola vez). */
export function leerArchivoJson<T>(archivo: string, donde: string, valido?: (v: unknown) => boolean): AjusteJson<T> {
  let crudo: string
  try { crudo = fs.readFileSync(archivo, 'utf8') } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { estado: 'falta' }
    anotarFalla(donde, e) // está pero no se deja leer (permisos, disco): no es lo mismo que "no hay"
    return { estado: 'roto', crudo: '' }
  }
  const { error, ...r } = interpretar<T>(crudo, valido)
  if (r.estado === 'roto') {
    anotarFalla(donde, error)
    try { fs.copyFileSync(archivo, archivoRoto(archivo), fs.constants.COPYFILE_EXCL) } catch { /* ya hay un rescate anterior, o no se puede escribir */ }
  }
  return r
}

/** Guarda un archivo de ajustes en JSON; si el que estaba no se podía leer, antes lo copia aparte. */
export function guardarArchivoJson(archivo: string, valor: unknown): void {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  try {
    if (interpretar(fs.readFileSync(archivo, 'utf8')).estado === 'roto') fs.copyFileSync(archivo, archivoRoto(archivo), fs.constants.COPYFILE_EXCL)
  } catch { /* no había archivo, o ya hay un rescate */ }
  fs.writeFileSync(archivo, JSON.stringify(valor, null, 2))
}
