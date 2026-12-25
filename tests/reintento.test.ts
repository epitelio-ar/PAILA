// Hasta cuándo prueba sola PAILA lo que quedó a medias (core/reintento.ts, sin-terminar.ts, recoverywatch.ts). Con algo que no se arreglaba
// se probaba para siempre (292 veces en un día), con un solo aviso y diciendo «en un rato». Ahora deja de probar, lo dice, y queda un botón;
// la anotación sigue abierta y sus archivos, protegidos. De paso, la espera entre un intento y el siguiente crece de verdad.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb } from '@paila/core/db'
import { OpJournal } from '@paila/core/journal'
import { OpLock } from '@paila/core/oplock'
import { precheck } from '@paila/core/ops/checks'
import { purgeTrash, trashUsage } from '@paila/core/purge'
import { RecoveryWatch } from '@paila/core/recoverywatch'
import { markSeen, recover, report } from '@paila/core/recovery'
import { SinAvance } from '@paila/core/sinavance'
import type { RecoveryReport } from '@paila/shared/types'

let dir: string, M: string, db: ReturnType<typeof openDb>, esta: boolean, avisos: { r: RecoveryReport; n: number }[], watch: RecoveryWatch, id: number
const RELS = { oldRel: 'a.mp3', oldTrashRel: '_PAILA/papelera/2026-12-24_10-00-00_reemplazo-1_abcd/a.mp3', newRel: 'a.mp3' }
const at = (rel: string) => path.join(M, ...rel.split('/')), rootPath = () => (esta ? M : null)
const intentos = () => (db.prepare('SELECT n FROM cuenta').get() as { n: number }).n
const abiertas = () => (db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n
const como = () => report(db, new Date(Date.now() + 1000).toISOString()).items[0]
const MIN = 60_000

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-reintento-')); M = path.join(dir, 'M'); esta = true; avisos = []
  fs.mkdirSync(path.dirname(at(RELS.oldTrashRel)), { recursive: true })
  fs.writeFileSync(at(RELS.oldTrashRel), 'el original')
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
  // un reemplazo a medias: el original está en la papelera y su lugar, libre
  id = new OpJournal(db).begin({ op: 'reemplazo', rootId: 1, fileId: 7, src: RELS.oldRel, dst: RELS.newRel, data: { replacementId: 1, ...RELS } })
  db.exec('CREATE TEMP TABLE cuenta (n); INSERT INTO cuenta VALUES (0)')
  watch = new RecoveryWatch(db, { rootPath, ffmpeg: 'ffmpeg', lock: new OpLock(), onResolved: (r, n) => avisos.push({ r, n }) })
  vi.useFakeTimers()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); watch.stop(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

/** Que terminarlo falle siempre en el mismo paso, contando los intentos. */
function trabar(e: () => Error) {
  const real = fs.renameSync
  const espia = vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => {
    if (!String(a).includes('reemplazo-1')) return real(a, b)
    db.exec('UPDATE cuenta SET n = n + 1')
    throw e()
  })
  return () => espia.mockRestore()
}
const conRuta = (code: string, a: unknown, b: unknown) => Object.assign(new Error(`${code}: no se pudo, rename`), { code, syscall: 'rename', path: String(a), dest: String(b) })
const sistema = (code: string) => () => Object.assign(new Error(`${code}: no se pudo, rename`), { code, syscall: 'rename' })

