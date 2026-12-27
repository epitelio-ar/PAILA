// Corrida supervisada de «lo que llegó» (Bandeja): vuelve a revisar, sobre una COPIA de la base, cada archivo que hoy está en
// la carpeta de lo que llegó (y en los `descartados/` de NAPIA, que pasaron por la misma vara) y guarda qué decide la Bandeja
// y qué diría NAPIA (esMejor + huella) de cada uno. Correrla antes y después de un cambio de criterio y comparar los dos JSON.
// No mueve ni escribe archivos: solo lee la carpeta y escribe la copia de la base y el JSON de salida.
//
//   PAILA_SOLO_LECTURA=1 node scripts/run-ts.mjs scripts/llego-recalcular.ts --base <copia.db> --salida <x.json> [--carpeta <copia>]
// --carpeta: otra carpeta en vez de la de lo que llegó (una copia fija, si NAPIA está bajando y mueve archivos mientras tanto).
import fs from 'node:fs'
import path from 'node:path'
import { Library } from '@paila/core/library'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import { AUDIO_EXT } from '@paila/core/files'
import { USED_DIR } from '@paila/core/inboxflow'
import { compararHuellas } from '@paila/core/sockseek/huella'
import { esMejor } from '@paila/core/sockseek/calidad'

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : '' }
const base = arg('--base'), out = arg('--salida')
if (!base || !out) { console.error('Uso: --base <copia.db> --salida <x.json>'); process.exit(2) }
if (/[\\/]PAILA[\\/]paila\.db$/i.test(base)) { console.error('Esa parece la base real: usá una copia.'); process.exit(2) }
process.env.PAILA_SOLO_LECTURA = '1'
const ffmpeg = findFfmpeg()!, ffprobe = findFfprobe()!
const lib = new Library(base, ffprobe)
const real = { full: analyzeFile, prints: analyzePrints }
const replacer = new Replacer(lib.db, () => null, ffprobe, ffmpeg)
const wanted = new Wanted(lib.db)
const inbox = new Inbox(lib.db, ffprobe, path.join(path.dirname(path.resolve(out)), 'zip'), ffmpeg, wanted)
const flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
const dir = arg('--carpeta') || (lib.db.prepare("SELECT value FROM settings WHERE key = 'inbox_dir'").get() as { value: string } | undefined)?.value
if (!dir || !fs.existsSync(dir)) { console.error('No hay carpeta de lo que llegó'); process.exit(2) }

const files: string[] = []
const visit = (d: string, depth: number) => {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n)
    if (depth === 0 && n.toLowerCase() === USED_DIR) continue
    if (fs.statSync(p).isDirectory()) { if (depth < 3) visit(p, depth + 1) } else if (AUDIO_EXT.has(path.extname(n).slice(1).toLowerCase())) files.push(p)
  }
}
visit(dir, 0)

const rows: unknown[] = []
for (const f of files) {
  if (!fs.existsSync(f)) continue // NAPIA lo movió mientras tanto
  const r = await flow.revisar(f, { force: true })
  if (!r) continue // ya es un tema de tu música: no es una llegada
  let napia: { huella: string | null; esMejor: boolean | null } | null = null
  if (r.match && r.check) {
    // lo que diría NAPIA si lo hubiera bajado para reemplazar ese tema tuyo (control.ts: esMejor y la huella contra la tuya)
    const cand = await describeCandidate(real, ffprobe, ffmpeg, f)
    const pr = await analyzePrints({ ffmpeg, file: f, channels: null }).catch(() => null)
    const o = lib.db.prepare('SELECT f.duration, a.grade, a.eff_kbps AS effKbps, a.flags, a.clip_events AS clipEvents, a.lufs, a.chromaprint FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(r.match.fileId) as { duration: number | null; grade: string | null; effKbps: number | null; flags: string | null; clipEvents: number | null; lufs: number | null; chromaprint: string | null }
    const huella = pr?.chromaprint && o.chromaprint ? compararHuellas(pr.chromaprint, cand.duration, o.chromaprint, o.duration) : null
    const tuya = { nota: o.grade ?? 'F', kbps: o.effKbps, marcas: (o.flags ?? '').split(',').filter(Boolean), recortes: o.clipEvents, lufs: o.lufs, duracion: o.duration }
    const rev = { nota: cand.grade as never, effKbps: cand.effKbps ?? 0, marcas: cand.flags, recortes: cand.clipEvents ?? 0, lufs: cand.lufs, duracion: cand.duration }
    // esMejor puede tener un tercer argumento (el mismo audio según la huella) después del cambio del 14/12
    const em = (esMejor as (...a: unknown[]) => boolean)(rev, tuya as never, huella === 'mismo')
    napia = { huella, esMejor: o.grade ? em : null }
  }
  rows.push({ file: path.relative(dir, f), decision: r.decision, kind: r.match?.kind ?? null, by: r.match?.by ?? null, rel: r.match?.rel ?? null,
    dur: r.duration, durTuya: r.match?.duration ?? null, oldGrade: r.check?.oldGrade ?? null, newGrade: r.check?.newGrade ?? null,
    problems: r.check?.problemsEs ?? [], warnings: r.check?.warnings ?? [], why: r.why, napia })
  console.log(`${r.decision.padEnd(10)} ${path.relative(dir, f)}`)
}
fs.writeFileSync(out, JSON.stringify(rows, null, 2))
lib.close()
