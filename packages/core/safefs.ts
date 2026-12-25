// Mover archivos sin pisar nunca nada. En Windows, fs.renameSync reemplaza EN SILENCIO lo que haya en el destino:
// todo lo que PAILA mueve a la papelera (o saca de ella) pasa por acá. Y mover a OTRO disco (ahí no hay renombre: se copia y se
// saca el original) también: `moverSeguro` y `moverCarpetaSegura` comparan la copia con el original byte a byte antes de sacarlo.
// Son el único lugar que lo hace (el motor, los respaldos y NAPIA los llaman): lo cuida tests/estilo-archivos.test.ts.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { textos } from '@paila/shared/idioma'
import { anotarFalla } from './fallas'

const T = textos({
  archivoPorCarpeta: { es: (d: string) => `Tiene que ir a la carpeta ${d}, pero ahí hay un archivo con ese nombre: PAILA no lo toca`, en: (d: string) => `It should go to the folder ${d}, but there's a file with that name there: PAILA leaves it alone` },
  ocupado: { es: (to: string) => `Ya hay un archivo en ${to}: PAILA no lo pisa`, en: (to: string) => `There's already a file at ${to}: PAILA won't overwrite it` },
  copiaDistinta: {
    es: (n: string) => `La copia de "${n}" en el otro disco no quedó igual al original: se sacó la copia y el original quedó donde estaba`,
    en: (n: string) => `The copy of "${n}" on the other disk didn't come out the same as the original: the copy was removed and the original stayed where it was`,
  },
})

