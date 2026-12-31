// Nada traba la ventana al apretar algo (el autor, 08/12: «el botón de "no son repetidos" clava un segundo el programa»). Mientras el
// proceso principal está ocupado, la ventana no contesta: cada pedido de decidir tiene un techo de tiempo (TRABA_MS, core/vigia.ts),
// medido con una biblioteca de 5.000 temas. Y lo que tarda de verdad (internet y carpetas del estado) va en otro hilo: acá se mira
// que el proceso principal no lo haga nunca.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Estado } from '@paila/core/estado'
import { Organizer } from '@paila/core/organizer'
import { History, type HistoryDeps } from '@paila/core/history'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { ANALYSIS_VERSION } from '@paila/core/queue'
import { TRABA_MS, Pulso, medido, type Medida } from '@paila/core/vigia'
import type { DupGroup, GrupoCuenta } from '@paila/shared/types'

const N = 5000
let dir: string, db: Db
/** El menor de tres intentos: lo que tarda de verdad, sin el ruido de otra cosa corriendo en la PC. */
const tarda = (f: () => unknown) => Math.min(...[0, 1, 2].map(() => { const t = performance.now(); f(); return performance.now() - t }))
const cuenta = (n: number): GrupoCuenta => ({ n, filas: [], dejados: 0 })

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-trabas-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, album, duration) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', ?, ?, ?, 200)")
  db.exec('BEGIN')
  for (let i = 1; i <= N; i++) ins.run(i, `Descargas/${i % 50}/Artista ${i % 300} - Tema ${i}.mp3`, `Artista ${i % 300}`, `Tema ${i}`, `Disco ${i % 400}`)
  db.exec('COMMIT')
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('el vigía de trabas (core/vigia.ts)', () => {
  it('mide la parte que corre de una, no lo que se espera después', async () => {
    const ms: Medida[] = []
    const ocupado = medido('lento', () => { const t = performance.now(); while (performance.now() - t < 60) { /* ocupado */ } return 1 }, (m) => ms.push(m))
    const espera = medido('espera', async () => { await new Promise((r) => setTimeout(r, 60)); return 2 }, (m) => ms.push(m))
    expect(ocupado()).toBe(1)
    expect(await espera()).toBe(2)
    expect(ms[0].canal).toBe('lento'); expect(ms[0].traba).toBeGreaterThanOrEqual(55)
    expect(ms[1].canal).toBe('espera'); expect(ms[1].traba).toBeLessThan(20); expect(ms[1].total).toBeGreaterThanOrEqual(50)
  })

  it('el pulso avisa cuando el proceso estuvo ocupado, y con el último pedido', () => {
    let t = 0
    const avisos: [number, string][] = []
    const p = new Pulso((ms, u) => avisos.push([ms, u]), () => t, 50)
    p.pedido('estado:dejar')
    t = 50; p.latido()
    t = 50 + 50 + 900; p.latido()
    expect(avisos).toEqual([[900, 'estado:dejar']])
  })
})

