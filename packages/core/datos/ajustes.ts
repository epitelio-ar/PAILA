// Los ajustes guardados (tabla `settings`: una clave y un texto). Es el único archivo que consulta esa tabla
// (lo controla tests/estilo.test.ts): leer, saber si está, guardar, borrar y traer varios por el comienzo de la clave.
// Para los que guardan JSON: `leerAjusteJson` dice si falta, si está bien o si vino roto, en vez de devolver vacío como si
// nada. El roto se anota (core/fallas.ts) y lo que había queda aparte en `<clave>.roto`, así el próximo guardado no lo pierde.
// Y lo mismo para los datos que viven en un archivo (los de NAPIA): leer dice si falta, está bien, roto o tomado por otro programa, y
// `modificarArchivo` no pisa nunca lo que no pudo leer (E211). Quien los usa: archivo-cuidado.ts, que además pone a esperar lo nuevo.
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

// ---- lo mismo, para lo que vive en un archivo ----

/** Leer un archivo contesta cuatro cosas: no está, está bien, no se entiende, o está y no se dejó abrir (y eso puede ser por un momento). */
export type ArchivoLeido<T> = { estado: 'falta' } | { estado: 'ok'; valor: T } | { estado: 'roto'; error: unknown } | { estado: 'tomado'; error: unknown }

/** El texto de un archivo. Con ceros (un corte de luz a mitad de guardar) o vacío, está roto. Leer nunca escribe nada. */
export function leerArchivo(archivo: string): ArchivoLeido<string> {
  let texto: string
  try { texto = fs.readFileSync(archivo, 'utf8') } catch (e) { return (e as NodeJS.ErrnoException).code === 'ENOENT' ? { estado: 'falta' } : { estado: 'tomado', error: e } }
  return !texto.trim() || texto.includes('\0') ? { estado: 'roto', error: new Error('está vacío o con ceros') } : { estado: 'ok', valor: texto }
}

/** Lo mismo, en JSON. `valido`: además de leerse, tiene que ser esto (un objeto, una lista). */
export function leerArchivoJson<T>(archivo: string, valido?: (v: unknown) => boolean): ArchivoLeido<T> {
  const r = leerArchivo(archivo)
  if (r.estado !== 'ok') return r
  const { error, ...j } = interpretar<T>(r.valor, valido)
  return j.estado === 'ok' ? j : { estado: 'roto', error }
}

const RESPIRO = new Int32Array(new SharedArrayBuffer(4))
/** Renombra; si en ese instante lo tiene otro programa (el antivirus, una copia de respaldo), prueba dos veces más, 40 ms después. */
function renombrar(de: string, a: string) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(de, a); return } catch (e) {
      if (i === 2 || !['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      Atomics.wait(RESPIRO, 0, 0, 40)
    }
  }
}

/** Guarda entero o nada: al lado, asegurado en el disco (un corte de luz no lo deja con ceros), y recién ahí en su lugar. */
export function escribirArchivo(archivo: string, texto: string): void {
  const tmp = `${archivo}.tmp`
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  try {
    const fd = fs.openSync(tmp, 'w')
    try { fs.writeFileSync(fd, texto); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    renombrar(tmp, archivo)
  } catch (e) { try { fs.rmSync(tmp, { force: true }) } catch { /* también tomado: el próximo guardado lo pisa */ } throw e }
}

/** Deja aparte, entero y con la fecha, un archivo que no se entiende (`x.json.roto-2026-12-23T20-15-00-000Z`). Devuelve dónde quedó. */
export function apartarArchivo(archivo: string): string {
  const aparte = `${archivo}.roto-${new Date().toISOString().replace(/[:.]/g, '-')}`
  renombrar(archivo, aparte)
  return aparte
}

export interface Modificado<T> { estado: 'guardado' | 'igual' | 'tomado'; valor?: T; aparte?: string; error?: unknown }
/**
 * Cambia un archivo de datos en JSON: lee, cambia y guarda, de una vez. **Si no se dejó leer, no escribe** ('tomado'; quien llama
 * decide qué hacer con lo nuevo: archivo-cuidado.ts lo pone a esperar). Si no se entiende, primero lo deja aparte con la fecha.
 * `fn` recibe null si no había nada que leer; si devuelve lo mismo que recibió, no se escribe.
 */
export function modificarArchivo<T>(archivo: string, fn: (antes: T | null) => T | null, valido?: (v: unknown) => boolean): Modificado<T> {
  const r = leerArchivoJson<T>(archivo, valido)
  if (r.estado === 'tomado') return { estado: 'tomado', error: r.error }
  const antes = r.estado === 'ok' ? r.valor : null, valor = fn(antes)
  if (valor === antes || valor === null) return { estado: 'igual', ...(antes !== null ? { valor: antes } : {}) }
  let aparte: string | undefined
  try {
    if (r.estado === 'roto') aparte = apartarArchivo(archivo)
    escribirArchivo(archivo, JSON.stringify(valor))
  } catch (error) { return { estado: 'tomado', error, ...(aparte ? { aparte } : {}) } }
  return { estado: 'guardado', valor, ...(aparte ? { aparte } : {}) }
}
