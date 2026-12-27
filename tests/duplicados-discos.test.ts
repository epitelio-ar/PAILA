// Duplicados y Ordenar no sacan solos un tema que es parte de un disco (E179, paso 3): de punta a punta, de la búsqueda a lo que
// Ordenar suma sola, con una base armada a mano (sin audio: el «mismo sonido exacto» lo da la huella del audio guardada). El caso:
// un disco entero adentro de otro más grande (el mono solo, y el mono con el estéreo), más copias sueltas. Nombres inventados.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findDuplicates } from '@paila/core/duplicates'
import { Library } from '@paila/core/library'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { CRITERIO } from '@paila/core/identidad/politica'
import { armarRepetidos } from '@paila/core/revision-armar'
import { dejarComoEsta } from '@paila/core/estado-dejar'
import { guardarResultado, proponerPapelera, propuestas } from '@paila/core/propuestas'
import type { DupGroup } from '@paila/shared/types'

let dir: string, lib: Library
const ids = new Map<string, number>()
const id = (rel: string) => ids.get(rel)!
const tildados = (g: DupGroup[]) => g.filter((x) => x.level !== 'version' && !x.decidir && x.keep != null)
const sacan = (g: DupGroup[]) => tildados(g).flatMap((x) => x.items.filter((i) => i.id !== x.keep).map((i) => i.rel))
const buscar = () => findDuplicates(lib.db, () => null)
const grupoDe = (g: DupGroup[], rel: string, nivel?: string) => g.find((x) => (!nivel || x.level === nivel) && x.items.some((i) => i.rel === rel))

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-dupdiscos-'))
  lib = new Library(path.join(dir, 'paila.db'), null)
  fs.mkdirSync(path.join(dir, 'M'))
  const root = await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  const ins = lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, artist, title, album, channels, sample_rate, bits, probed_at) VALUES (?, ?, ?, 1, 'musica', ?, ?, 'Los Inventados', ?, ?, 2, 44100, 16, '2026-12-26')")
  const an = lib.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, audio_size, audio_mtime, analyzed_at, grade, audio_md5, stereo_corr) VALUES (?, 1, ?, 1, ?, 1, '2026-12-26', 'A', ?, ?)")
  let size = 1000
  const tema = (rel: string, title: string, album: string | null, md5: string, dur: number, corr = 0.4) => {
    const n = size++
    const i = Number(ins.run(root.id, rel, n, rel.split('.').pop()!, dur, title, album).lastInsertRowid)
    an.run(i, n, n, md5, corr)
    ids.set(rel, i)
  }
  const TEMAS = ['Amanecer', 'Mediodía', 'Siesta', 'Atardecer']
  // el disco en mono, solo; y la edición con el mono y el estéreo: su mitad mono es el mismo audio, bit a bit
  TEMAS.forEach((t, k) => tema(`Los Inventados/Días (Mono)/${t} (Mono).flac`, `${t} (Mono)`, 'Días (Mono)', `mono-${k}`, 200 + k, 1))
  TEMAS.forEach((t, k) => tema(`Los Inventados/Días (Mono y Estéreo)/${t} (Mono).flac`, `${t} (Mono)`, 'Días (Mono y Estéreo)', `mono-${k}`, 200 + k, 1))
  TEMAS.forEach((t, k) => tema(`Los Inventados/Días (Mono y Estéreo)/${t}.flac`, t, 'Días (Mono y Estéreo)', `estereo-${k}`, 200 + k))
  // una copia suelta de un tema del disco, idéntica; y una copia «(1)» adentro del mismo disco
  tema('Descargas/Siesta (Mono).flac', 'Siesta (Mono)', 'Días (Mono)', 'mono-2', 202, 1)
  tema('Los Inventados/Días (Mono y Estéreo)/Atardecer (1).flac', 'Atardecer', 'Días (Mono y Estéreo)', 'estereo-3', 203)
  // lo claro: el mismo tema suelto, dos veces
  tema('Descargas/Suelto.flac', 'Suelto', null, 'suelto', 180)
  tema('Pendrive/Suelto.flac', 'Suelto', null, 'suelto', 180)
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('Duplicados no saca solo un tema que es parte de un disco', () => {
  it('un disco entero adentro de otro: nada tildado, todo a «Para mirar» con su motivo', async () => {
    const g = await buscar()
    // de adentro de las dos carpetas de disco solo puede salir la copia «(1)», que tiene su gemela ahí mismo
    expect(sacan(g).filter((r) => r.startsWith('Los Inventados/') && !r.endsWith('(1).flac'))).toEqual([])
    const mirar = grupoDe(g, 'Los Inventados/Días (Mono)/Amanecer (Mono).flac')!
    expect(mirar).toMatchObject({ decidir: true, keep: null, level: 'probable', why: 'es parte de un disco: PAILA no lo saca sola' })
    expect(mirar.items.map((i) => i.rel).sort()).toEqual(['Los Inventados/Días (Mono y Estéreo)/Amanecer (Mono).flac', 'Los Inventados/Días (Mono)/Amanecer (Mono).flac'])
  })
  it('la mezcla mono y la estéreo del mismo tema no se juntan como repetidas', async () => {
    const g = await buscar()
    expect(g.some((x) => x.level !== 'version' && x.items.some((i) => i.rel.endsWith('/Amanecer.flac')) && x.items.some((i) => i.rel.endsWith('/Amanecer (Mono).flac')))).toBe(false)
  })
  it('la copia suelta de un tema del disco sí sale, y queda la del disco', async () => {
    const g = tildados(await buscar()).find((x) => x.items.some((i) => i.rel === 'Descargas/Siesta (Mono).flac'))!
    expect(g.items.find((i) => i.id === g.keep)!.rel).toMatch(/^Los Inventados\/Días/)
    expect(g.items.filter((i) => i.id !== g.keep).map((i) => i.rel)).toEqual(['Descargas/Siesta (Mono).flac'])
  })
  it('la copia idéntica adentro del mismo disco («Atardecer (1)») sale: el disco no pierde ningún tema', async () => {
    const g = tildados(await buscar()).find((x) => x.items.some((i) => i.rel.endsWith('Atardecer (1).flac')))!
    expect(g.items.map((i) => i.rel).sort()).toEqual(['Los Inventados/Días (Mono y Estéreo)/Atardecer (1).flac', 'Los Inventados/Días (Mono y Estéreo)/Atardecer.flac'])
  })
  it('lo claro sigue tildado: el mismo tema suelto, dos veces', async () => {
    expect(sacan(await buscar()).filter((r) => r.endsWith('Suelto.flac'))).toHaveLength(1)
  })
})

