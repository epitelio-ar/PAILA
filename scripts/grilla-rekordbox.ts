// Grilla de PAILA contra la de Rekordbox en la biblioteca real (pendiente "comparar la grilla con la de Rekordbox"). Toma
// de una COPIA de la base los temas que tienen la grilla que trajo Rekordbox (su análisis, tal cual vino), calcula la de
// PAILA igual que la app con la placa de video (Beat This!: 3 pedazos y el tema entero si el tempo no es parejo) y mide
// BPM, desfase, el 1 del compás y cuánto se corre a lo largo del tema. Lo que oyó Beat This! queda guardado por pedazo
// (`--cache`): al cambiar la regla de la grilla se vuelve a medir sin correr el modelo. Un juez aparte, sin Beat This!
// (flujo espectral y entradas de energía), dice qué grilla cae mejor en el audio. Solo lee la base y el audio.
// Uso: node scripts/run-ts.mjs scripts/grilla-rekordbox.ts --base <copia de paila.db> [--n 600] [--cache carpeta]
//      [--salida carpeta] [--modelos carpeta] [--hilos 6] [--parte 1/2] [--solo-cache]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DjData } from '@paila/core/djdata'
import { beatThisGrid, decodeMono, envelopes } from '@paila/core/analysis/gridscan'
import { BT_RATE, beatThisWindows, melSpectrogram, predict, readBeats } from '@paila/core/analysis/beatthis'
import { loadBeatThis } from '@paila/core/analysis/beatrun'
import { readMp3Start } from '@paila/core/analysis/mp3info'
import { gridBeats, nearestBeat, shiftGrid, type GridSegment } from '@paila/core/analysis/grid'
import { carpetaTrabajo, tomarTurnoAjeno } from './turnos.mjs'
import { claseBpm, grupoDe, juez, type Juicio } from './grilla-juez'
import { foldGridAnalysis, styleRange } from '@paila/core/analysis/gridfold'
import { bpmStyles } from '@paila/core/reanalysis'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base')
if (!base || /[\\/]AppData[\\/]Roaming[\\/]PAILA[\\/]/i.test(path.resolve(base))) { console.error('Uso: --base <COPIA de paila.db> (la real no)'); process.exit(2) }
const n = Number(arg('n', '600'))
const cache = arg('cache', path.join(carpetaTrabajo(), 'grilla-rekordbox', 'golpes'))!
const salida = arg('salida', path.join(carpetaTrabajo(), 'grilla-rekordbox'))!
const soloCache = process.argv.includes('--solo-cache')
// --despues: la grilla en la octava de la ficha o en el rango del género, como la guarda la app desde el arreglo del 08/12 (gridfold.ts)
const despues = process.argv.includes('--despues')
const [parte, partes] = (arg('parte', '1/1') ?? '1/1').split('/').map(Number)
fs.mkdirSync(cache, { recursive: true })
fs.mkdirSync(salida, { recursive: true })

const lib = new Library(base, findFfprobe())
const dj = new DjData(lib.db, (id) => lib.trackPath(id))
type Row = { id: number; genre: string | null; duration: number | null; size: number }
const all = lib.db.prepare(`SELECT f.id, f.genre, f.duration, f.size FROM dj_grid g JOIN files f ON f.id = g.file_id
  WHERE g.method = 'rekordbox' AND f.trashed_at IS NULL AND f.missing_at IS NULL AND f.excluded_at IS NULL AND f.duration BETWEEN 90 AND 720
  ORDER BY f.id`).all() as (Row & { rel_path?: string })[]
