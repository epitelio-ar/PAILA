// Banco de la grilla (V21 y E3, 13/12): ¿las líneas caen en el golpe? Para cada tema con lo que oyó Beat This! guardado
// (PAILA_GRID_BEATS de la app o scripts/grilla-rekordbox.ts), rearma la grilla de PAILA con el código de ahora y la mide contra
// el AUDIO, sin Beat This!: cuántas líneas de compás (el 1) y cuántos golpes tienen un golpe claro a ±35 ms (flujo espectral,
// scripts/grilla-juez.ts) y más fuerte que a medio golpe; y el bombo solo a medio golpe contra en las líneas (el contratiempo).
// Lo mismo con la grilla que trajo Rekordbox, si hay. Solo lee la base (una COPIA) y el audio.
// Uso: node scripts/run-ts.mjs scripts/grilla-banco.ts --base <copia de paila.db> --golpes <carpeta>[,<carpeta>…]
//      [--cache carpeta] [--salida medida.jsonl] [--sin-bombo] [--parte 1/3] [--solo-cache] [--fino fino.jsonl]
// --sin-bombo: sin mirar el contratiempo de Beat This! (la grilla como era antes del 13/12). --parte: arma el cache en partes.
// --fino: cuánto propone correr cada grilla el golpe fino (core/analysis/gridfino.ts: `ataques`, medido con el audio aparte; {id,
// fino} por renglón). Se corre solo si el flujo lo confirma (`confirma`), como en la app.
import fs from 'node:fs'
import path from 'node:path'
import v8 from 'node:v8'
import { createRequire } from 'node:module'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DjData } from '@paila/core/djdata'
import { beatThisGrid, decodeMono, envelopes } from '@paila/core/analysis/gridscan'
import { BT_RATE } from '@paila/core/analysis/beatthis'
import { gridBeats, nearestBeat, shiftGrid, type GridSegment } from '@paila/core/analysis/grid'
import { kickAtOf, offbeatScore } from '@paila/core/analysis/gridkick'
import { alinear, enGolpe, juzgar, type Golpes, type Oido } from '@paila/core/analysis/gridjuez'
import { foldGridAnalysis, styleRange } from '@paila/core/analysis/gridfold'
import { bpmStyles } from '@paila/core/reanalysis'
import { confirma } from '@paila/core/analysis/gridfino'
import { grupoDe, onsets } from './grilla-juez'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base')
if (!base || /[\\/]AppData[\\/]Roaming[\\/]PAILA[\\/]/i.test(path.resolve(base))) { console.error('Uso: --base <COPIA de paila.db> (la real no)'); process.exit(2) }
const golpes = (arg('golpes') ?? '').split(',').filter(Boolean)
const cache = arg('cache', path.join(path.dirname(path.resolve(base)), 'cache'))!
const salida = arg('salida', path.join(path.dirname(path.resolve(base)), 'medida.jsonl'))!
const sinBombo = process.argv.includes('--sin-bombo')
const fino = new Map<number, number>()
if (arg('fino')) for (const l of fs.readFileSync(arg('fino')!, 'utf8').split('\n')) if (l.trim()) { const x = JSON.parse(l) as { id: number; fino: number }; fino.set(x.id, x.fino) }
const [parte, partes] = (arg('parte', '1/1') ?? '1/1').split('/').map(Number)
fs.mkdirSync(cache, { recursive: true })

const lib = new Library(base, findFfprobe())
const dj = new DjData(lib.db, (id) => lib.trackPath(id))
const styles = bpmStyles(lib.db)

// ---- el banco: cada archivo de golpes guardados, con su tema en la base (aunque se haya renombrado o esté en la papelera) ----
interface Tema { id: number; dump: string; rel: string; genre: string | null; grupo: string; tipo: string }
const files = lib.db.prepare('SELECT id, rel_path AS rel, duration AS dur, genre, ext FROM files').all() as { id: number; rel: string; dur: number | null; genre: string | null; ext: string }[]
const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\.[a-z0-9]+$/, '')
  .replace(/\[[^\]]*\]|\([^)]*slider[^)]*\)/g, '').replace(/^[\d\s.\-_]+/, '').replace(/[^a-z0-9]+/g, ' ').trim()
