// El avance del análisis es uno solo en toda la ventana, y lo que se cuenta aparte (Duplicados) llega apenas PAILA termina de escuchar
// (26/12: «0 de 40» en el Inicio con «36 de 40» en la tira, y el número de Duplicados sin poner al día 10 s después de terminar).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Estado } from '@paila/core/estado'
import { ANALYSIS_VERSION } from '@paila/core/queue'
import type { Organizer } from '@paila/core/organizer'
import type { DupGroup, EstadoColeccion, GrupoCuenta, GrupoEstado, ScanStatus } from '@paila/shared/types'
import { avanceAnalisis, avanceDe } from '../apps/paila/ui/src/avanceAnalisis'
import { renglones } from '../apps/paila/ui/src/Estado.lista'
import { ARREGLAR, marcaDe } from '../apps/paila/ui/src/marco'
import { paraHacer } from '../apps/paila/ui/src/ParaHacer.lista'

const scan = (o: Partial<ScanStatus> = {}) => ({ job: 'analysis', running: true, paused: false, toProbe: 40, probed: 36, phase: 'Analizando…', ...o }) as ScanStatus
const g = (n: number | null, o: Partial<GrupoCuenta> = {}): GrupoCuenta => ({ n, filas: [], dejados: 0, ...o })
const estado = (grupos: Partial<Record<GrupoEstado, GrupoCuenta>> = {}, o: Partial<EstadoColeccion> = {}) => ({
  total: 40, escuchados: 0, hayVeredicto: false, escuchar: { de: 40, otros: [], faltan: 40, noSePudo: 0, filasFaltan: [], filasNoSePudo: [] },
  grupos: { repetidos: g(null, { espera: 'escuchando' }), internet: g(0), nombres: g(0), tapas: g(0), carpetas: g(0), sonido: g(null, { espera: 'escuchando' }), ...grupos }, ...o,
}) as EstadoColeccion
const dups = ARREGLAR.flat().find((p) => p.page === 'dups')!

describe('el Inicio dice el mismo avance que la tira, aunque el recuento sea viejo', () => {
  it('«36 de 40» en la tira, en el renglón «Análisis» y en «Para hacer»', () => {
    const s = scan(), a = avanceDe(s)
    expect([a.van, a.de, a.pct, a.faltan]).toEqual([36, 40, 90, 4])
    expect(renglones(estado(), { analizando: avanceAnalisis(s) })[0]).toMatchObject({ como: 'espera', texto: 'analizando: 36 de 40 temas' })
    expect(paraHacer({ scan: s, pendientes: 0, papelera: null, papeleraLibre: null, respaldos: [], carpetaRespaldos: 'x', carpetaOk: true, version: null, ahora: 0 } as never)[0].texto).toContain('36 de 40')
  })
  it('en pausa sigue diciendo por dónde va', () => {
    expect(renglones(estado(), { analizando: avanceAnalisis(scan({ paused: true })) })[0].texto).toBe('en pausa: 36 de 40 temas')
  })
  it('recién terminado, el recuento de antes no se da por cierto: se ve, y dice que está contando', () => {
    expect(avanceAnalisis(scan({ running: false }))).toBeNull()
    expect(renglones(estado({}, { viejo: true }))[0]).toMatchObject({ como: 'espera', texto: '0 de 40 temas, contando de nuevo…' })
    expect(renglones(estado({}, { escuchados: 36, escuchar: { de: 40, otros: [], faltan: 4, noSePudo: 0, filasFaltan: [], filasNoSePudo: [] } }))[0].texto).toBe('36 de 40 temas')
    // con casi todo escuchado va el último número, no «contando…» (el Inicio al abrir, 27/12)
    expect(renglones(estado({}, { viejo: true, total: 400, escuchados: 398, escuchar: { de: 400, otros: [], faltan: 2, noSePudo: 0, filasFaltan: [], filasNoSePudo: [] } }))[0].texto).toBe('398 de 400 temas · faltan escuchar 2')
  })
  it('la tira y «Para hacer» lo leen de ahí, no hacen su propia cuenta', () => {
    const lee = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src', f), 'utf8')
    for (const f of ['Tira.tsx', 'ParaHacer.lista.ts', 'Estado.lista.ts', 'Estado.tsx', 'Home.tsx']) expect(lee(f), f).not.toMatch(/\.probed|\.toProbe/)
  })
})