// temas de verdad: sin samples sueltos, loops ni las voces separadas (Rekordbox también los analizó)
const SUELTOS = /(^|[\\/_ .-])(no_vocals|vocals|sample ?packs?|samples?|loops?|stems?|acapellas?|_paila)([\\/_ .-]|$)/i
all.splice(0, all.length, ...all.filter((r) => !SUELTOS.test(lib.trackPath(r.id) ?? '')))
// muestra pareja por grupo de género: cada k-ésimo tema de cada grupo, con un piso de 40 por grupo
const byGroup = new Map<string, Row[]>()
for (const r of all) { const g = grupoDe(r.genre).grupo; byGroup.set(g, [...(byGroup.get(g) ?? []), r]) }
const sample: Row[] = []
for (const rs of byGroup.values()) {
  const k = Math.min(rs.length, Math.max(40, Math.round((n * rs.length) / all.length)))
  for (let i = 0; i < k; i++) sample.push(rs[Math.floor((i * rs.length) / k)])
}
sample.sort((a, b) => a.id - b.id)
const mine = sample.filter((_, i) => i % partes === parte - 1)
console.log(`${all.length} temas con grilla de Rekordbox; muestra de ${sample.length} (${[...byGroup].map(([g, r]) => `${g} ${r.length}`).join(', ')}); esta parte: ${mine.length}`)

// --app: la app con la placa de video calcula la grilla de la muestra en la copia y guarda lo que oyó Beat This! (dumps)
const dumps = path.join(salida, 'dumps')
if (process.argv.includes('--app')) { await conApp(); process.exit(0) }
if (!soloCache) tomarTurnoAjeno(`grilla contra Rekordbox, parte ${parte}/${partes}`)
const bt = soloCache || fs.existsSync(dumps) ? null : await loadBeatThis(arg('modelos', path.join(carpetaTrabajo(), 'modelos'))!, { threads: Number(arg('hilos', '6')) })
const out = path.join(salida, `medicion${despues ? '-despues' : ''}${partes > 1 ? `-${parte}` : ''}.jsonl`)
const styles = bpmStyles(lib.db)
const done = new Set<number>()
if (fs.existsSync(out) && !process.argv.includes('--de-nuevo')) {
  for (const l of fs.readFileSync(out, 'utf8').split('\n')) if (l) done.add(JSON.parse(l).id)
} else fs.writeFileSync(out, '')

