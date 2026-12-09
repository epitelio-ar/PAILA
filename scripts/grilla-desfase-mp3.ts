// ¿En qué tiempo está la grilla de Rekordbox de un MP3 respecto de cómo lo decodifica PAILA (ffmpeg)? Sin Beat This!: dónde
// cae la grilla de Rekordbox (tal cual vino) en los golpes que se oyen, por tipo de archivo (FLAC/WAV/AIFF y MP3 según quién
// escribió la cabecera). Lo que se corre un MP3 respecto de los sin pérdida es lo que tendría que dar rekordboxMp3Shift.
// Solo lee. Uso: node scripts/run-ts.mjs scripts/grilla-desfase-mp3.ts --base <copia de paila.db> [--n 40]
import path from 'node:path'
import { createRequire } from 'node:module'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DjData } from '@paila/core/djdata'
import { decodeMono } from '@paila/core/analysis/gridscan'
import { BT_RATE } from '@paila/core/analysis/beatthis'
import { readMp3Start, rekordboxMp3Shift } from '@paila/core/analysis/mp3info'
import { alinear, onsets } from './grilla-juez'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const n = Number(arg('n', '40'))
const lib = new Library(arg('base')!, findFfprobe())
const dj = new DjData(lib.db, (id) => lib.trackPath(id))
const rows = lib.db.prepare(`SELECT f.id, f.ext FROM dj_grid g JOIN files f ON f.id = g.file_id WHERE g.method = 'rekordbox' AND g.variable = 0
  AND f.trashed_at IS NULL AND f.missing_at IS NULL AND f.duration BETWEEN 90 AND 720 ORDER BY f.id`).all() as { id: number; ext: string }[]
const kind = (id: number, ext: string) => {
  if (ext.toLowerCase() !== 'mp3') return 'sin pérdida'
  const s = readMp3Start(lib.trackPath(id)!)
  if (!s.xing) return 'mp3 sin cabecera'
  return /^LAME/i.test(s.encoder ?? '') ? 'mp3 lame' : /^Lav/i.test(s.encoder ?? '') ? 'mp3 ffmpeg' : 'mp3 otra'
}
const groups = new Map<string, number[]>()
for (const r of rows) { if (!/^(mp3|flac|wav|aiff?)$/i.test(r.ext)) continue; const k = kind(r.id, r.ext); groups.set(k, [...(groups.get(k) ?? []), r.id]) }
const res = new Map<string, { al: number; regla: number }[]>()
for (const [k, ids] of groups) {
  const pick = Array.from({ length: Math.min(n, ids.length) }, (_, i) => ids[Math.floor((i * ids.length) / Math.min(n, ids.length))])
  for (const id of pick) {
    const file = lib.trackPath(id)!
    try {
      const y = await decodeMono(ffmpeg, file, BT_RATE, undefined, undefined, true)
      const env = onsets(y)
      let mean = 0; for (const v of env) mean += v; mean /= env.length
      const dur = y.length / BT_RATE
      const rb = dj.grids(id).find((g) => g.method === 'rekordbox')!.segments
      const al = alinear(env, mean, rb, dur * 0.05, dur * 0.95)
      const regla = k.startsWith('mp3') ? Math.round((rekordboxMp3Shift(file) / 44100) * 1000) : 0
      if (Number.isFinite(al)) res.set(k, [...(res.get(k) ?? []), { al, regla }])
      const h = k.startsWith('mp3') ? readMp3Start(file) : null
      console.log(k.padEnd(16), String(al).padStart(4), 'ms  regla', regla, h ? `${h.encoder ?? '-'} retardo ${h.encoderDelay ?? '-'}${h.lameValid ? ' válida' : ''} sr ${h.sampleRate}` : '', '·', path.basename(file).slice(0, 50))
    } catch (e) { console.log('✗', file, (e as Error).message) }
  }
}
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1] }
console.log('\ntipo · temas · dónde cae la grilla de Rekordbox tal cual (mediana, ms; − = después del golpe) · regla de ahora (mediana, ms)')
for (const [k, xs] of res) console.log(`${k} · ${xs.length} · ${med(xs.map((x) => x.al))} · ${med(xs.map((x) => x.regla))}`)
