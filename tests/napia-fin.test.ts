// Cuando NAPIA termina una lista, PAILA anota lo que no se consiguió y avisa (apps/paila/electron/enlacenapia.ts). Con la base
// ocupada en ese momento no se pierde: queda sin ver, se prueba en la vuelta siguiente y se avisa una sola vez (E211).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'

const avisos = vi.hoisted(() => [] as string[])
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  Notification: class { static isSupported = () => true; constructor(private o: { body: string }) {} on() {} show() { avisos.push(this.o.body) } },
}))
const { vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
const { escribirEnlace } = await import('@paila/core/sockseek/enlace')
const { openDb } = await import('@paila/core/db')
const { Jobs } = await import('@paila/core/jobs')

afterEach(() => { vi.useRealTimers() })

it('con la base ocupada no se da por visto: a la vuelta siguiente queda anotado y se avisa una vez', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-fin-')), archivo = path.join(dir, 'paila.db')
  const db = openDb(archivo), otra = new DatabaseSync(archivo)
  db.prepare("INSERT INTO wanted (artist, title, status, reason, added_at, updated_at) VALUES ('La Renga', 'Ruta 40', 'pedido', 'falta', '', '')").run()
  escribirEnlace(dir, { hora: Date.now(), corriendo: false, lista: 'x', hechos: 2, total: 2, bajados: 1, carpeta: null, fin: { hora: 1000, lista: 'x', bajados: 1, noConseguidos: [{ artist: 'La Renga', title: 'Ruta 40' }] } } as never)
  const nota = () => (db.prepare('SELECT note FROM wanted').get() as { note: string }).note
  let cambios = 0
  vi.useFakeTimers()
  const parar = vigilarNapia({
    jobs: new Jobs(() => {}), db, carpetasNapia: () => [dir], raices: () => [], cambiarBandeja: () => {}, cambioLista: () => { cambios++ },
    setting: (k) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value ?? null,
    setSetting: (k, v) => { db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v) },
  })
  /** La base se ocupa justo al anotar los temas: guardar «visto» solo todavía se puede (así se perdía). */
  const ocupar = (si: boolean) => db.exec(si ? "CREATE TEMP TRIGGER ocupada BEFORE UPDATE ON wanted BEGIN SELECT RAISE(ABORT, 'database is locked'); END" : 'DROP TRIGGER ocupada')
  try {
    ocupar(true)
    vi.advanceTimersByTime(1600)
    expect([nota(), avisos.length, cambios]).toEqual(['', 0, 0])
    ocupar(false)
    otra.exec('BEGIN IMMEDIATE') // y ocupada entera, por otro programa
    vi.advanceTimersByTime(3000)
    expect([nota(), avisos.length, cambios]).toEqual(['', 0, 0])
    otra.exec('ROLLBACK')
    vi.advanceTimersByTime(3000)
    expect(nota()).toMatch(/^no_soulseek:/)
    expect([avisos.length, cambios]).toEqual([1, 1])
    vi.advanceTimersByTime(9000)
    expect([avisos.length, cambios]).toEqual([1, 1])
  } finally { parar(); otra.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})

it('si con la base ocupada termina otra lista, no se pierde la primera; y un renglón mal escrito no frena nada', () => {
  avisos.length = 0
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-fin2-')), db = openDb(path.join(dir, 'paila.db'))
  for (const t of ['Uno', 'Dos']) db.prepare("INSERT INTO wanted (artist, title, status, reason, added_at, updated_at) VALUES ('A', ?, 'pedido', 'falta', '', '')").run(t)
  const termina = (hora: number, noConseguidos: unknown) => escribirEnlace(dir, { hora: Date.now(), corriendo: false, lista: 'x', hechos: 1, total: 1, bajados: 0, carpeta: null, fin: { hora, lista: 'x', bajados: 0, noConseguidos } } as never)
  const anotados = () => db.prepare("SELECT title FROM wanted WHERE note LIKE 'no_soulseek:%' ORDER BY id").all().map((r) => r.title)
  let visto: string | null = null
  vi.useFakeTimers()
  const parar = vigilarNapia({ jobs: new Jobs(() => {}), db, carpetasNapia: () => [dir], raices: () => [], cambiarBandeja: () => {}, cambioLista: () => {}, setting: (k) => (/visto/i.test(k) ? visto : null), setSetting: (k, v) => { if (!/visto/i.test(k)) return; visto = v } })
  try {
    db.exec("CREATE TEMP TRIGGER ocupada BEFORE UPDATE ON wanted BEGIN SELECT RAISE(ABORT, 'database is locked'); END")
    termina(1000, [{ artist: 'A', title: 'Uno' }]); vi.advanceTimersByTime(1600)
    termina(2000, [null, { artist: 3 }, { artist: 'A', title: 'Dos' }]); vi.advanceTimersByTime(3000)
    expect([anotados(), avisos.length]).toEqual([[], 0])
    db.exec('DROP TRIGGER ocupada')
    vi.advanceTimersByTime(3000)
    expect([anotados(), avisos.length, visto]).toEqual([['Uno', 'Dos'], 1, '2000']) // un aviso por las dos
    termina(3000, 'cualquier cosa'); vi.advanceTimersByTime(9000)
    expect([avisos.length, visto]).toEqual([2, '3000'])
  } finally { parar(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
})
