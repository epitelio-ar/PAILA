// La revisión de los FLAC por dentro (V24e, core/flac-suma.ts): se lee la suma guardada en el FLAC, se compara con la del audio
// (con ffmpeg, en el mismo formato que usa FLAC: 16 y 24 bits), un FLAC con bytes rotos da «mal» y sale como dañado en la tabla,
// lo que cambió o pasó un mes se vuelve a revisar, y la tanda se frena cuando la compu deja de estar quieta.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { CADA_DIAS, FLAGS_CON_SUMA, flacsPendientes, formatoDeLaSuma, guardarRevision, leerSumaFlac, resumenFlac, revisarFlac, revisarTanda, type FlacPendiente } from '@paila/core/flac-suma'
import { PROBLEM_TESTS } from '@paila/shared/trackinfo'
import type { Track } from '@paila/shared/types'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string
const f = (n: string) => path.join(dir, n)
const armar = (n: string, args: string[]) => { const r = spawnSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-ac', '2', ...args, f(n)]); if (r.status !== 0) throw new Error(String(r.stderr)) }

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-flac-suma-'))
  armar('a16.flac', ['-sample_fmt', 's16'])
  armar('a24.flac', ['-sample_fmt', 's32', '-bits_per_raw_sample', '24'])
  // el mismo de 16 bits con bytes pisados en el medio del audio (como un disco que falló)
  const b = fs.readFileSync(f('a16.flac')); b.fill(0x55, Math.floor(b.length / 2), Math.floor(b.length / 2) + 200); fs.writeFileSync(f('roto.flac'), b)
  // con la suma en cero (un programa que no la pone)
  const c = fs.readFileSync(f('a16.flac')); c.fill(0, 8 + 18, 8 + 34); fs.writeFileSync(f('sinsuma.flac'), c)
  // con una etiqueta ID3 delante (algunos programas la ponen)
  const id3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 20]), Buffer.alloc(20)])
  fs.writeFileSync(f('id3.flac'), Buffer.concat([id3, fs.readFileSync(f('a16.flac'))]))
  fs.writeFileSync(f('nada.flac'), 'esto no es un flac')
})
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }) })

describe('la suma guardada en el FLAC', () => {
  it('lee los bits, los canales y la suma; sin suma o sin FLAC, lo dice', () => {
    const a = leerSumaFlac(f('a16.flac'))!
    expect(a.bits).toBe(16); expect(a.canales).toBe(2); expect(a.muestras).toBeGreaterThan(0); expect(a.md5).toMatch(/^[0-9a-f]{32}$/)
    expect(leerSumaFlac(f('a24.flac'))!.bits).toBe(24)
    expect(leerSumaFlac(f('sinsuma.flac'))!.md5).toBeNull()
    expect(leerSumaFlac(f('id3.flac'))!.md5).toBe(a.md5)
    expect(leerSumaFlac(f('nada.flac'))).toBeNull()
    expect(leerSumaFlac(f('no-existe.flac'))).toBeNull()
  })
  it('el formato de la comparación es el de FLAC (y 12 o 20 bits no se comparan)', () => {
    expect(formatoDeLaSuma(16)).toBe('s16le'); expect(formatoDeLaSuma(24)).toBe('s24le'); expect(formatoDeLaSuma(20)).toBeNull()
  })
})

describe('revisar un FLAC', () => {
  it('sano en 16 y 24 bits (también con ID3 delante): bien', async () => {
    expect((await revisarFlac(ffmpeg, f('a16.flac'))).estado).toBe('bien')
    expect((await revisarFlac(ffmpeg, f('a24.flac'))).estado).toBe('bien')
    expect((await revisarFlac(ffmpeg, f('id3.flac'))).estado).toBe('bien')
  })
  it('con bytes rotos: mal; sin suma: sinSuma; lo que no es FLAC: noSe', async () => {
    expect((await revisarFlac(ffmpeg, f('roto.flac'))).estado).toBe('mal')
    expect((await revisarFlac(ffmpeg, f('sinsuma.flac'))).estado).toBe('sinSuma')
    expect((await revisarFlac(ffmpeg, f('nada.flac'))).estado).toBe('noSe')
  })
  it('cortado a mitad de camino: noSe (no se anota y se reintenta)', async () => {
    const c = new AbortController(); c.abort()
    expect((await revisarFlac(ffmpeg, f('a24.flac'), c.signal)).estado).toBe('noSe')
  })
})

