// La fecha de un archivo se toma y se compara de una sola forma (core/fecha-archivo.ts). Antes se guardaba redondeada en unos
// lugares (el escaneo) y con decimales en otros (aplicar y deshacer tags, las huellas), y se comparaba por igualdad: después de
// cada cambio de tags, el escaneo siguiente volvía a leer ese tema y el análisis se repetía entero. Acá: aplicar, deshacer y
// escanear no dejan nada para leer ni para analizar de nuevo; una base con las dos formas mezcladas (las de antes, o una que se
// volvió a abrir con una PAILA anterior) tampoco; y un cambio de verdad se sigue viendo.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { huellaVigente } from '@paila/core/db'
import { findFfprobe } from '@paila/core/probe'
import { Changes } from '@paila/core/changes'
import { ANALYSIS_VERSION } from '@paila/core/queue'
import { pendingDjTags, refreshDjTags } from '@paila/core/djtag'
import { pcmHash } from '@paila/core/audiohash'
import { fechaDeStat, mismaVersion, versionDe } from '@paila/core/fecha-archivo'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir = '', lib: Library, ch: Changes
const M = (n = '') => path.join(dir, 'M', n)
const NOMBRES = ['a.mp3', 'b.flac', 'c.mp3']
const ids = () => (lib.db.prepare('SELECT id FROM files ORDER BY rel_path').all() as { id: number }[]).map((r) => r.id)
const pathOf = (i: number) => lib.trackPath(i)
/** Todo analizado y con su huella, como lo deja la cola (core/queue.ts): con el tamaño y la fecha que tiene la fila. */
async function analizar() {
  for (const i of ids()) {
    const v = versionDe(pathOf(i)!)!
    lib.db.prepare(`INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, audio_md5, audio_size, audio_mtime, prints_at, grade)
      SELECT id, ?, size, mtime, 'x', ?, ?, ?, 'x', 'A' FROM files WHERE id = ?
      ON CONFLICT (file_id) DO UPDATE SET src_size = excluded.src_size, src_mtime = excluded.src_mtime, audio_md5 = excluded.audio_md5, audio_size = excluded.audio_size, audio_mtime = excluded.audio_mtime`)
      .run(ANALYSIS_VERSION, await pcmHash(ffmpeg, pathOf(i)!), v.size, v.mtime, i)
  }
  await refreshDjTags(lib.db, pathOf)
}
const alDia = async () => { const s = await lib.scan(); expect(s.nada === true, 'sin nada para leer, el escaneo lo dice').toBe(s.toProbe === 0); return { leidos: s.toProbe, analizar: lib.pendingAnalysis(), bpmYTono: pendingDjTags(lib.db, pathOf) } }
const NADA = { leidos: 0, analizar: 0, bpmYTono: 0 }
const vigentes = () => (lib.db.prepare(`SELECT COUNT(*) AS n FROM files f JOIN analysis a ON a.file_id = f.id WHERE a.audio_md5 IS NOT NULL AND ${huellaVigente('a', 'f')}`).get() as { n: number }).n

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-fecha-'))
  fs.mkdirSync(M())
  NOMBRES.forEach((n, k) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${300 + 100 * k}:duration=1`, M(n)]))
  lib = new Library(path.join(dir, 'paila.db'), ffprobe); ch = new Changes(lib.db, pathOf, ffmpeg, path.join(dir, 'resguardo'))
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await analizar()
})
afterAll(() => { lib?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la fecha de un archivo, de una sola forma', () => {
  it('los archivos de la prueba tienen la fecha con decimales (si no, la prueba no prueba nada)', () => {
    // NTFS y APFS guardan fracciones de milisegundo; en un disco que no (exFAT, FAT) la falla no se veía
    const conDecimales = NOMBRES.filter((n) => !Number.isInteger(fs.statSync(M(n)).mtimeMs))
    if (!conDecimales.length) for (const n of NOMBRES) { const t = Math.floor(Date.now() / 1000) + 0.1234567; fs.utimesSync(M(n), t, t) }
    expect(NOMBRES.filter((n) => !Number.isInteger(fs.statSync(M(n)).mtimeMs)).length).toBeGreaterThan(0)
  })

  it('aplicar tags y escanear: no se vuelve a leer ni a analizar ningún tema, ni su BPM y tono', async () => {
    expect(await alDia()).toEqual(NADA)
    ch.stage(ids(), 'album', 'El Bordo')
    const r = await ch.apply()
    expect(r.failed).toEqual([])
    expect(await alDia()).toEqual(NADA)
    // y todo lo guardado quedó con la fecha entera, la misma que ve el escaneo
    const guardadas = lib.db.prepare('SELECT f.mtime AS a, n.src_mtime AS b, n.audio_mtime AS c, d.mtime AS d FROM files f JOIN analysis n ON n.file_id = f.id JOIN file_djtag d ON d.file_id = f.id').all() as Record<string, number>[]
    for (const g of guardadas) expect(Object.values(g).every((x) => Number.isInteger(x) && x === g.a)).toBe(true)
  })

  it('deshacer después de un escaneo: anda, y tampoco deja nada para leer ni analizar', async () => {
    ch.stage(ids(), 'title', 'Uno')
    const r = await ch.apply()
    expect(await alDia()).toEqual(NADA)
    expect((await ch.undo(r.batchId!)).failed).toEqual([])
    expect(await alDia()).toEqual(NADA)
  })

  it('la huella del sonido guardada sigue valiendo para el próximo guardado (no decodifica el original de nuevo)', async () => {
    expect(vigentes()).toBe(NOMBRES.length)
    for (const i of ids()) expect(mismaVersion(versionDe(pathOf(i)!)!, lib.db.prepare('SELECT audio_size AS size, audio_mtime AS mtime FROM analysis WHERE file_id = ?').get(i) as { size: number; mtime: number })).toBe(true)
  })

  it('una base con fechas de las dos formas (de antes, o después de volver a abrirla con una PAILA anterior): el escaneo no lee ni analiza nada', async () => {
    const [a, b, c] = ids()
    const exacta = (i: number) => fs.statSync(pathOf(i)!).mtimeMs
    expect(Number.isInteger(exacta(a))).toBe(false)
    // a: recién aplicado con la versión vieja (todo con decimales). b: aplicado y después escaneado (la fila redonda, el análisis
    // con decimales: el estado en que se repetía el análisis). c: como lo dejaba un escaneo y un análisis común (la huella con decimales).
    lib.db.prepare('UPDATE files SET mtime = ? WHERE id = ?').run(exacta(a), a)
    for (const i of [a, b]) lib.db.prepare('UPDATE analysis SET src_mtime = ?, audio_mtime = ? WHERE file_id = ?').run(exacta(i), exacta(i), i)
    lib.db.prepare('UPDATE analysis SET audio_mtime = ? WHERE file_id = ?').run(exacta(c), c)
    for (const i of [a, b]) lib.db.prepare('UPDATE file_djtag SET mtime = ? WHERE file_id = ?').run(exacta(i), i)
    expect(await alDia()).toEqual(NADA)
    expect(vigentes()).toBe(NOMBRES.length)
    // y aplicar encima de eso tampoco deja nada pendiente
    ch.stage([a, b, c], 'genre', 'Rock')
    expect((await ch.apply()).failed).toEqual([])
    expect(await alDia()).toEqual(NADA)
  })

  it('un cambio de verdad se sigue viendo: otro programa toca el archivo y se vuelve a leer y a analizar', async () => {
    const [a] = ids(), file = pathOf(a)!
    const st = fs.statSync(file)
    fs.utimesSync(file, st.atime, new Date(fechaDeStat(st) + 2000)) // dos segundos: lo que distingue hasta un disco FAT
    expect(await alDia()).toEqual({ leidos: 1, analizar: 1, bpmYTono: 1 })
    await analizar()
    // y una fecha más vieja también es un cambio (volvió una copia de antes)
    fs.utimesSync(file, st.atime, new Date(fechaDeStat(st) - 86_400_000))
    expect((await alDia()).leidos).toBe(1)
    await analizar()
  })
})