/** Crea la carpeta de `to`. Si en el camino hay un archivo con el nombre de una carpeta, lo dice en palabras. */
function carpetaPara(to: string) {
  try { fs.mkdirSync(path.dirname(to), { recursive: true }) } catch (e) {
    if (!['EEXIST', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
    let d = path.dirname(to)
    while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d)
    throw new Error(T.archivoPorCarpeta(d))
  }
}

/** Mueve `from` a `to` creando las carpetas que falten. Si en `to` ya hay algo, no mueve y avisa. */
export function moveNoClobber(from: string, to: string) {
  // mismo archivo con otras mayúsculas (Windows no distingue): no es pisar nada
  if (fs.existsSync(to) && path.resolve(from).toLowerCase() !== path.resolve(to).toLowerCase()) {
    throw new Error(T.ocupado(to))
  }
  carpetaPara(to)
  fs.renameSync(from, to)
}

/**
 * Saca un archivo (o carpeta) de trabajo de PAILA. Si no se deja (un programa colgado lo tiene tomado), lo anota y devuelve false en vez
 * de tirar: se llama cuando algo ya falló, y el motivo que importa es ese. Quien llama deja algo que lo saque después. `insistir`: cuántas
 * veces más, para lo recién escrito que el antivirus tiene un instante. Lo cuida tests/temporales.test.ts.
 */
export function sacarTemporal(p: string, donde: string, insistir = 0): boolean {
  try { fs.rmSync(p, { recursive: true, force: true, maxRetries: insistir }); return true } catch (e) { anotarFalla(`${donde}: sacar un archivo a medio hacer`, e); return false }
}

/** ¿Falló porque otro programa lo tiene tomado? (Windows no lo deja mover, cambiar ni borrar.) Se arregla solo cuando lo suelta. */
export const estaTomado = (e: unknown) => ['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException)?.code ?? '')

/**
 * ¿Windows dejaría mover este archivo ahora? Se lo renombra a su mismo nombre, que no cambia nada, ni la fecha (medido el 24/12): si otro
 * programa lo tiene abierto da EBUSY, y si no hay permiso, EPERM. Abrirlo no alcanza: muchos programas dejan leer pero no mover. Solo después de
 * que algo falló, para saber por qué o si ya se soltó (causas.ts, reintento.ts). Va con el nombre tal como está en el disco: con otras mayúsculas
 * Windows sí lo cambiaría. Una carpeta está tomada si algo de adentro lo está; un enlace no se prueba ('no').
 */
export function pruebaMover(p: string): 'libre' | 'tomado' | 'no' {
  try {
    if (fs.lstatSync(p).isSymbolicLink()) return 'no'
    const como = path.join(path.dirname(p), path.basename(fs.realpathSync.native(p)))
    fs.renameSync(como, como)
    return 'libre'
  } catch (e) { return (e as NodeJS.ErrnoException).code === 'EBUSY' ? 'tomado' : 'no' }
}

/**
 * Nombre de carpeta único para una tanda de la papelera: fecha y hora + qué fue + 4 letras al azar
 * ("2026-10-20_01-15-07_tanda-3_k9x2"). Antes se numeraban 1, 2, 3… según la base: con otra base (la portable y la
 * instalada en el mismo disco, o reinstalar) los números se repetían y un archivo podía caer encima de otro.
 */
export function trashBatch(what: string): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`
  return `${stamp}_${what}_${crypto.randomBytes(3).toString('base64url').slice(0, 4).toLowerCase()}`
}

const TRAMO = 4 * 1024 * 1024

/**
 * ¿Los dos archivos tienen exactamente los mismos bytes? Se leen de a 4 MB y se comparan; corta en la primera diferencia. Es más
 * rápido que sacar dos huellas (no hay cuenta que hacer) e igual de seguro: mira todos los bytes (medido el 12/12/2026,
 * docs/pruebas/2026-12-12-mover-entre-discos.md).
 */
export function mismoContenido(a: string, b: string): boolean {
  if (fs.statSync(a).size !== fs.statSync(b).size) return false
  const fa = fs.openSync(a, 'r')
  try {
    const fb = fs.openSync(b, 'r')
    try {
      const ba = Buffer.allocUnsafe(TRAMO), bb = Buffer.allocUnsafe(TRAMO)
      for (;;) {
        const na = leer(fa, ba), nb = leer(fb, bb)
        if (na !== nb || ba.compare(bb, 0, nb, 0, na) !== 0) return false
        if (!na) return true
      }
    } finally { fs.closeSync(fb) }
  } finally { fs.closeSync(fa) }
}

/** Llena el tramo (una lectura puede devolver menos de lo pedido sin haber llegado al final). */
function leer(fd: number, buf: Buffer): number {
  let n = 0
  for (let r = -1; r !== 0 && n < buf.length; n += r) r = fs.readSync(fd, buf, n, buf.length - n, null)
  return n
}

/**
 * Copia un archivo a otro disco sin pisar nada, la deja escrita en el disco (no en la memoria de Windows) y la compara con el
 * original byte a byte. Si no quedó igual, saca la copia y avisa: el original no se tocó.
 */
function copiarIgual(from: string, to: string) {
  fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL)
  let igual = false
  try {
    const fd = fs.openSync(to, 'r+')
    try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    igual = mismoContenido(from, to)
  } finally { if (!igual) sacarTemporal(to, 'copiar a otro disco') }
  if (!igual) throw new Error(T.copiaDistinta(path.basename(from)))
  try { const st = fs.statSync(from); fs.utimesSync(to, st.atime, st.mtime) } catch { /* la fecha es un detalle: el contenido ya está */ }
}

/**
 * Mueve un archivo sin pisar nada, también a otro disco: ahí copia, compara el contenido y recién entonces saca el original.
 * Si la copia no quedó igual, o el original no se deja sacar, la copia se saca y el original queda como estaba.
 */
export function moverSeguro(from: string, to: string) {
  try { moveNoClobber(from, to) } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
    copiarIgual(from, to)
    try { fs.rmSync(from) } catch (e2) { sacarTemporal(to, 'copiar a otro disco'); throw e2 }
  }
}

/** Lo mismo con una carpeta entera (los respaldos que van a la papelera o vuelven): cada archivo de la copia, byte a byte. */
export function moverCarpetaSegura(from: string, to: string) {
  if (fs.existsSync(to)) throw new Error(T.ocupado(to))
  fs.mkdirSync(path.dirname(to), { recursive: true })
  try { fs.renameSync(from, to); return } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e }
  let igual = false
  try {
    fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true })
    const lista = (d: string) => (fs.readdirSync(d, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(d, f)).isFile()).sort()
    const a = lista(from), b = lista(to)
    igual = a.length === b.length && a.every((f, i) => f === b[i] && mismoContenido(path.join(from, f), path.join(to, f)))
  } finally { if (!igual) sacarTemporal(to, 'copiar a otro disco') }
  if (!igual) throw new Error(T.copiaDistinta(path.basename(from)))
  fs.rmSync(from, { recursive: true, force: true })
}