const banco: Tema[] = []
for (const dir of golpes) {
  for (const n of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) as { file: string; dur: number }
    const k = norm(path.win32.basename(d.file)), ext = path.win32.extname(d.file).slice(1).toLowerCase()
    const exact = files.filter((f) => d.file.replace(/\\/g, '/').endsWith(f.rel))
    let c = exact.length === 1 ? exact : files.filter((f) => f.ext.toLowerCase() === ext && Math.abs((f.dur ?? 0) - d.dur) < 0.6 && norm(path.basename(f.rel)).length > 2 && (k.includes(norm(path.basename(f.rel))) || norm(path.basename(f.rel)).includes(k)))
    if (c.length > 1) { const vivos = c.filter((f) => !f.rel.startsWith('_PAILA/')); if (vivos.length === 1) c = vivos }
    if (c.length > 1) c = [c.sort((a, b) => Math.abs((a.dur ?? 0) - d.dur) - Math.abs((b.dur ?? 0) - d.dur))[0]]
    if (c.length !== 1 || banco.some((t) => t.id === c[0].id)) continue
    banco.push({ id: c[0].id, dump: path.join(dir, n), rel: c[0].rel, genre: c[0].genre, ...grupoDe(c[0].genre) })
  }
}
console.log(`${banco.length} temas en el banco`)

// ---- lo que se mide del audio, guardado: así medir de nuevo (otra regla) no vuelve a leer el audio ----
interface Medido { dur: number; bass: Float32Array; energy: Float32Array; fps: number; ons: Float32Array }
async function medido(t: Tema): Promise<(Medido & { kick: Float32Array }) | null> {
  const a = path.join(cache, `${t.id}.v8`), b = path.join(cache, `${t.id}.kick.v8`)
  if (fs.existsSync(a) && fs.existsSync(b)) return { ...(v8.deserialize(fs.readFileSync(a)) as Medido), kick: (v8.deserialize(fs.readFileSync(b)) as { kick: Float32Array }).kick }
  if (process.argv.includes('--solo-cache')) return null
  const p = lib.trackPath(t.id)
  if (!p || !fs.existsSync(p)) return null
  const y = await decodeMono(ffmpeg, p, BT_RATE, undefined, undefined, true)
  const env = envelopes(y, BT_RATE)
  const m: Medido = { dur: y.length / BT_RATE, bass: env.bass, energy: env.energy, fps: env.fps, ons: onsets(y) }
  fs.writeFileSync(a, v8.serialize(m)); fs.writeFileSync(b, v8.serialize({ fps: env.fps, kick: env.kick }))
  return { ...m, kick: env.kick }
}

// ---- la medida: ¿cae en el golpe? (`enGolpe`, core/analysis/gridjuez.ts: la misma que usa el juez de la app) ----
/** Los golpes guardados en el cache (scripts/grilla-juez.ts: `onsets`, audio a 22050 Hz). */
const golpesDe = (ons: Float32Array): Golpes => ({ ons, fps: 22050 / 110, lag: 512 / 22050 })

const out: string[] = []
const mine = banco.filter((_, i) => i % partes === parte - 1)
for (const t of mine) {
  const m = await medido(t)
  if (!m) { console.log('· sin audio:', t.rel); continue }
  if (partes > 1) { console.log(t.id, path.basename(t.rel)); continue } // en partes solo se arma el cache
  const d = JSON.parse(fs.readFileSync(t.dump, 'utf8')) as { dur: number; windows: [number, number][]; sparse: { beats: number[]; downbeats: number[] }; whole: { beats: number[]; downbeats: number[] } }
  const env = { bass: m.bass, energy: m.energy, kick: sinBombo ? undefined : m.kick, fps: m.fps }
  const same = (ws: [number, number][]) => JSON.stringify(ws) === JSON.stringify(d.windows)
  const r = await beatThisGrid(d.dur, env, d.windows, async (ws) => (same(ws) ? d.sparse : d.whole), true)
  const range = styleRange(t.genre, t.rel, styles)
  const card = (lib.db.prepare('SELECT bpm FROM analysis WHERE file_id = ?').get(t.id) as { bpm: number | null } | undefined)?.bpm ?? null
  const g0 = foldGridAnalysis(r, range.min, range.max, card).grid
  const pide = fino.get(t.id) ?? 0
  const corre = g0 && pide && confirma(golpesDe(m.ons), g0.segments, pide, m.dur * 0.05, m.dur * 0.95) ? pide : 0
  const g = g0 && corre ? { ...g0, segments: shiftGrid(g0.segments, corre / 1000) } : g0
  const rbg = dj.grids(t.id).find((x) => x.method === 'rekordbox')
  const rb = rbg ? shiftGrid(rbg.segments, -dj.rbShift(t.id)) : null
  const a = m.dur * 0.05, b = m.dur * 0.95
  const kickAt = kickAtOf(m.kick, m.fps)
  const bombo = (segs: GridSegment[]) => { const s = offbeatScore(gridBeats(segs, a, b).map((x) => x.time), kickAt); return s ? Math.round(s.ratio * 100) / 100 : null }
  let fase: number | null = null
  if (g && rb && Math.abs(g.bpm / rbg!.bpm - 1) < 0.01) {
    const offs = gridBeats(g.segments, m.dur * 0.2, m.dur * 0.8).map((x) => nearestBeat(rb, x.time)!.offset / (60 / rbg!.bpm)).sort((x, y) => x - y)
    fase = offs.length ? Math.round(offs[offs.length >> 1] * 100) / 100 : null
  }
  const row = { id: t.id, tema: path.basename(t.rel), grupo: t.grupo, tipo: t.tipo, bpm: g?.bpm ?? null, variable: g?.variable ?? null, tramos: g?.segments.length ?? 0,
    p: g ? { ...enGolpe(golpesDe(m.ons), g.segments, a, b, kickAt), bombo: bombo(g.segments), al: alinear(golpesDe(m.ons), g.segments, a, b) } : null, fino: corre,
    rbBpm: rbg?.bpm ?? null, rb: rb ? { ...enGolpe(golpesDe(m.ons), rb, a, b, kickAt), bombo: bombo(rb), al: alinear(golpesDe(m.ons), rb, a, b) } : null, fase, ...vista(g, rb, rbg?.segments ?? [], { golpes: golpesDe(m.ons), kick: m.kick, fps: m.fps, dur: m.dur }) }
  out.push(JSON.stringify(row))
  const pct = (x: number | null | undefined) => (x == null ? '-' : `${Math.round(x * 100)} %`)
  console.log([String(t.id).padStart(5), path.basename(t.rel).slice(0, 40).padEnd(40), t.grupo.slice(0, 10).padEnd(10), g ? `${g.bpm}${g.variable ? ' var' : ''}` : 'sin grilla',
    `compases ${pct(row.p?.compases)}`, rb ? `| Rekordbox ${rbg!.bpm}: ${pct(row.rb!.compases)}` : ''].join('  '))
}
if (partes === 1) {
  fs.writeFileSync(salida, out.join('\n') + '\n')
  console.log(`Medida en ${salida}`)
  resumen(out.map((l) => JSON.parse(l)))
}

