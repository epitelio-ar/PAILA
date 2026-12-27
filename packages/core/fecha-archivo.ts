// La fecha de modificación de un archivo, como PAILA la guarda y la compara. Es el único lugar que la toma del disco (`mtimeMs`)
// y el único que dice «es la misma versión del archivo» (mismo tamaño y misma fecha), en código y en SQL.
//   · Se GUARDA en milisegundos enteros (`fechaDeStat`).
//   · Se COMPARA con menos de 1 ms de margen (`mismaFecha`, `deEstaVersion`), nunca por igualdad.
// Por qué: NTFS y APFS guardan fracciones de milisegundo; el escaneo las redondeaba y Aplicar, Deshacer y las huellas no, y al
// compararlas por igualdad cada cambio de tags terminaba en volver a leer y analizar el tema (26/12). Las bases que ya existen
// tienen fechas de las dos formas, y una PAILA anterior que abra la base las vuelve a escribir con decimales: por eso el margen
// (la misma fecha redonda y sin redondear difieren en 0,5 ms como mucho) y no una migración, que además dejaría la base cerrada
// para la versión anterior. Un cambio de verdad mueve la fecha bastante más que 1 ms, hasta en FAT (2 s) y exFAT (10 ms).
// Lo vigila tests/estilo-fecha.test.ts: afuera de acá no se escribe `mtimeMs` ni se compara una fecha guardada a mano.
// Otra cosa son las tolerancias de «¿lo tocaron desde que lo propuse?» (2 s en core/propuestas.ts, core/archives.ts y
// core/ops/checks.ts): comparan con margen ancho a propósito (una copia a FAT corre la fecha) y siguen como están.
import fs from 'node:fs'

/** Una versión de un archivo: si cambia el tamaño o la fecha, es otra. */
export interface Version { size: number; mtime: number }
/** Un archivo ya mirado con `fs.stat`. */
export type Mirado = { size: number; mtimeMs: number }

/** La fecha de un archivo ya mirado (`fs.stat`), en milisegundos enteros: así se guarda. */
export const fechaDeStat = (st: { mtimeMs: number }): number => Math.round(st.mtimeMs)

/** Tamaño y fecha de un archivo ya mirado. */
export const versionDeStat = (st: Mirado): Version => ({ size: st.size, mtime: fechaDeStat(st) })

/** Tamaño y fecha de un archivo del disco. null: no está o no se puede mirar. */
export function versionDe(file: string): Version | null {
  try { return versionDeStat(fs.statSync(file)) } catch { return null }
}

/** ¿Dos fechas guardadas (o una guardada y una recién tomada) son la misma? */
export const mismaFecha = (a: number, b: number): boolean => Math.abs(a - b) < 1

/** ¿Es la misma versión del archivo? Mismo tamaño y misma fecha. Lo anotado puede no estar o estar a medias: no. */
export const mismaVersion = (a: { size: number | null; mtime: number | null } | null | undefined, b: Version | null | undefined): boolean =>
  !!a && !!b && a.size === b.size && a.mtime != null && mismaFecha(a.mtime, b.mtime)

/** ¿El archivo ya mirado sigue como lo anotado? */
export const sigueIgual = (st: Mirado, anotado: { size: number | null; mtime: number | null } | null | undefined): boolean => mismaVersion(anotado, versionDeStat(st))

/** Una versión en un texto, para usar de clave (`tamaño|fecha`). */
export const firma = (st: Mirado): string => `${st.size}|${fechaDeStat(st)}`

/** En SQL: ¿las dos fechas (columnas o `?`) son la misma? */
export const mismaFechaSql = (a: string, b: string): string => `ABS(${a} - ${b}) < 1`

/**
 * En SQL: lo guardado en `x` (con sus columnas `<pre>size` y `<pre>mtime`) se hizo con la versión que el tema `f` tiene hoy.
 * `deEstaVersion('a', 'f', 'src_')` = el análisis `a` es del archivo como está; `deEstaVersion('d', 'f')` = lo leído en `file_djtag d`.
 * Lo contrario, con una tabla que puede no tener fila: `x.file_id IS NULL OR NOT deEstaVersion(…)`.
 */
export const deEstaVersion = (x: string, f: string, pre = ''): string => `(${x}.${pre}size = ${f}.size AND ${mismaFechaSql(`${x}.${pre}mtime`, `${f}.mtime`)})`

/** Una versión guardada o recién tomada, en un texto: dos con la misma clave son la misma versión (`mismaVersion`). */
export const claveDeVersion = (v: Version): string => `${v.size}|${Math.round(v.mtime)}`
