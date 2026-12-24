// Para los tests de los datos de NAPIA: hace de cuenta que otro programa (el antivirus, una copia de respaldo) tiene tomado un archivo.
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