/** La tabla: líneas del 1 en el golpe con la de PAILA, la de Rekordbox, la que se ve hoy y la que se ve con el juez; y los que cambian. */
function resumen(rows: { tema: string; grupo: string; tipo: string; p: { compases: number | null } | null; rb: { compases: number | null } | null; hoy?: string | null; ve?: string | null; motivo?: string }[]) {
  const de = (r: (typeof rows)[0], cual: string | null | undefined) => (cual === 'paila' ? r.p : cual === 'suya' ? r.rb : null)?.compases ?? null
  const prom = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? `${Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100)} %` : '-' }
  const grupos = [['todos', () => true], ['tocada', (r: (typeof rows)[0]) => r.tipo === 'tocada'], ['programada', (r: (typeof rows)[0]) => r.tipo === 'programada'], ['otros', (r: (typeof rows)[0]) => r.tipo === '?']] as const
  console.log('\n| grupo | temas | con las dos | PAILA | Rekordbox | se ve hoy | se ve con el juez | cambian |\n|---|---|---|---|---|---|---|---|')
  for (const [g, f] of grupos) {
    const rs = rows.filter(f), dos = rs.filter((r) => r.p && r.rb)
    console.log(`| ${g} | ${rs.length} | ${dos.length} | ${prom(rs.map((r) => r.p?.compases ?? null))} | ${prom(rs.map((r) => r.rb?.compases ?? null))} | ${prom(rs.map((r) => de(r, r.hoy)))} | ${prom(rs.map((r) => de(r, r.ve)))} | ${dos.filter((r) => r.hoy !== r.ve).length} |`)
  }
  const pct = (x: number | null) => (x == null ? '-' : `${Math.round(x * 100)} %`)
  console.log('\nCambian:')
  for (const r of rows.filter((x) => x.hoy !== x.ve)) console.log(`  ${r.tema.slice(0, 44).padEnd(44)} ${r.grupo.padEnd(12)} ${r.motivo?.padEnd(12)} ${r.hoy} ${pct(de(r, r.hoy))} → ${r.ve} ${pct(de(r, r.ve))}`)
}

/**
 * Qué grilla se ve en la app: hoy (la de Rekordbox, salvo que sea fija y la de PAILA se mueva: `DjData.grid(id, true)`) y con el
 * juez (core/grillaelegida.ts), que elige solo si está seguro.
 */
function vista(g: { segments: GridSegment[]; variable: boolean } | null, rb: GridSegment[] | null, rbOrig: GridSegment[], oido: Oido) {
  if (!g || !rb) return { hoy: g ? 'paila' : rb ? 'suya' : null, ve: g ? 'paila' : rb ? 'suya' : null }
  const hoy = new Set(rbOrig.map((s) => s.bpm)).size === 1 && g.variable ? 'paila' : 'suya'
  const j = juzgar(oido, g.segments, rb)
  return { hoy, elige: j.elige, motivo: j.motivo, cruce: j.cruce, al: [j.paila?.al ?? null, j.suya?.al ?? null], ve: j.elige ?? hoy }
}