describe('lo que quedó a medias y no se puede terminar', () => {
  it('tomado para siempre: prueba cada vez más espaciado, deja de probar, lo dice una vez, y lo anotado sigue protegido', async () => {
    trabar(sistema('EBUSY'))
    watch.start()
    await vi.advanceTimersByTimeAsync(10 * MIN)
    expect(intentos()).toBeLessThan(9) // cada 10 segundos serían 60
    expect(como()).toMatchObject({ result: 'sin-terminar' })
    await vi.advanceTimersByTimeAsync(24 * 60 * MIN)
    expect(intentos()).toBe(16)
    expect(como()).toMatchObject({ result: 'dejado', message: expect.stringMatching(/lo tiene abierto otro programa.*Ya no prueba cada rato.*Probar de nuevo/) })
    expect(avisos.map((a) => [a.n, a.r.items[0].result])).toEqual([[0, 'sin-terminar'], [0, 'dejado']])
    expect([abiertas(), fs.readFileSync(at(RELS.oldTrashRel), 'utf8')]).toEqual([1, 'el original'])
    // nadie toca el tema ni vacía el original, y ya no dice «en un rato»
    const c = precheck(db, [{ kind: 'mover', op: 'organizar', rootId: 1, fileId: 7, src: 'a.mp3', dst: 'b.mp3', data: null }], { rootPath })
    expect(c.failed[0].error).toMatch(/no lo pudo terminar.*probar de nuevo/)
    const roots = () => [{ id: 1, path: M, available: true, rules: [] }]
    const p = purgeTrash(db, roots, trashUsage(db, roots).folders.map((f) => f.key))
    expect([p.deleted, p.kept[0].why]).toEqual([0, expect.stringMatching(/no pudo terminar.*probar de nuevo/)])
  })

  it('«Probar de nuevo» prueba ya; si sigue igual, vuelve a probar sola, y cuando se puede el original vuelve', async () => {
    const soltar = trabar(sistema('EBUSY'))
    watch.start()
    await vi.advanceTimersByTimeAsync(3 * 60 * MIN)
    expect([intentos(), como().result]).toEqual([16, 'dejado'])
    expect(await watch.deNuevo()).toBe(0)
    expect([intentos(), como().result]).toEqual([17, 'sin-terminar'])
    soltar()
    await vi.advanceTimersByTimeAsync(MIN)
    expect([abiertas(), fs.readFileSync(at('a.mp3'), 'utf8')]).toEqual([0, 'el original'])
    expect(avisos.at(-1)!.n).toBe(1)
  })

  it('el disco lleno dura lo que lo tomado, y cuando hay lugar se prueba solo: una vez, no sin parar', async () => {
    let libres = 1e6
    vi.spyOn(fs, 'statfsSync').mockImplementation(() => ({ bavail: libres, bsize: 1 }) as unknown as fs.StatsFs)
    const soltar = trabar(sistema('ENOSPC'))
    watch.start()
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(como()).toMatchObject({ result: 'sin-terminar', message: expect.stringMatching(/no hay lugar en el disco/) })
    await vi.advanceTimersByTimeAsync(24 * 60 * MIN)
    expect([intentos(), como().result, abiertas()]).toEqual([16, 'dejado', 1])
    expect(como().message).toMatch(/Hacé lugar en el disco/)
    libres = 100e6 // hay lugar, pero no alcanzó: prueba una vez y vuelve a esperar
    await vi.advanceTimersByTimeAsync(24 * 60 * MIN)
    expect([intentos(), como().result, avisos.length]).toEqual([17, 'dejado', 2])
    soltar(); libres = 900e6
    await vi.advanceTimersByTimeAsync(2 * MIN)
    expect([abiertas(), fs.readFileSync(at('a.mp3'), 'utf8')]).toEqual([0, 'el original'])
  })

  it('lo tomado que ya no se probaba: apenas lo sueltan se termina solo; si lo toman y lo sueltan sin parar, no son cientos de intentos', async () => {
    let tomado = true, falla = true
    const real = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => {
      if (!String(a).includes('reemplazo-1')) return real(a, b)
      if (a === b) { if (tomado) throw conRuta('EBUSY', a, b); return }
      db.exec('UPDATE cuenta SET n = n + 1')
      if (falla) throw conRuta('EBUSY', a, b)
      real(a, b)
    })
    watch.start()
    await vi.advanceTimersByTimeAsync(3 * 60 * MIN)
    expect([intentos(), como().result]).toEqual([16, 'dejado'])
    for (let i = 0; i < 12 * 60; i++) { tomado = i % 4 < 2; await vi.advanceTimersByTimeAsync(MIN) } // doce horas
    expect(intentos()).toBeGreaterThan(16)
    expect(intentos()).toBeLessThan(16 + 26)
    tomado = true; await vi.advanceTimersByTimeAsync(31 * MIN)
    tomado = falla = false
    await vi.advanceTimersByTimeAsync(32 * MIN)
    expect([abiertas(), fs.readFileSync(at('a.mp3'), 'utf8')]).toEqual([0, 'el original'])
  })

  it('si se va el disco dice que falta, y al volver lo termina sola aunque ya hubiera dejado de probar', async () => {
    const soltar = trabar(sistema('EBUSY'))
    watch.start()
    await vi.advanceTimersByTimeAsync(3 * 60 * MIN)
    esta = false
    expect(como().result).toBe('pendiente')
    await vi.advanceTimersByTimeAsync(MIN)
    soltar(); esta = true
    await vi.advanceTimersByTimeAsync(MIN)
    expect([abiertas(), fs.existsSync(at('a.mp3'))]).toEqual([0, true])
  })

  it('antes de escanear también se prueba lo que se dejó, sin volver a avisar', async () => {
    trabar(() => new SinAvance())
    for (let i = 0; i < 16; i++) await watch.check()
    expect([como().result, avisos.length]).toEqual(['dejado', 2])
    await watch.check()
    expect([intentos(), avisos.length]).toEqual([17, 2])
  })

  it('al abrir PAILA de nuevo se empieza otra vez', async () => {
    const soltar = trabar(sistema('EBUSY'))
    for (let i = 0; i < 16; i++) await watch.check()
    db.close(); db = openDb(path.join(dir, 'paila.db')); db.exec('CREATE TEMP TABLE cuenta (n); INSERT INTO cuenta VALUES (0)')
    expect((await recover(db, { rootPath, ffmpeg: 'ffmpeg' })).items[0]).toMatchObject({ id, result: 'sin-terminar' })
    soltar()
    expect((await recover(db, { rootPath, ffmpeg: 'ffmpeg' })).items[0]).toMatchObject({ id, result: 'vuelto-atras' })
  })
})

// un reemplazo que no se pudo deshacer solo porque en su lugar hay otro archivo: el único original está en la papelera, y quedaba sin cuidar
it('lo que quedó «para revisar»: vaciar la papelera no se lleva el original hasta que la persona vio el aviso, y se ve cuál es', async () => {
  vi.useRealTimers()
  new OpJournal(db).dato(id, 'sobra', { size: 5, mtime: 1 }) // la copia que había dejado aquel intento
  fs.writeFileSync(at('a.mp3'), 'otro archivo, de la persona')
  expect((await recover(db, { rootPath, ffmpeg: 'ffmpeg' })).items[0]).toMatchObject({ result: 'revisar' })
  const roots = () => [{ id: 1, path: M, available: true, rules: [] }]
  const vaciar = () => { const u = trashUsage(db, roots); expect(u.folders[0].label).toMatch(/no se pudo terminar/); return purgeTrash(db, roots, u.folders.map((f) => f.key)) }
  expect(vaciar()).toMatchObject({ deleted: 0, failed: [], kept: [{ why: expect.stringMatching(/aviso de Inicio/) }] })
  expect(fs.readFileSync(at(RELS.oldTrashRel), 'utf8')).toBe('el original')
  markSeen(db, [id])
  expect(vaciar()).toMatchObject({ deleted: 1, kept: [] })
})