describe('Ordenar suma sola solo lo que llegó tildado', () => {
  it('a la lista para la papelera van las tres copias claras y ningún tema que le falte a un disco', async () => {
    guardarRepetidos(lib.db, await buscar())
    armarRepetidos(lib.db)
    const van = propuestas(lib.db, 'papelera').map((p) => [...ids].find(([, i]) => i === p.fileId)![0]).sort()
    expect(van).toHaveLength(3)
    expect(van).toContain('Descargas/Siesta (Mono).flac')
    expect(van.filter((r) => r.endsWith('Suelto.flac'))).toHaveLength(1)
    expect(van.filter((r) => r.includes('Atardecer'))).toHaveLength(1)
  })
  it('«Dejar así» en un grupo entero: no vuelve, ni después de buscar de nuevo', async () => {
    const a = id('Los Inventados/Días (Mono)/Amanecer (Mono).flac'), b = id('Los Inventados/Días (Mono y Estéreo)/Amanecer (Mono).flac')
    dejarComoEsta(lib.db, 'repetidos', [a, b])
    expect(repetidosAlDia(lib.db)!.grupos.some((g) => g.level !== 'version' && g.items.some((i) => i.id === a))).toBe(false)
    guardarRepetidos(lib.db, await buscar())
    expect(repetidosAlDia(lib.db)!.grupos.some((g) => g.level !== 'version' && g.items.some((i) => i.id === a))).toBe(false)
    dejarComoEsta(lib.db, 'repetidos', [a, b], false)
  })
  it('lo que devolviste de la papelera a mano no se propone ni se pregunta de nuevo; deshacer la tanda entera sí se vuelve a proponer', async () => {
    const queda = id('Descargas/Suelto.flac'), otro = id('Pendrive/Suelto.flac')
    const [k, s] = sacan(await buscar()).includes('Pendrive/Suelto.flac') ? [queda, otro] : [otro, queda]
    const log = lib.db.prepare("INSERT INTO trash_log (batch_id, file_id, orig_rel, trash_rel, reason, kept_id, created_at, restored_at) VALUES (?, ?, 'x', 'y', 'Duplicados', ?, '2026-12-26', ?)")
    // una tanda de un solo archivo, devuelta entera: es un Deshacer, no dice «este lo quiero»
    log.run(1, s, k, '2026-12-26T10:00:00.000Z')
    expect(sacan(await buscar()).filter((r) => r.endsWith('Suelto.flac'))).toHaveLength(1)
    // de una tanda de dos volvió solo ese: lo eligió la persona
    lib.db.prepare('DELETE FROM trash_log').run()
    log.run(2, s, k, '2026-12-26T11:00:00.000Z'); log.run(2, id('Descargas/Siesta (Mono).flac'), k, null)
    const g = await buscar()
    expect(sacan(g).filter((r) => r.endsWith('Suelto.flac'))).toEqual([])
    guardarRepetidos(lib.db, g)
    expect(repetidosAlDia(lib.db)!.grupos.some((x) => x.items.some((i) => i.rel === 'Pendrive/Suelto.flac'))).toBe(false)
    lib.db.prepare('DELETE FROM trash_log').run()
    dejarComoEsta(lib.db, 'repetidos', [k, s], false)
    lib.db.prepare("DELETE FROM settings WHERE key = 'repetidos.devueltos'").run()
  })
  it('lo que guardó un criterio anterior no se muestra, y lo que PAILA había sumado sola con ese criterio sale de la lista', async () => {
    const viejos = await buscar()
    guardarResultado(lib.db, 'repetidos', { grupos: viejos, versiones: {} }) // sin número de criterio: como lo guardaba la versión de antes
    expect(repetidosAlDia(lib.db)).toBeNull()
    proponerPapelera(lib.db, [{ id: id('Los Inventados/Días (Mono)/Mediodía (Mono).flac'), kept: id('Los Inventados/Días (Mono y Estéreo)/Mediodía (Mono).flac') }], 'Duplicados') // idioma-ok: el motivo guardado
    lib.db.prepare("UPDATE propuestas SET dato = json_remove(dato, '$.criterio')").run() // como lo guardaba la versión de antes
    armarRepetidos(lib.db)
    expect(propuestas(lib.db, 'papelera').some((p) => p.fileId === id('Los Inventados/Días (Mono)/Mediodía (Mono).flac'))).toBe(false)
    expect(CRITERIO).toBeGreaterThan(1)
  })
})
