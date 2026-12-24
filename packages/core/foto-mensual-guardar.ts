// Guardar la foto mensual (D214; core/foto-mensual.ts): abrir una copia de la base en solo lectura y dejar la foto como JSON, un archivo
// por mes (AAAA-MM.json). Una foto que ya está no se pisa salvo que se pida. Lo usa scripts/foto-mensual.ts mientras no salgan
// versiones (el quiebre); la app podrá usar lo mismo para guardarla sola. Tests: tests/foto-mensual.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from './db'
import type { FotoMensual } from './foto-mensual'
import { discoPresente, mountOf } from './volumes'

/**
 * Copia la base (y su -wal, si tiene: ahí está lo último que escribió PAILA) a `carpeta` y la abre en solo lectura. Antes junta el -wal
 * en la copia (solo la copia se escribe), así la copia se lee entera aunque no tenga su -shm. La base original no se abre.
 */
export function abrirCopia(base: string, carpeta: string): Db {
  if (!fs.existsSync(base)) throw new Error(`No encuentro la base en ${base}.`)
  fs.mkdirSync(carpeta, { recursive: true })
  const copia = path.join(carpeta, 'paila.db')
  fs.copyFileSync(base, copia)
  if (fs.existsSync(`${base}-wal`)) {
    fs.copyFileSync(`${base}-wal`, `${copia}-wal`)
    const rw = new DatabaseSync(copia)
    try { rw.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE') } finally { rw.close() }
  }
  return new DatabaseSync(copia, { readOnly: true })
}

/** El archivo de la foto de ese mes en la carpeta de fotos. */
export const archivoDeFoto = (carpeta: string, mes: string) => path.join(carpeta, `${mes}.json`)

/** Ya hay una foto de ese mes y no se pidió sacarla de nuevo. */
export class FotoYaEsta extends Error {
  constructor(readonly archivo: string) { super(`Ya hay una foto de ese mes: ${archivo}. Para sacarla de nuevo, --de-nuevo.`) }
}

/**
 * Guarda la foto en `carpeta` (la crea si hace falta, pero el disco tiene que estar: core/volumes.ts). No pisa una foto que ya está salvo
 * con `deNuevo`: sin eso el archivo se crea solo si no existe (`wx`), así ni dos corridas a la vez se pisan.
 */
export function guardarFoto(carpeta: string, foto: FotoMensual, deNuevo = false): string {
  if (!discoPresente(carpeta)) throw new Error(`No está el disco ${mountOf(carpeta)} (para guardar en ${carpeta}). Enchufalo o elegí otra carpeta con --destino.`)
  fs.mkdirSync(carpeta, { recursive: true })
  const archivo = archivoDeFoto(carpeta, foto.mes)
  try {
    fs.writeFileSync(archivo, `${JSON.stringify(foto, null, 2)}\n`, { encoding: 'utf8', flag: deNuevo ? 'w' : 'wx' })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new FotoYaEsta(archivo)
    throw e
  }
  return archivo
}