describe('qué falta revisar y cómo se ve', () => {
  let db: Db
  const ins = (id: number, ext = 'flac', size = 100, mtime = 1) => db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, title) VALUES (?, 1, ?, ?, ?, 'musica', ?, 'x')").run(id, `${id}.${ext}`, size, mtime, ext)
  beforeAll(() => {
    db = openDb(':memory:')
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    ins(1); ins(2); ins(3); ins(4, 'mp3')
    db.prepare("INSERT INTO analysis (file_id, flags, version, src_size, src_mtime, analyzed_at) VALUES (1, ?, 1, 100, 1, ''), (2, ?, 1, 100, 1, '')").run('clipping', null)
  })
  it('solo los FLAC; lo revisado no vuelve hasta que cambia o pasa un mes', () => {
    expect(flacsPendientes(db, [1]).map((p) => p.id)).toEqual([1, 2, 3])
    const ahora = Date.parse('2026-12-14T03:00:00Z')
    guardarRevision(db, { id: 1, size: 100, mtime: 1 }, { estado: 'mal', detalle: 'Invalid data' }, new Date(ahora))
    guardarRevision(db, { id: 2, size: 100, mtime: 1 }, { estado: 'bien' }, new Date(ahora))
    guardarRevision(db, { id: 3, size: 100, mtime: 1 }, { estado: 'noSe' }, new Date(ahora))
    expect(flacsPendientes(db, [1], 50, ahora).map((p) => p.id)).toEqual([3])
    expect(flacsPendientes(db, [1], 50, ahora + (CADA_DIAS + 1) * 86_400_000).map((p) => p.id)).toEqual([3, 1, 2])
    db.prepare('UPDATE files SET size = 101 WHERE id = 2').run()
    expect(flacsPendientes(db, [1], 50, ahora).map((p) => p.id)).toEqual([3, 2])
    expect(resumenFlac(db, [1], ahora)).toEqual({ flac: 3, revisados: 1, mal: 1, sinSuma: 0, faltan: 2 })
    expect(flacsPendientes(db, [])).toEqual([])
  })
  it('el que dio mal sale «Dañado» en la tabla (y deja de salir si el archivo cambia)', () => {
    const flags = (id: number) => (db.prepare(`SELECT ${FLAGS_CON_SUMA} AS flags FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?`).get(id) as { flags: string | null }).flags
    expect(flags(1)).toBe('clipping,damaged,flac_suma')
    expect(PROBLEM_TESTS.damaged({ flags: flags(1) } as unknown as Track)).toBe(true)
    expect(flags(3)).toBeNull()
    db.prepare('UPDATE files SET mtime = 2 WHERE id = 1').run()
    expect(flags(1)).toBe('clipping')
  })
  it('las consultas de la tabla, Duplicados y la ficha usan las marcas con la revisión', () => {
    for (const a of ['packages/core/library.ts', 'packages/core/tableindex.ts', 'packages/core/duplicates.ts']) expect(fs.readFileSync(path.join(__dirname, '..', a), 'utf8')).toContain('FLAGS_CON_SUMA')
  })
})

describe('la tanda de noche', () => {
  it('revisa de a uno y para apenas la compu deja de estar quieta', async () => {
    const cola: FlacPendiente[] = [1, 2, 3, 4].map((id) => ({ id, size: 1, mtime: 1 }))
    const hechos: number[] = []
    let quieta = true
    const n = await revisarTanda({
      pendientes: () => cola.filter((p) => !hechos.includes(p.id)),
      revisar: async (p) => { if (p.id === 2) quieta = false; return { estado: 'bien' } },
      guardar: (p) => { hechos.push(p.id) },
      seguir: () => quieta,
      cortar: new AbortController().signal,
    })
    expect(n).toBe(2); expect(hechos).toEqual([1, 2])
  })
  it('lo que no se pudo revisar no se repite en la misma tanda', async () => {
    let veces = 0
    const n = await revisarTanda({ pendientes: () => [{ id: 9, size: 1, mtime: 1 }], revisar: async () => { veces++; return { estado: 'noSe' } }, guardar: () => {}, seguir: () => true, cortar: new AbortController().signal })
    expect(n).toBe(1); expect(veces).toBe(1)
  })
})
