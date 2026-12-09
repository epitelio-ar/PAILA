// ¿Dónde arranca el golpe respecto de la grilla de PAILA y de la de Rekordbox? Medida fina (cuadros de 2 ms, `ataque` de
// grilla-juez.ts), sin la ventana de 46 ms del juez grueso: sirve para saber cuál de las dos va más cerca del golpe
// cuando difieren en pocos ms. Toma los temas de la copia que tienen las dos grillas (la de PAILA calculada con
// grilla-rekordbox.ts --app). Solo lee.
// Uso: node scripts/run-ts.mjs scripts/grilla-ataque.ts --base <copia de paila.db> [--n 60]
import path from 'node:path'
import { createRequire } from 'node:module'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DjData } from '@paila/core/djdata'
import { decodeMono } from '@paila/core/analysis/gridscan'
import { BT_RATE } from '@paila/core/analysis/beatthis'
import { shiftGrid } from '@paila/core/analysis/grid'
import { ataque, compas, grupoDe } from './grilla-juez'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const base = arg('base')!
if (/AppData[\\/]Roaming[\\/]PAILA/i.test(path.resolve(base))) throw new Error('Solo una copia de la base')
const lib = new Library(base, findFfprobe())
const dj = new DjData(lib.db, (id) => lib.trackPath(id))
const rows = lib.db.prepare(`SELECT f.id, f.genre, f.ext FROM dj_grid p JOIN dj_grid r ON r.file_id = p.file_id AND r.method = 'rekordbox'
  JOIN files f ON f.id = p.file_id WHERE p.method = 'beatthis' AND p.made_at > ? ORDER BY f.id`).all(arg('desde', '2026-12-08')!) as { id: number; genre: string | null; ext: string }[]
const solo = arg('ids')?.split(',').map(Number)
const pick = (solo ? rows.filter((r) => solo.includes(r.id)) : rows).slice(0, Number(arg('n', '60')))
const med = (xs: number[]) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN }
const res: { grupo: string; ext: string; p: number; rb: number }[] = []
for (const r of pick) {
  const file = lib.trackPath(r.id)!
  try {
    const y = await decodeMono(ffmpeg, file, BT_RATE, undefined, undefined, true)
    const dur = y.length / BT_RATE
    const ours = dj.grids(r.id).find((g) => g.method === 'beatthis')!.segments
    const rb = shiftGrid(dj.grids(r.id).find((g) => g.method === 'rekordbox')!.segments, -dj.rbShift(r.id))
    const p = ataque(y, ours, dur * 0.2, dur * 0.8), q = ataque(y, rb, dur * 0.2, dur * 0.8)
    const cp = compas(y, ours, dur * 0.05, dur * 0.95), cr = compas(y, rb, dur * 0.05, dur * 0.95)
    const grupo = grupoDe(r.genre).grupo
    res.push({ grupo, ext: r.ext.toLowerCase(), p, rb: q })
    console.log(`${grupo.padEnd(12).slice(0, 12)} ${r.ext.padEnd(5)} PAILA ${String(p).padStart(6)} Rekordbox ${String(q).padStart(6)} · compás corrido PAILA ${cp.corre} (${cp.ventaja}) Rekordbox ${cr.corre} (${cr.ventaja}) · ${path.basename(file).slice(0, 50)}`)
  } catch (e) { console.log('✗', file, (e as Error).message) }
}
console.log('\ndónde arranca el golpe (mediana, ms; + = después de la línea de la grilla)')
for (const [k, xs] of [['todos', res], ...[...new Set(res.map((x) => x.grupo))].map((g) => [g, res.filter((x) => x.grupo === g)])] as [string, typeof res][])
  console.log(`${k} · ${xs.length} · PAILA ${med(xs.map((x) => x.p))} · Rekordbox ${med(xs.map((x) => x.rb))} · diferencia ${med(xs.map((x) => x.p - x.rb))}`)
