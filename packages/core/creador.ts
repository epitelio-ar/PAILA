// El modo creador: lo que es solo para quien hace PAILA (el autor, 06/12: "solo para mí… mejor una contraseña maestra"). Se prende
// una vez por compu escribiendo la clave en Configuración → Si algo anda mal; en el código queda solo su huella (scrypt), así que
// aunque el código sea público la clave no se puede leer. Con el modo prendido aparecen Opinar (PAILA), Anotar (NAPIA) y el registro
// de tropiezos (core/tropiezos.ts). A cualquier otra persona no le aparece nada ni se le crea ningún archivo.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const SAL = 'paila-creador-4e4c7a08d11ccbf7'
const HUELLA = '4d71b78fa4f348e5cad8a7a9d075f4fbdd9c52c3879ef9f4265db611c1a2603c'
/** El archivo que dice que en esta compu el modo está prendido (en la carpeta de datos de PAILA, o de NAPIA sin PAILA). */
export const ARCHIVO_CREADOR = 'creador.json'

/** La huella de una clave: sin importar mayúsculas ni espacios de más. */
export const huellaDe = (clave: string) =>
  crypto.scryptSync(clave.normalize('NFC').trim().toLowerCase(), SAL, 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 }).toString('hex')

/** ¿Es la clave del creador? */
export const esLaClave = (clave: string, huella = HUELLA) => !!clave.trim() && crypto.timingSafeEqual(Buffer.from(huellaDe(clave)), Buffer.from(huella))

/** ¿Está prendido en esta compu? (lo dice el archivo con la huella de hoy: si la clave cambia, hay que volver a escribirla) */
export function creadorActivo(carpeta: string, huella = HUELLA): boolean {
  try { return (JSON.parse(fs.readFileSync(path.join(carpeta, ARCHIVO_CREADOR), 'utf8')) as { huella?: string }).huella === huella } catch { return false }
}

/** Prende el modo si la clave es la correcta. false: no era (no se crea nada). */
export function prenderCreador(carpeta: string, clave: string, huella = HUELLA, ahora = new Date()): boolean {
  if (!esLaClave(clave, huella)) return false
  fs.mkdirSync(carpeta, { recursive: true })
  fs.writeFileSync(path.join(carpeta, ARCHIVO_CREADOR), JSON.stringify({ huella, desde: ahora.toISOString() }))
  return true
}

/** Lo apaga en esta compu (las notas y los tropiezos que ya hay quedan). */
export function apagarCreador(carpeta: string) { fs.rmSync(path.join(carpeta, ARCHIVO_CREADOR), { force: true }) }
