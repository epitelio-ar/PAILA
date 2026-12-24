// Tests de los respaldos de la base (core/backup.ts): se crean, se listan y se hacen una vez por día. Y la copia de antes de que
// una versión nueva de PAILA ponga al día la base de la anterior (core/db.ts la pide al abrir): con qué volver a la versión de antes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, describe, expect, it } from 'vitest'
import { openDb } from '@paila/core/db'
import { backupAntesDeActualizar, backupDaily, backupNow, list } from '@paila/core/backup'
import { fallasHacia } from '@paila/core/fallas'
import { Library } from '@paila/core/library'
import { MIGRATIONS } from '@paila/core/migrations'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-backup-'))
const db = openDb(path.join(dir, 'paila.db'))
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('respaldos de la base', () => {
  it('copia la base entera y se puede abrir', () => {
    db.prepare("INSERT INTO playlists (name, kind, position, created_at) VALUES ('Fiesta', 'list', 0, '2026-10-20')").run()
    const b = backupNow(db, path.join(dir, 'respaldos'), 'antes-de-organizar')
    const copy = new DatabaseSync(b.file)
    expect((copy.prepare('SELECT name FROM playlists').get() as { name: string }).name).toBe('Fiesta')
    copy.close()
  })
  it('uno por día: el segundo del mismo día no se repite', () => {
    expect(backupDaily(db, path.join(dir, 'respaldos'))).not.toBeNull()
    expect(backupDaily(db, path.join(dir, 'respaldos'))).toBeNull()
  })
  it('deja solo los últimos de cada tipo', async () => {
    const r = path.join(dir, 'pocos')
    for (let i = 0; i < 4; i++) { backupNow(db, r, 'prueba', 2); await new Promise((x) => setTimeout(x, 1100)) }
    expect(list(r).filter((b) => b.name.endsWith('_prueba.db'))).toHaveLength(2)
  }, 90_000)
})