for (const r of mine) {
  if (done.has(r.id)) continue
  const file = lib.trackPath(r.id)
  if (!file || !fs.existsSync(file)) continue
  const t0 = Date.now()
  try {
    const y = await decodeMono(ffmpeg, file, BT_RATE, undefined, undefined, true)
    const dur = y.length / BT_RATE
    const cfile = path.join(cache, `${r.id}-${r.size}.json`)
    const heard: Record<string, { beats: number[]; downbeats: number[] }> = fs.existsSync(cfile) ? JSON.parse(fs.readFileSync(cfile, 'utf8')) : {}
    let nuevo = false, sinCache = false
    const dfile = path.join(dumps, `${file.replace(/[\\/:*?"<>|]/g, '_').slice(-120)}.json`)
    const dump = fs.existsSync(dfile) ? JSON.parse(fs.readFileSync(dfile, 'utf8')) as { windows: [number, number][]; sparse: Heard; whole: Heard } : null
    const listen = async (ws: [number, number][]) => {
      if (dump) {
        if (JSON.stringify(ws) === JSON.stringify(dump.windows)) return dump.sparse
        if (ws.length > dump.windows.length) return dump.whole
      }
      const beats: number[] = [], downbeats: number[] = []
      for (const [from, len] of ws) {
        const key = `${from}:${len.toFixed(3)}`
        if (!heard[key]) {
          if (!bt) { sinCache = true; continue }
          const part = y.subarray(Math.floor(from * BT_RATE), Math.floor((from + len) * BT_RATE))
          const p = await predict(melSpectrogram(part, bt.fb), bt.model)
          const got = readBeats(p.beat, p.downbeat)
          heard[key] = { beats: got.beats.map((t) => +(t + from).toFixed(4)), downbeats: got.downbeats.map((t) => +(t + from).toFixed(4)) }
          nuevo = true
        }
        beats.push(...heard[key].beats); downbeats.push(...heard[key].downbeats)
      }
      return { beats, downbeats }
    }
    const env = envelopes(y, BT_RATE)
    const res = await beatThisGrid(dur, env, beatThisWindows(dur, 3), listen, true)
    if (nuevo) fs.writeFileSync(cfile, JSON.stringify(heard))
    if (sinCache) { console.log('· sin lo que oyó Beat This! guardado:', file); continue }
    const shift = dj.rbShift(r.id) // PAILA → tiempo de Rekordbox (MP3 de ffmpeg)
    const rb = dj.grids(r.id).find((g) => g.method === 'rekordbox')!.segments
    const rbOurs = shiftGrid(rb, -shift) // la de Rekordbox en el tiempo de PAILA, para el juez
    const rel = (lib.db.prepare('SELECT rel_path FROM files WHERE id = ?').get(r.id) as { rel_path: string }).rel_path
    const range = styleRange(r.genre, rel, styles)
    const card = (lib.db.prepare('SELECT bpm FROM analysis WHERE file_id = ?').get(r.id) as { bpm: number | null } | undefined)?.bpm ?? null
    const g = despues ? foldGridAnalysis(res, range.min, range.max, card).grid : res.grid
    const m = g ? medir(g.segments, rbOurs, dur) : null
    const j = juez(y, env, dur, g?.segments ?? null, rbOurs)
    const row = { id: r.id, file: lib.db.prepare('SELECT rel_path FROM files WHERE id = ?').get(r.id)!.rel_path, genre: r.genre, ...grupoDe(r.genre), dur: Math.round(dur),
      rbBpm: rbMain(rb), rbTramos: rb.length, pBpm: g?.bpm ?? null, pVariable: g?.variable ?? null, pTramos: g?.segments.length ?? 0, pErr: g?.errorMs ?? null,
      clase: g ? claseBpm(g.bpm, rbMain(rb)) : 'sin-grilla', ...m, juez: j, shiftMs: Math.round(shift * 1000), cabecera: mp3Kind(file), ms: Date.now() - t0 }
    fs.appendFileSync(out, JSON.stringify(row) + '\n')
    console.log(`${String(r.id).padStart(5)} ${path.basename(file).slice(0, 44).padEnd(44)} rb ${row.rbBpm} paila ${row.pBpm} ${row.clase} desfase ${m?.desfaseMs ?? '-'} uno ${m?.unoCorrido ?? '-'} corre ${m?.correMs ?? '-'} juez ${j.gana} ${row.ms} ms`)
  } catch (e) { console.log('✗', file, (e as Error).message) }
}

type Heard = { beats: number[]; downbeats: number[] }

