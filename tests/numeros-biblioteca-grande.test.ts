// Los números, sin trabar la ventana con una biblioteca grande (revisión del 26/12): el Inicio pregunta si queda algo por escuchar por el
// índice y respeta lo que cuesta contar; Ordenar cuenta todos los choques recorriendo la tabla una sola vez; y lo que llegó a la Bandeja
// se cuenta sin los archivos que ya no están.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Estado } from '@paila/core/estado'
import { ANALYSIS_VERSION, pendingAnalysis } from '@paila/core/queue'
import { idPorLugar, idsPorLugar } from '@paila/core/revision-armar'
import { InboxAdd } from '@paila/core/inboxadd'
import type { Organizer } from '@paila/core/organizer'
import type { InboxResult } from '@paila/shared/types'

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }) })
function armar(temas: number, escuchados: number): Db {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-grande-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  const f = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 200, 'Ana', ?)")
  for (let i = 0; i < temas; i++) f.run(`A/Tema ${i}.mp3`, `Tema ${i}`)
  escuchar(escuchados)
  return db
}
const escuchar = (hasta: number) => db!.prepare(`INSERT OR IGNORE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) SELECT id, ?, size, mtime, 'x', 'A' FROM files ORDER BY id LIMIT ?`).run(ANALYSIS_VERSION, hasta)

describe('con una biblioteca grande', () => {
  it('cuántos faltan escuchar se contesta por el índice, no leyendo las huellas de todos', () => {
    const d = armar(20, 19), vistas: string[] = [], de = d.prepare.bind(d)
    d.prepare = ((sql: string) => { vistas.push(sql); return de(sql) }) as typeof d.prepare
    expect(pendingAnalysis(d)).toBe(1)
    d.prepare = de
    for (const sql of vistas) expect((d.prepare('EXPLAIN QUERY PLAN ' + sql).all(ANALYSIS_VERSION) as { detail: string }[]).map((x) => x.detail).join('\n')).toMatch(/INDEX analysis_resumen/)
    escuchar(20)
    expect(pendingAnalysis(d)).toBe(0)
  })

  it('al terminar de escuchar, el Inicio saltea los 30 s fijos pero no lo que pide el costo de contar', () => {
    const d = armar(20, 19)
    let t = 1_000_000, cuentas = 0, analizando = true
    const organizer = { plan: () => { t += 1000; cuentas++; return { moves: [], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] } } } as unknown as Organizer // contar cuesta 1 s
    const e = new Estado(d, { pathOf: () => null, organizer, respiro: 30_000, trabajando: () => analizando, ahora: () => t, onCambio: () => {}, buscarRepetidos: async () => null })
    expect(e.leer().escuchar?.faltan).toBe(1)
    const una = cuentas
    escuchar(20); analizando = false
    t += 5000
    expect(e.leer().escuchar?.faltan).toBe(1) // 1 s de cuenta pide 20 s de respiro: todavía no
    expect(cuentas).toBe(una)
    t += 16_000
    expect(e.leer().escuchar?.faltan).toBe(0) // a los 21 s, sin esperar los 30
  })

  it('con quién choca cada uno: los mismos que de a uno, en una sola pasada', () => {
    const d = armar(50, 0), rels = Array.from({ length: 30 }, (_, i) => `a/TEMA ${i * 2}.mp3`), de = d.prepare.bind(d)
    let consultas = 0
    d.prepare = ((sql: string) => { consultas++; return de(sql) }) as typeof d.prepare
    const idDe = idsPorLugar(d, rels), juntos = rels.map(idDe)
    expect(consultas).toBe(1)
    d.prepare = de
    expect(juntos).toEqual(rels.map((r) => idPorLugar(d, r)))
    expect(juntos.filter((x) => x != null)).toHaveLength(25)
  })

  it('un archivo de la Bandeja que ya no está no se cuenta: ni en el botón ni en la ventana', () => {
    const d = armar(0, 0), bandeja = path.join(dir, 'Bandeja')
    fs.mkdirSync(bandeja); fs.mkdirSync(path.join(dir, 'M'))
    const llego = (name: string) => ({ path: path.join(bandeja, name), name, decision: 'sin-pareja', artist: null, title: null, why: '' }) as unknown as InboxResult
    for (const n of ['a.mp3', 'b.mp3']) fs.writeFileSync(path.join(bandeja, n), 'x')
    const add = new InboxAdd(d, { rootPath: () => path.join(dir, 'M') }), rs = [llego('a.mp3'), llego('b.mp3'), llego('borrado.mp3')]
    expect(add.siguenAhi(rs).map((r) => r.name)).toEqual(['a.mp3', 'b.mp3'])
    expect(add.plan(rs, bandeja).items).toHaveLength(2)
  })
})