describe('antes de poner al día la base de una versión anterior', () => {
  const VIEJA = MIGRATIONS.length - 1
  let n = 0
  /** Una base como la dejó una PAILA anterior (le falta la última migración), con una playlist adentro. Devuelve su carpeta de datos. */
  function datosViejos(version = VIEJA) {
    const datos = path.join(dir, `datos-${++n}`)
    fs.mkdirSync(datos)
    const d = new DatabaseSync(path.join(datos, 'paila.db'))
    d.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; PRAGMA synchronous = OFF; BEGIN')
    for (let v = 0; v < version; v++) d.exec(MIGRATIONS[v])
    d.exec('COMMIT')
    d.exec(`PRAGMA user_version = ${version}`)
    return { datos, base: path.join(datos, 'paila.db'), respaldos: path.join(datos, 'respaldos'), d }
  }
  const anotar = (d: DatabaseSync, nombre: string) => d.prepare("INSERT INTO playlists (name, kind, position, created_at) VALUES (?, 'list', 0, '2026-12-24')").run(nombre)
  const version = (d: DatabaseSync) => (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  const copias = (respaldos: string) => list(respaldos).filter((b) => b.name.endsWith('_antes-de-actualizar.db'))
  /** Qué tiene una copia: de qué versión es y sus playlists. */
  function adentro(file: string) {
    const c = new DatabaseSync(file, { readOnly: true })
    try { return { version: version(c), playlists: (c.prepare('SELECT name FROM playlists ORDER BY id').all() as { name: string }[]).map((p) => p.name) } } finally { c.close() }
  }
  const soloLeer = (base: string) => new DatabaseSync(base, { readOnly: true })

  it('queda una copia de cómo estaba, se pone al día y no se repite en el arranque siguiente', () => {
    const v = datosViejos()
    anotar(v.d, 'De antes')
    v.d.close()
    const lib = new Library(v.base, null, undefined, v.respaldos) // como abre la app (electron/main.ts)
    expect(version(lib.db)).toBe(MIGRATIONS.length)
    lib.close()
    expect(copias(v.respaldos)).toHaveLength(1)
    expect(copias(v.respaldos)[0].name).toMatch(/^paila_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d_antes-de-actualizar\.db$/)
    expect(adentro(copias(v.respaldos)[0].file)).toEqual({ version: VIEJA, playlists: ['De antes'] })
    openDb(v.base, { respaldos: v.respaldos }).close() // ya está al día: nada que copiar
    expect(copias(v.respaldos)).toHaveLength(1)
    expect(fs.readdirSync(v.respaldos).filter((f) => f.endsWith('.parcial'))).toEqual([])
  })

  it('trae también lo que quedó en el -wal de un cierre a los golpes', () => {
    const v = datosViejos()
    v.d.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    anotar(v.d, 'Solo en el wal')
    // «se cortó la luz»: la base y su -wal como están en el disco, con PAILA todavía abierta, llevadas a otra carpeta
    const corte = path.join(v.datos, 'corte')
    fs.mkdirSync(corte)
    for (const suf of ['', '-wal']) fs.copyFileSync(v.base + suf, path.join(corte, `paila.db${suf}`))
    v.d.close()
    expect(fs.statSync(path.join(corte, 'paila.db-wal')).size).toBeGreaterThan(0)
    openDb(path.join(corte, 'paila.db'), { respaldos: path.join(corte, 'respaldos') }).close()
    expect(copias(path.join(corte, 'respaldos')).map((b) => adentro(b.file))).toEqual([{ version: VIEJA, playlists: ['Solo en el wal'] }])
  })

  it('no hace falta: una base nueva de cero, una de esta versión, una de una PAILA más nueva, o sin decir dónde', () => {
    const nueva = path.join(dir, 'nueva')
    fs.mkdirSync(nueva)
    openDb(path.join(nueva, 'paila.db'), { respaldos: path.join(nueva, 'respaldos') }).close() // de cero
    openDb(path.join(nueva, 'paila.db'), { respaldos: path.join(nueva, 'respaldos') }).close() // de esta versión
    expect(fs.existsSync(path.join(nueva, 'respaldos'))).toBe(false)
    const futura = datosViejos(MIGRATIONS.length)
    futura.d.exec(`PRAGMA user_version = ${MIGRATIONS.length + 3}`)
    futura.d.close()
    openDb(futura.base, { respaldos: futura.respaldos }).close()
    expect(fs.existsSync(futura.respaldos)).toBe(false)
    const sinDecir = datosViejos()
    sinDecir.d.close()
    openDb(sinDecir.base).close() // los tests y los scripts: como siempre
    expect(fs.readdirSync(sinDecir.datos).filter((f) => !f.startsWith('paila.db'))).toEqual([])
  })

  it('si la puesta al día falla y se reintenta: una sola copia mientras la base no cambie, y otra cuando cambió', () => {
    const v = datosViejos()
    anotar(v.d, 'Uno')
    v.d.close()
    const copiar = () => { const ro = soloLeer(v.base); try { return backupAntesDeActualizar(ro, v.base, v.respaldos) } finally { ro.close() } }
    expect(copiar()).not.toBeNull()
    expect(copiar()).toBeNull()
    expect(copiar()).toBeNull()
    expect(copias(v.respaldos)).toHaveLength(1)
    const d = new DatabaseSync(v.base)
    anotar(d, 'Dos')
    d.close()
    const despues = new Date(Date.now() + 5000) // la base cambió después de la copia (el reloj del disco, a salvo de lo fino)
    fs.utimesSync(v.base, despues, despues)
    const otra = copiar()
    expect(otra && adentro(otra.file).playlists).toEqual(['Uno', 'Dos'])
  })

  it('quedan las tres últimas, y la limpieza del respaldo del día no las toca', () => {
    const v = datosViejos()
    v.d.close()
    fs.mkdirSync(v.respaldos)
    const viejas = ['2026-01-01_10-00-00', '2026-02-01_10-00-00', '2026-03-01_10-00-00', '2026-04-01_10-00-00'].map((cuando) => `paila_${cuando}_antes-de-actualizar.db`)
    for (const name of viejas) { fs.writeFileSync(path.join(v.respaldos, name), 'x'); fs.utimesSync(path.join(v.respaldos, name), new Date(2026, 0, 1), new Date(2026, 0, 1)) }
    fs.writeFileSync(path.join(v.respaldos, 'paila_2026-04-02_10-00-00_antes-de-actualizar.db.parcial'), 'cortada')
    for (const cuando of ['2026-01-01_10-00-00', '2026-01-02_10-00-00']) fs.writeFileSync(path.join(v.respaldos, `paila_${cuando}_diario.db`), 'x')
    const db2 = openDb(v.base, { respaldos: v.respaldos })
    expect(copias(v.respaldos).map((b) => b.name).slice(1)).toEqual([viejas[3], viejas[2]])
    expect(fs.readdirSync(v.respaldos).filter((f) => f.endsWith('.parcial'))).toEqual([]) // la que se había cortado por la mitad
    backupDaily(db2, v.respaldos, 1)
    db2.close()
    expect(list(v.respaldos).filter((b) => b.name.endsWith('_diario.db'))).toHaveLength(1)
    expect(copias(v.respaldos)).toHaveLength(3)
  })

  it('sin lugar o si no se puede copiar: no copia, no deja restos, queda anotado y PAILA abre y se pone al día igual', () => {
    const fallas: string[] = []
    fallasHacia((donde, msg) => fallas.push(`${donde}: ${msg.split('\n')[0]}`))
    try {
      // sin lugar: después de copiar tiene que quedar libre otro tanto
      const lleno = datosViejos()
      anotar(lleno.d, 'Uno')
      lleno.d.close()
      const peso = fs.statSync(lleno.base).size + (fs.statSync(`${lleno.base}-wal`, { throwIfNoEntry: false })?.size ?? 0)
      const ro = soloLeer(lleno.base)
      expect(backupAntesDeActualizar(ro, lleno.base, lleno.respaldos, { libre: peso * 2 - 1 })).toBeNull()
      expect(fs.readdirSync(lleno.respaldos)).toEqual([])
      expect(backupAntesDeActualizar(ro, lleno.base, lleno.respaldos, { libre: peso * 2 })).not.toBeNull()
      ro.close()
      // la carpeta de respaldos no se puede crear (hay un archivo con ese nombre)
      const roto = datosViejos()
      anotar(roto.d, 'Uno')
      roto.d.close()
      fs.writeFileSync(roto.respaldos, 'no soy una carpeta')
      const abierta = openDb(roto.base, { respaldos: roto.respaldos })
      expect(version(abierta)).toBe(MIGRATIONS.length)
      expect((abierta.prepare('SELECT name FROM playlists').get() as { name: string }).name).toBe('Uno')
      abierta.close()
      expect(fallas).toHaveLength(2)
      expect(fallas[0]).toMatch(/^guardar una copia de la base antes de ponerla al día: no hay lugar: la base pesa \d+ bytes y hay \d+ libres$/)
      expect(fallas[1]).toMatch(/^guardar una copia de la base antes de ponerla al día: /)
    } finally { fallasHacia(null) }
  })
})