async function conApp() {
  const { abrirApp } = await import('./conducir')
  lib.db.prepare("INSERT INTO settings (key, value) VALUES ('models_dir', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(arg('modelos', path.join(carpetaTrabajo(), 'modelos'))!)
  lib.db.prepare("DELETE FROM playlists WHERE name = 'grilla-rekordbox'").run()
  const pl = Number(lib.db.prepare("INSERT INTO playlists (name, kind, position, created_at) VALUES ('grilla-rekordbox', 'manual', 999, ?)").run(new Date().toISOString()).lastInsertRowid)
  // los que ya tienen lo que oyó Beat This! guardado no se repiten; el resto, mezclado (siempre igual), para que cortar la
  // corrida a mitad deje una muestra pareja
  const falta = sample.filter((r) => !fs.existsSync(path.join(dumps, `${(lib.trackPath(r.id) ?? '').replace(/[\\/:*?"<>|]/g, '_').slice(-120)}.json`)))
  const mezcla = (id: number) => (Math.imul(id, 2654435761) >>> 0) % 1000003
  falta.sort((a, b) => mezcla(a.id) - mezcla(b.id)).forEach((r, i) => lib.db.prepare('INSERT INTO playlist_items (playlist_id, file_id, position) VALUES (?, ?, ?)').run(pl, r.id, i))
  lib.db.close()
  process.env.PAILA_GRID_BEATS = dumps
  const soltar = tomarTurnoAjeno('grilla contra Rekordbox (placa de video)')
  const app = await abrirApp(path.dirname(path.resolve(base!)), { soloLectura: true, puerto: 9461, log: path.join(salida, 'app.log') })
  try {
    const plan = await app.js<{ tracks: number; seconds: number; engine: string }>(`window.paila.gridPlan(${pl}, true, true)`)
    console.log(`Plan: ${plan.tracks} temas, ${plan.engine}, estimado ${Math.round(plan.seconds / 60)} min`)
    const t0 = Date.now()
    await app.js(`(window.paila.gridRun(${pl}, true, true).then((r) => (window.__done = r), (e) => (window.__done = { error: String(e) })), 1)`)
    let fin: unknown = null
    while (!fin) { await new Promise((r) => setTimeout(r, 15_000)); fin = await app.js('window.__done ?? null') }
    console.log(fin, `${Math.round((Date.now() - t0) / 60000)} min`)
  } finally { await app.cerrar(); soltar() }
}

/** Quién escribió la cabecera del MP3: lame, ffmpeg (Lavc/Lavf), otra, ninguna; '' si no es MP3. */
function mp3Kind(file: string): string {
  if (!/\.mp3$/i.test(file)) return ''
  const s = readMp3Start(file)
  if (!s.xing && !s.lame) return 'ninguna'
  const kind = /^LAME/i.test(s.encoder ?? '') ? 'lame' : /^Lav/i.test(s.encoder ?? '') ? 'ffmpeg' : s.lame ? 'otra' : 'xing'
  return `${kind}${s.encoder ? ` ${s.encoder}` : ''}${s.lameValid ? ' válida' : ''}`
}

/** El BPM principal de una grilla de Rekordbox: el del tramo que dura más. */
function rbMain(segs: GridSegment[]): number {
  if (segs.length === 1) return segs[0].bpm
  const w = new Map<number, number>()
  segs.forEach((s, i) => { const len = (segs[i + 1]?.start ?? s.start + 60) - s.start; w.set(s.bpm, (w.get(s.bpm) ?? 0) + len) })
  return [...w].sort((a, b) => b[1] - a[1])[0][0]
}

/**
 * Las dos grillas en el mismo tiempo (el de PAILA): desfase (mediana, golpes del 20 al 80 %, ms con signo: + = PAILA
 * después), corrimiento del 1 (0–3 golpes, el más votado entre los golpes en fase) y cuánto se separan a lo largo del tema
 * (el desfase por décimo del tema: máximo menos mínimo, ms).
 */
function medir(ours: GridSegment[], theirs: GridSegment[], dur: number) {
  const offAt = (from: number, to: number) => {
    const offs = gridBeats(ours, from, to).map((b) => nearestBeat(theirs, b.time)!.offset).sort((a, b) => a - b)
    return offs.length >= 4 ? offs[offs.length >> 1] : NaN
  }
  const desfase = offAt(dur * 0.2, dur * 0.8)
  const tramos: number[] = []
  for (let i = 0; i < 10; i++) { const o = offAt((dur * i) / 10, (dur * (i + 1)) / 10); if (Number.isFinite(o)) tramos.push(o) }
  const votes = [0, 0, 0, 0]
  for (const b of gridBeats(ours, dur * 0.1, dur * 0.9)) {
    const nb = nearestBeat(theirs, b.time)!
    if (Math.abs(nb.offset) < 0.04) votes[(b.beat - nb.beat + 4) % 4]++
  }
  const tot = votes.reduce((s, x) => s + x, 0)
  return {
    desfaseMs: Number.isFinite(desfase) ? Math.round(desfase * 10000) / 10 : null,
    correMs: tramos.length >= 3 ? Math.round((Math.max(...tramos) - Math.min(...tramos)) * 1000) : null,
    unoCorrido: tot >= 8 ? votes.indexOf(Math.max(...votes)) : null,
  }
}
export type { Juicio }