describe('Duplicados sin número todavía: la columna dice qué pasa, no queda vacía', () => {
  const marca = (e: EstadoColeccion, s: ScanStatus | null = null) => marcaDe(dups, e, renglones(e, { analizando: avanceAnalisis(s) }))!
  it('escuchando o contando: mirando', () => {
    expect(marca(estado(), scan())).toMatchObject({ n: null, lista: false, espera: 'mirando' })
    expect(marca(estado({ repetidos: g(null, { espera: 'calculando' }) }, { escuchados: 40 }))).toMatchObject({ espera: 'mirando' })
    expect(marca(estado({}, { viejo: true }))).toMatchObject({ espera: 'mirando' })
  })
  it('con el análisis en pausa o apagado no dice que mira: espera, y dice qué', () => {
    expect(marca(estado(), scan({ paused: true }))).toMatchObject({ espera: 'falta', dice: 'cuando PAILA termine de escuchar' })
    // apagado o detenido no está escuchando: no puede decir «cuando termine» (27/12)
    expect(marca(estado())).toMatchObject({ espera: 'falta', dice: 'falta analizar tu música' })
  })
  it('con número, el número', () => { expect(marca(estado({ repetidos: g(4) }, { escuchados: 40 }), scan())).toMatchObject({ n: 4 }); expect(marca(estado({ repetidos: g(4) })).espera).toBeUndefined() })
})

describe('al terminar de escuchar, el número llega sin esperar el respiro fijo', () => {
  let dir = '', db: Db
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-avance-')); db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
    const f = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 200, 'Ana', ?)")
    for (let i = 0; i < 40; i++) f.run(`A/Tema ${i}.mp3`, `Tema ${i}`)
  })
  afterEach(() => { vi.useRealTimers(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  const escuchar = (hasta: number) => db.prepare("INSERT OR IGNORE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, prints_at) SELECT id, ?, size, mtime, 'x', 'A', 'x' FROM files ORDER BY id LIMIT ?").run(ANALYSIS_VERSION, hasta)
  // la ventana de mentira: pide el estado cuando le avisan, como hooks/useEstado.ts. Contar cuesta 100 ms
  const armar = () => {
    let anda = true, avisos = 0
    const organizer = { plan: () => { vi.setSystemTime(Date.now() + 100); return { moves: [], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] } } } as unknown as Organizer
    const e: Estado = new Estado(db, { pathOf: () => null, organizer, respiro: 30_000, trabajando: () => anda, onCambio: () => { avisos++; ve = e.leer() }, buscarRepetidos: async () => [] as DupGroup[] })
    let ve = e.leer()
    return { pide: () => (ve = e.leer()), ve: () => ve, para: () => { anda = false }, avisos: () => avisos }
  }

  it('termina a los 5 s: a los pocos segundos están contados los temas y los duplicados', async () => {
    const v = armar()
    expect(v.ve().grupos.repetidos).toMatchObject({ n: null, espera: 'escuchando' })
    await vi.advanceTimersByTimeAsync(3000); escuchar(30); v.pide() // en el medio: queda programado el aviso de los 30 s
    expect(v.ve().escuchados).toBe(0)
    escuchar(40); v.para()
    await vi.advanceTimersByTimeAsync(100); v.pide() // la ventana pide al terminar
    await vi.advanceTimersByTimeAsync(3000)
    expect(v.ve().escuchados).toBe(40)
    expect(v.ve().viejo).toBeUndefined()
    expect(v.ve().grupos.repetidos.n).toBe(0)
  })
  it('la ventana pide justo antes de que se pueda contar: el aviso se adelanta, no queda el de los 30 s', async () => {
    const v = armar()
    await vi.advanceTimersByTimeAsync(500); escuchar(30); v.pide()
    escuchar(40); v.para(); v.pide() // todavía no pasó lo que pide el costo de contar
    expect(v.ve().escuchados).toBe(0)
    await vi.advanceTimersByTimeAsync(3000)
    expect(v.ve().escuchados).toBe(40)
    expect(v.ve().grupos.repetidos.n).toBe(0)
  })
  it('mientras escucha no se cuenta con cada tema: una sola vez por respiro', async () => {
    const v = armar()
    for (let i = 1; i <= 20; i++) { escuchar(i); await vi.advanceTimersByTimeAsync(1000); v.pide() }
    expect(v.ve()).toMatchObject({ escuchados: 0, viejo: true })
    await vi.advanceTimersByTimeAsync(11_000)
    expect(v.ve().escuchados).toBe(20)
    expect(v.avisos()).toBe(1)
  })
})
