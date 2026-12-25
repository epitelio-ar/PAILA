// Para los tests de los datos de NAPIA: hace de cuenta que otro programa (el antivirus, una copia de respaldo) tiene tomado un archivo.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { vi } from 'vitest'

/** Leer los archivos que diga `cual` falla con EBUSY hasta llamar a lo que devuelve. */
export function tomar(cual: (archivo: string) => boolean): () => void {
  const leer = fs.readFileSync
  const espia = vi.spyOn(fs, 'readFileSync').mockImplementation(((a: string, ...x: never[]) => {
    if (typeof a === 'string' && cual(a)) throw Object.assign(new Error(`EBUSY: resource busy or locked, open '${a}'`), { code: 'EBUSY' })
    return leer(a, ...x)
  }) as never)
  return () => espia.mockRestore()
}

/**
 * En Mac, un archivo que se deja leer pero no mover, cambiar ni borrar (la marca «bloqueado» del Finder): lo mismo que en Windows cuando lo
 * tiene abierto otro programa. En Mac abrirlo no alcanza: se puede mover igual. Hasta llamar a lo que devuelve.
 */
export function bloquearEnMac(archivo: string): () => void {
  execFileSync('chflags', ['uchg', archivo])
  return () => { if (fs.existsSync(archivo)) execFileSync('chflags', ['nouchg', archivo]) }
}

/** Lo mismo al guardar: poner en su lugar los archivos que diga `cual` falla con EPERM (así contesta Windows) hasta llamar a lo que devuelve. */
export function tomarAlGuardar(cual: (archivo: string) => boolean): () => void {
  const mover = fs.renameSync
  const espia = vi.spyOn(fs, 'renameSync').mockImplementation(((de: string, a: string) => {
    if (typeof a === 'string' && cual(a)) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${de}' -> '${a}'`), { code: 'EPERM' })
    return mover(de, a)
  }) as never)
  return () => espia.mockRestore()
}
