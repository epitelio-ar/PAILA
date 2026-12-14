// Una base de una PAILA más nueva (revisión de código del 13/12, M3): antes la app la abría callada y seguía (con las migraciones
// que conocía y escribiendo). Ahora se abre solo para leer, se avisa, y no se escribe nada: ni la base ni su diario (WAL).
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { TB, baseMasNueva, openDb } from '@paila/core/db'
import { MIGRATIONS } from '@paila/core/migrations'
import { Library } from '@paila/core/library'
import { armarTraida } from '@paila/core/mudanza-traer'

const dirs: string[] = []
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }) })
const huella = (dir: string) => Object.fromEntries(fs.readdirSync(dir).sort().map((n) => [n, crypto.createHash('sha1').update(fs.readFileSync(path.join(dir, n))).digest('hex')]))

/** Una base como la dejaría una PAILA con `mas` versiones de base más que esta. */
function baseNueva(mas: number) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-nueva-'))
  dirs.push(dir)
  const file = path.join(dir, 'paila.db')
  openDb(file).close()
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE cosa_nueva (x TEXT); INSERT INTO cosa_nueva VALUES ('de la versión que viene'); PRAGMA user_version = ${MIGRATIONS.length + mas}`)
  db.close()
  return { dir, file }
}

describe('una base de una PAILA más nueva', () => {
  it('se abre solo para leer, dice de qué versión es y no escribe nada', () => {
    const { dir, file } = baseNueva(3)
    const antes = huella(dir)
    const db = openDb(file)
    expect(baseMasNueva(db)).toEqual({ version: MIGRATIONS.length + 3, conoce: MIGRATIONS.length })
    expect(db.prepare('SELECT x FROM cosa_nueva').get()).toEqual({ x: 'de la versión que viene' }) // leer, sí
    expect(() => db.exec("INSERT INTO cosa_nueva VALUES ('no')")).toThrow()
    expect(() => db.exec('CREATE TABLE otra (y)')).toThrow()
    db.close()
    // la base, igual byte a byte; SQLite arma para leer el índice del diario (-shm) y un diario vacío, sin nada escrito
    const despues = huella(dir)
    expect(despues['paila.db']).toBe(antes['paila.db'])
    if (fs.existsSync(`${file}-wal`)) expect(fs.statSync(`${file}-wal`).size).toBe(0)
    expect(TB.masNueva(70, 65)).toMatch(/^Esta base es de una PAILA más nueva \(versión 70 de la base; esta PAILA conoce hasta la 65\)/)
  })

  it('la biblioteca también la abre así (es lo que abre la app al arrancar)', () => {
    const { file } = baseNueva(1)
    const lib = new Library(file, null)
    expect(baseMasNueva(lib.db)?.version).toBe(MIGRATIONS.length + 1)
    lib.close()
  })

  it('una de esta versión o de una más vieja se abre como siempre (y la vieja se pone al día)', () => {
    const { file } = baseNueva(0)
    const db = openDb(file)
    expect(baseMasNueva(db)).toBeNull()
    db.exec("INSERT INTO cosa_nueva VALUES ('sí')")
    db.close()
    const vieja = path.join(path.dirname(file), 'vieja.db')
    const v = new DatabaseSync(vieja); v.exec('PRAGMA user_version = 0'); v.close()
    const d2 = openDb(vieja)
    expect(baseMasNueva(d2)).toBeNull()
    expect((d2.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length)
    d2.close()
  })

  // M3, la otra mitad: una base que quedó en la última versión pero sin una tabla (dos ramas usaron el mismo número de migración)
  it('una base al día a la que le falta una tabla de una migración que se puede repetir se arregla sola al abrir', () => {
    const { file } = baseNueva(0)
    const d = new DatabaseSync(file); d.exec('DROP TABLE pending_nota; DROP TABLE vistos'); d.close()
    const db = openDb(file)
    const tablas = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name)
    expect(tablas).toEqual(expect.arrayContaining(['pending_nota', 'vistos', 'cosa_nueva']))
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length)
    db.close()
  })

  it('«Traer todo» de otra compu con una base más nueva no se trae: lo dice', async () => {
    const { dir, file } = baseNueva(2)
    await expect(armarTraida(file, path.join(dir, 'traida.db'), [])).rejects.toThrow(/PAILA más nueva/)
    expect(fs.existsSync(path.join(dir, 'traida.db'))).toBe(false)
  })
})
