// Mediciones de los dos arreglos del 26/12 (core/fecha-archivo.ts y core/mismo-tema.ts), con una biblioteca inventada en %TEMP%:
//   node scripts/run-ts.mjs scripts/medir-mismo-tema.ts tags [--temas 200]     aplicar tags a N temas y escanear: cuántos se vuelven a leer y a analizar
//   node scripts/run-ts.mjs scripts/medir-mismo-tema.ts mudar [--temas 300] [--segundos 240] [--renombrar]    una carpeta entera copiada a otro lado (otra fecha) y borrada del original: cuánto tarda el escaneo y cuántos reconecta
//   node scripts/run-ts.mjs scripts/medir-mismo-tema.ts escanear [--temas 100000]   una biblioteca sin cambios (archivos vacíos y filas ya puestas, 1 de cada 100 desaparecida): cuánto tarda el escaneo
// No toca nada fuera de su carpeta temporal, que borra al terminar. Usa solo lo que ya existía antes de los arreglos, para poder
// correrlo también con el código de antes y comparar.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Changes } from '@paila/core/changes'
import { pcmHash } from '@paila/core/audiohash'
import { ANALYSIS_VERSION } from '@paila/core/queue'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const modo = process.argv[2], N = Number(arg('--temas', modo === 'tags' ? '200' : modo === 'escanear' ? '100000' : '300')), SEG = Number(arg('--segundos', '1'))
const RENOMBRAR = process.argv.includes('--renombrar') // además de la fecha, cambia el nombre: solo queda el sonido
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-medir-'))
const M = (...p: string[]) => path.join(dir, 'M', ...p)
const ms = (t: number) => `${Math.round(performance.now() - t)} ms`

async function armar() {
  fs.mkdirSync(M('Disco'), { recursive: true })
  // temas distintos (otra frecuencia), del mismo largo y bitrate fijo: pesan y duran lo mismo, como un disco de MP3 a 320 o de WAV
  for (let i = 0; i < N; i++) execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${200 + i}:duration=${SEG}`, '-b:a', '128k', M('Disco', `tema ${String(i).padStart(4, '0')}.mp3`)])
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  // analizados, con su huella del sonido (como los deja la cola del análisis: con el tamaño y la fecha de la fila)
  const ins = lib.db.prepare(`INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, audio_md5, audio_size, audio_mtime, prints_at, grade) SELECT id, ?, size, mtime, 'x', ?, size, mtime, 'x', 'A' FROM files WHERE id = ?`)
  for (const r of lib.db.prepare('SELECT id FROM files').all() as { id: number }[]) ins.run(ANALYSIS_VERSION, await pcmHash(ffmpeg, lib.trackPath(r.id)!), r.id)
  return lib
}

async function tags() {
  const lib = await armar()
  const ids = (lib.db.prepare('SELECT id FROM files').all() as { id: number }[]).map((r) => r.id)
  const ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  ch.stage(ids, 'album', 'Medición')
  const r = await ch.apply()
  let t = performance.now()
  const s = await lib.scan()
  console.log(`aplicar tags a ${N} (fallaron ${r.failed.length}) y escanear: se volvieron a leer ${s.toProbe}, quedaron para analizar de nuevo ${lib.pendingAnalysis()} (escaneo: ${ms(t)})`)
  t = performance.now()
  const u = await ch.undo(r.batchId!)
  const s2 = await lib.scan()
  console.log(`deshacer (fallaron ${u.failed.length}) y escanear: se volvieron a leer ${s2.toProbe}, quedaron para analizar de nuevo ${lib.pendingAnalysis()}`)
  lib.close()
}

async function mudar() {
  const lib = await armar()
  const pl = lib.db.prepare("SELECT COUNT(*) AS n FROM files WHERE missing_at IS NULL").get() as { n: number }
  // copiar y borrar, como al pasar la carpeta a otro disco: mismo contenido, otra fecha, otro nombre de carpeta
  fs.cpSync(M('Disco'), M('En otro disco'), { recursive: true })
  if (RENOMBRAR) fs.readdirSync(M('En otro disco')).forEach((n, i, l) => fs.renameSync(M('En otro disco', n), M('En otro disco', `cambiado ${l.length - i}.mp3`)))
  const ahora = new Date()
  for (const n of fs.readdirSync(M('En otro disco'))) fs.utimesSync(M('En otro disco', n), ahora, ahora)
  fs.rmSync(M('Disco'), { recursive: true })
  const t = performance.now()
  const s = await lib.scan()
  const q = lib.db.prepare("SELECT SUM(missing_at IS NULL) AS vivos, SUM(missing_at IS NOT NULL) AS faltan, COUNT(*) AS filas FROM files").get() as Record<string, number>
  console.log(`${N} temas de ${SEG} s movidos con otra fecha${RENOMBRAR ? ' y otro nombre' : ''} (había ${pl.n}): el escaneo tardó ${ms(t)}; filas ${q.filas}, a la vista ${q.vivos}, desaparecidos ${q.faltan}. ${s.phase}`)
  // ¿cada fila quedó con SU archivo? La huella guardada tiene que ser la del archivo que tiene ahora
  let mal = 0
  for (const r of lib.db.prepare('SELECT f.id, a.audio_md5 AS md5 FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.missing_at IS NULL').all() as { id: number; md5: string }[]) if (await pcmHash(ffmpeg, lib.trackPath(r.id)!) !== r.md5) mal++
  console.log(`filas que quedaron con la historia de OTRO tema: ${mal}`)
  lib.close()
}

async function escanear() {
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  fs.mkdirSync(M(), { recursive: true })
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  const root = (lib.db.prepare('SELECT id FROM roots').get() as { id: number }).id
  const ins = lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, duration, missing_at, probed_at) VALUES (?, ?, ?, ?, 'musica', 'mp3', ?, ?, 'x')")
  lib.db.exec('BEGIN')
  for (let i = 0; i < N; i++) {
    const rel = `Carpeta ${String(Math.floor(i / 200)).padStart(4, '0')}/tema ${i}.mp3`
    if (i % 200 === 0) fs.mkdirSync(M(path.dirname(rel)), { recursive: true })
    // 1 de cada 100 no está en el disco: un desaparecido de antes, que el escaneo mira si reconecta
    if (i % 100 === 99) { ins.run(root, rel, 5_000_000 + (i % 50), 1_700_000_000_000 + i, 200 + (i % 300), '2026-01-01'); continue }
    fs.writeFileSync(M(rel), '')
    ins.run(root, rel, 0, Math.round(fs.statSync(M(rel)).mtimeMs), 200 + (i % 300), null)
  }
  lib.db.exec('COMMIT')
  const veces: number[] = []
  let fase = ''
  for (let k = 0; k < 5; k++) { const t = performance.now(); const s = await lib.scan(); veces.push(Math.round(performance.now() - t)); fase = `${s.phase} (a leer: ${s.toProbe})` }
  console.log(`${N} temas sin cambios, 5 escaneos: ${veces.join(', ')} ms (la mediana: ${[...veces].sort((a, b) => a - b)[2]} ms). ${fase}`)
  lib.close()
}

try { await (modo === 'tags' ? tags() : modo === 'escanear' ? escanear() : mudar()) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
