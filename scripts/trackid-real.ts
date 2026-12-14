// Corrida supervisada de Track ID (core/trackid.ts) con la biblioteca real, sin tocarla: usa una COPIA de la base y COPIAS
// de los audios (las copia acá mismo desde la Música, que solo se lee). Hace lo mismo que la app: «Sin nombre» (varios) sobre
// los temas sin nombre y los que se pasen con --ids, y «Un audio» (archivo) sobre la copia de cada uno y de los sets que se
// pasen con --sets. Guarda todo lo que contestó AcoustID (para revisar a mano) y cuánto tardó, en <carpeta>/salidas.
//   node scripts/run-ts.mjs scripts/trackid-real.ts --carpeta D:/PAILA-trabajo/trackid-prueba --musica D:/Música
//        --claves claves.local.json [--ids 1,2,3] [--sets 4,5] [--sin-archivo] [--solo-sets]
import fs from 'node:fs'
import path from 'node:path'
import { Library } from '@paila/core/library'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { TrackId } from '@paila/core/trackid'
import { AcoustId, type AcoustHit } from '@paila/core/online/sources'

const arg = (k: string, d = '') => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const lista = (k: string) => arg(k).split(',').filter(Boolean).map(Number)
const carpeta = arg('--carpeta'), musica = arg('--musica'), clavesFile = arg('--claves')
if (!carpeta || !musica || !clavesFile) { console.error('Faltan --carpeta, --musica o --claves'); process.exit(2) }
const dbFile = path.join(carpeta, 'datos', 'paila.db')
if (/[\\/]PAILA[\\/]paila\.db$/i.test(path.resolve(dbFile))) { console.error('Esa parece la base real: usá una copia'); process.exit(2) }
const audios = path.join(carpeta, 'audios'), salidas = path.join(carpeta, 'salidas')
fs.mkdirSync(audios, { recursive: true }); fs.mkdirSync(salidas, { recursive: true })

const claves = JSON.parse(fs.readFileSync(clavesFile, 'utf8')) as { acoustid?: string; acoustid_app_key?: string }
const key = claves.acoustid ?? claves.acoustid_app_key
if (!key) { console.error('No hay clave de AcoustID'); process.exit(2) }

// lo que contestó AcoustID, entero, por pedido (en orden)
const crudo: { duration: number; hits: AcoustHit[] }[] = []
const real = new AcoustId(key, 'PAILA/corrida-trackid (https://github.com/epitelio-ar/PAILA)')
const acoustid = { lookup: async (fp: string, d: number) => { const r = await real.lookup(fp, d); crudo.push({ duration: d, hits: r }); return r } }

const lib = new Library(dbFile, findFfprobe())
const ffmpeg = findFfmpeg()!
// solo la copia de cada audio: la Música nunca se escribe
const copia = (id: number): string | null => {
  const f = lib.db.prepare('SELECT rel_path AS rel FROM files WHERE id = ?').get(id) as { rel: string } | undefined
  if (!f) return null
  const src = path.join(musica, f.rel), dst = path.join(audios, `${id}-${path.basename(f.rel)}`)
  if (!fs.existsSync(dst)) fs.copyFileSync(src, dst)
  return dst
}
const t = new TrackId(lib.db, copia, ffmpeg)
const out: Record<string, unknown> = {}
try {
  const soloSets = process.argv.includes('--solo-sets')
  const sin = soloSets ? [] : t.sinNombre()
  console.log(`Sin nombre: ${sin.length}`)
  for (const s of sin) console.log(`  ${s.fileId} · ${s.seconds} s · ${s.rel}`)
  const ids = soloSets ? [] : [...sin.map((s) => s.fileId), ...lista('--ids')]
  let t0 = Date.now()
  const lote = soloSets ? { temas: [], note: null } : await t.varios(ids, { recognizers: { acoustid: acoustid as unknown as AcoustId, audd: null }, onProgress: (p) => console.log(`  [varios] ${p.current}`) })
  out.varios = { ms: Date.now() - t0, lote, acoustid: [...crudo] }
  console.log(`varios: ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  for (const x of lote.temas) console.log(`  ${x.fileId} ${x.rel} → ${x.guesses.map((g) => `${g.source}/${g.confidence}: ${g.artist} - ${g.title}`).join(' | ') || '(nada)'}`)

  if (!process.argv.includes('--sin-archivo')) {
    const archivos: unknown[] = []
    for (const id of [...ids, ...lista('--sets')]) {
      const p = copia(id)
      if (!p) continue
      crudo.length = 0
      t0 = Date.now()
      try {
        const r = await t.archivo(p, { internet: true, recognizers: { acoustid: acoustid as unknown as AcoustId, audd: null }, onProgress: (x) => { if (soloSets) process.stdout.write(`\r  ${x.current} ${x.done}%   `) } })
        const ms = Date.now() - t0
        archivos.push({ id, ms, r, acoustid: [...crudo] })
        console.log(`archivo ${id} (${r.tipo}, ${(ms / 1000).toFixed(1)} s): ${r.tipo === 'set' ? `${r.entries.filter((e) => e.source).length}/${r.entries.length} tramos` : r.guesses.map((g) => `${g.source}/${g.confidence}: ${g.artist} - ${g.title}`).join(' | ') || '(nada)'} ${r.note ?? ''}`)
      } catch (err) { archivos.push({ id, error: (err as Error).message }); console.log(`archivo ${id}: ${(err as Error).message}`) }
    }
    out.archivos = archivos
  }
} finally {
  fs.writeFileSync(path.join(salidas, `trackid-${Date.now()}.json`), JSON.stringify(out, null, 1))
  lib.close()
}