describe('el estado de la colección no traba (core/estado.ts con `pesadas`)', () => {
  it('"No son repetidos" (Dejar como está) contesta sin contar internet ni carpetas en el proceso principal', async () => {
    let plan = 0
    // un plan de carpetas que tarda 400 ms: si el proceso principal lo hiciera, se notaría
    const organizer = { plan: () => { plan++; const t = performance.now(); while (performance.now() - t < 400) { /* ocupado */ } return { moves: [] } } } as unknown as Organizer
    let llegar: (() => void) | null = null
    let avisos = 0
    const estado = new Estado(db, {
      pathOf: () => null, organizer, onCambio: () => { avisos++ },
      pesadas: () => new Promise((r) => { llegar = () => r({ internet: cuenta(7), carpetas: cuenta(3), nombres: cuenta(2), tapas: cuenta(1) }) }),
    })
    const ms = tarda(() => estado.dejar('repetidos', [1, 2]))
    expect(plan).toBe(0)
    expect(ms, `Dejar como está tardó ${Math.round(ms)} ms con ${N} temas`).toBeLessThan(TRABA_MS)
    // mientras el hilo cuenta, internet y carpetas dicen que se están calculando; al llegar, la ventana se entera y los ve
    expect(estado.leer().grupos.internet.espera).toBe('calculando')
    llegar!()
    await new Promise((r) => setTimeout(r, 0))
    expect(avisos).toBeGreaterThan(0)
    const e = estado.leer()
    expect(e.grupos.internet.n).toBe(7)
    expect(e.grupos.carpetas.n).toBe(3)
    expect(plan).toBe(0)
    estado.dejar('repetidos', [1, 2], false)
  })

  it('con algo nuevo, mientras el hilo vuelve a contar va lo último que llegó (no un hueco)', async () => {
    let n = 1
    const estado = new Estado(db, { pathOf: () => null, organizer: {} as Organizer, pesadas: async () => ({ internet: cuenta(n), carpetas: cuenta(n), nombres: cuenta(n), tapas: cuenta(n) }) })
    estado.leer(); await new Promise((r) => setTimeout(r, 0))
    expect(estado.leer().grupos.internet.n).toBe(1)
    n = 2
    estado.dejar('nombres', [5])
    expect(estado.leer().grupos.internet.n).toBe(1) // lo último, mientras tanto
    await new Promise((r) => setTimeout(r, 0))
    expect(estado.leer().grupos.internet.n).toBe(2)
    estado.dejar('nombres', [5], false)
  })

  it('al abrir PAILA de nuevo, mientras el hilo cuenta van las cuentas de la vez anterior, no «contando…» (el autor, 14/12)', async () => {
    const a = new Estado(db, { pathOf: () => null, organizer: {} as Organizer, pesadas: async () => ({ internet: cuenta(4), carpetas: cuenta(4), nombres: cuenta(4), tapas: cuenta(4) }) })
    a.dejar('nombres', [6]); await new Promise((r) => setTimeout(r, 0)); a.dejar('nombres', [6], false); await new Promise((r) => setTimeout(r, 0))
    // otra PAILA sobre la misma base, con el hilo que todavía no contestó
    const b = new Estado(db, { pathOf: () => null, organizer: {} as Organizer, pesadas: () => new Promise(() => {}) })
    const e = b.leer()
    expect(e.grupos.internet.espera).toBeUndefined()
    expect(e.grupos.internet.n).toBe(4)
  })
})

describe('los repetidos se buscan en otro hilo, de a una búsqueda por vez', () => {
  it('con el análisis sumando huellas, el clic no espera la búsqueda y no se juntan varias', async () => {
    // escuchada: los repetidos se pueden contar
    db.exec(`INSERT INTO analysis (file_id, version, src_size, src_mtime, prints_at, analyzed_at, grade) SELECT id, ${ANALYSIS_VERSION}, size, mtime, 'x', 'x', 'A' FROM files`)
    const llegadas: ((g: DupGroup[]) => void)[] = []
    const estado = new Estado(db, { pathOf: () => { throw new Error('el proceso principal no lee archivos') }, organizer: {} as Organizer,
      pesadas: async () => ({ internet: cuenta(0), carpetas: cuenta(0), nombres: cuenta(0), tapas: cuenta(0) }),
      buscarRepetidos: () => new Promise((r) => { llegadas.push(r) }) })
    const ms = tarda(() => estado.dejar('repetidos', [1, 2]))
    expect(ms).toBeLessThan(TRABA_MS)
    expect(estado.leer().grupos.repetidos.espera).toBe('calculando')
    expect(estado.leer().grupos.repetidos.n).toBeNull() // nunca se buscó: no hay un número de antes
    db.prepare("UPDATE files SET size = 2000 WHERE id = 3").run() // cambió algo mientras busca: no arranca otra
    estado.leer()
    expect(llegadas).toHaveLength(1)
    llegadas[0]([]); await new Promise((r) => setTimeout(r, 0))
    estado.leer() // terminó la de antes: recién ahí va la nueva
    expect(llegadas).toHaveLength(2)
    db.exec('DELETE FROM analysis'); db.prepare("UPDATE files SET size = 1000 WHERE id = 3").run()
    estado.dejar('repetidos', [1, 2], false)
  })
})

describe('al abrir PAILA, Duplicados muestra lo último que se supo mientras vuelve a buscar (27/12)', () => {
  it('el número de la vez anterior, al día con la base, y al llegar el nuevo lo reemplaza', async () => {
    db.exec(`INSERT INTO analysis (file_id, version, src_size, src_mtime, prints_at, analyzed_at, grade) SELECT id, ${ANALYSIS_VERSION}, size, mtime, 'x', 'x', 'A' FROM files`)
    const par = (a: number, b: number) => ({ level: 'exact', label: '', why: '', keep: a, similarity: null, warning: null, items: [a, b].map((id) => ({ id, rel: `${id}.mp3`, size: 1000, ext: 'mp3', kind: 'musica', playlists: [] })) }) as unknown as DupGroup
    guardarRepetidos(db, [par(11, 12), par(13, 14)])
    let llegar!: (g: DupGroup[]) => void
    const estado = new Estado(db, { pathOf: () => null, organizer: {} as Organizer, pesadas: async () => ({ internet: cuenta(0), carpetas: cuenta(0), nombres: cuenta(0), tapas: cuenta(0) }), buscarRepetidos: () => new Promise((r) => { llegar = r }) })
    expect(estado.leer().grupos.repetidos).toMatchObject({ n: 2, espera: 'calculando' })
    db.exec("UPDATE files SET trashed_at = 'x' WHERE id = 14") // se fue uno mientras tanto: sale al toque
    expect(estado.leer().grupos.repetidos.n).toBe(1)
    db.exec('UPDATE files SET trashed_at = NULL WHERE id = 14'); estado.leer()
    llegar([par(11, 12), par(13, 14), par(15, 16)]); await new Promise((r) => setTimeout(r, 0))
    expect(estado.leer().grupos.repetidos).toMatchObject({ n: 3 })
    expect(estado.leer().grupos.repetidos.espera).toBeUndefined()
    db.exec('DELETE FROM analysis') // llegó música o falta escuchar: no se vuelve a buscar todavía, pero el número que se sabía sigue
    expect(estado.leer().grupos.repetidos).toMatchObject({ n: 3, espera: 'escuchando' })
    guardarRepetidos(db, [])
  })
})

describe('lo que dejás como está sale al toque, sin esperar al hilo', () => {
  it('el renglón marcado "Dejar como está" sale de la cuenta en el momento', async () => {
    const fila = { ids: [9], texto: 'Walter Olmos - Lo mejor del amor' }
    let veces = 0
    const estado = new Estado(db, { pathOf: () => null, organizer: {} as Organizer,
      pesadas: async () => { veces++; return { internet: cuenta(0), carpetas: cuenta(0), tapas: cuenta(0), nombres: { n: 1, filas: [fila], dejados: 0 } } } })
    estado.leer(); await new Promise((r) => setTimeout(r, 0))
    expect(estado.leer().grupos.nombres.n).toBe(1)
    const e = estado.dejar('nombres', [9])
    expect(e.grupos.nombres).toMatchObject({ n: 0, filas: [], dejados: 1 })
    estado.dejar('nombres', [9], false)
    expect(veces).toBeGreaterThan(1)
  })
})

describe('Duplicados y el Historial no traban', () => {
  it('lo último de Duplicados se lee al toque, con los nombres de hoy (lo editado desde la ficha se ve)', () => {
    const it = (id: number) => ({ id, rel: `x/${id}.mp3`, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: 'Viejo', title: 'Viejo', playlists: [] })
    const grupos: DupGroup[] = Array.from({ length: 1500 }, (_, k) => ({ level: 'exact', label: 'x', why: 'y', items: [it(k * 2 + 1), it(k * 2 + 2)], keep: k * 2 + 1, similarity: null, warning: null }))
    guardarRepetidos(db, grupos)
    expect(tarda(() => repetidosAlDia(db)), 'leer lo último de Duplicados').toBeLessThan(process.env.CI && process.platform === 'darwin' ? TRABA_MS * 2 : TRABA_MS) // las Mac de GitHub son lentas: 151 ms el 30/12
    db.prepare("UPDATE files SET title = 'Lo mejor del amor', artist = 'Walter Olmos' WHERE id = 1").run()
    const g = repetidosAlDia(db)!.grupos[0]
    expect(g.items[0]).toMatchObject({ id: 1, artist: 'Walter Olmos', title: 'Lo mejor del amor', rel: expect.stringContaining('Tema 1.mp3') })
  })

  it('el Historial no se vuelve a armar si la base no cambió (la ventana lo pide en cada cambio de pantalla)', () => {
    const hist = new History(db, { rootPath: () => dir, improver: { batches: () => [] } } as unknown as HistoryDeps)
    const a = hist.list()
    expect(hist.list()).toBe(a)
    expect(tarda(() => hist.list())).toBeLessThan(5)
    db.prepare("INSERT INTO settings (key, value) VALUES ('prueba.trabas', '1') ON CONFLICT (key) DO UPDATE SET value = value || '1'").run()
    expect(hist.list()).toBe(a) // lo que el Historial no muestra no lo rearma (18/12: cuelgues)
    db.exec('PRAGMA foreign_keys = OFF'); db.prepare("INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, created_at) VALUES (1, 1, 'a.mp3', 'x', '')").run()
    expect(hist.list()).not.toBe(a) // lo que sí muestra: se arma de nuevo
  })
})
