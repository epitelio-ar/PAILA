// Prueba de punta a punta de las opciones de Separar voz con el motor de PAILA (core/stems: modelo.ts baja y verifica,
// correr.ts separa), con temas enteros: baja lo de cada modo a --dir (verificado por huella, de su lugar de origen), separa cada
// tema con cada modo como lo hace la app (4 hilos) y anota cuánto tardó (y cuántas veces lo que dura el tema), la memoria y si
// las partes juntas dan el tema (SDR de la suma contra el original). No toca la Música: lee copias y escribe FLAC en --salida.
// Lo que todavía no está publicado (el BS-RoFormer convertido) se toma de --roformer, verificado con la misma huella.
// Uso: node scripts/run-ts.mjs scripts/separar-opciones.ts --dir <modelos> --salida <carpeta> --temas a.flac,b.flac
//      [--modos voz,vozmax,cuatro] [--roformer <bs-roformer-anvuew-ft1.fp16.onnx>] [--hilos 4] [--log x.jsonl]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { sdr, type Stereo } from '@paila/core/analysis/stems'
import { ARCHIVOS, ROFORMER, bajarStems, stemsToDownload, type FetchLike } from '@paila/core/stems/modelo'
import { PARTES_DE, decodeStereo, loadModelo, separarArchivo } from '@paila/core/stems/correr'
import type { StemsModo } from '@paila/shared/types'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d }
const dir = arg('dir')!, salida = arg('salida')!, temas = arg('temas')!.split(','), hilos = Number(arg('hilos', '4'))
const modos = arg('modos', 'voz,vozmax,cuatro')!.split(',') as StemsModo[]
const anotar = (o: object) => { console.log(JSON.stringify(o)); const log = arg('log'); if (log) fs.appendFileSync(log, JSON.stringify(o) + '\n') }

async function preparar(modo: StemsModo) {
  const roformer = arg('roformer')
  if (modo === 'vozmax' && roformer && !fs.existsSync(path.join(dir, ROFORMER.file))) {
    const b = fs.readFileSync(roformer)
    if (b.length !== ROFORMER.bytes || crypto.createHash('sha256').update(b).digest('hex') !== ROFORMER.sha256) throw new Error('el BS-RoFormer de --roformer no tiene la huella de modelo.ts')
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, ROFORMER.file), b)
  }
  if (!stemsToDownload(dir, ARCHIVOS[modo])) return
  const t0 = Date.now()
  await bajarStems(dir, fetch as unknown as FetchLike, {}, ARCHIVOS[modo])
  anotar({ bajado: modo, archivos: ARCHIVOS[modo].map((f) => f.file), s: Math.round((Date.now() - t0) / 1000) })
}

const sumar = (xs: Stereo[], n: number): Stereo => [0, 1].map((c) => { const o = new Float32Array(n); for (const x of xs) for (let i = 0; i < n; i++) o[i] += x[c][i]; return o }) as Stereo

async function main() {
  for (const m of modos) await preparar(m)
  // tema por tema y, en cada uno, las opciones una atrás de otra: así las compara con la PC en el mismo estado
  for (const tema of temas) {
    for (const modo of modos) {
      const model = await loadModelo(dir, modo, hilos)
      const nombre = path.basename(tema).replace(/\.[^.]+$/, '')
      const salidas = Object.fromEntries(PARTES_DE[modo].map((p) => [p, path.join(salida, nombre, modo, `${p}.flac`)]))
      const t0 = Date.now()
      let pedazos = 0
      const { seconds } = await separarArchivo({ file: tema, modo, salidas, dir, ffmpeg, threads: hilos }, model, { onChunk: (d) => { pedazos = d } })
      const s = (Date.now() - t0) / 1000
      await model.soltar?.()
      // las partes juntas contra el original (en 4, con la limpieza del bajo: lo sacado va a «instrumentales»)
      const orig = await decodeStereo(ffmpeg, tema), partes = await Promise.all(Object.values(salidas).map((f) => decodeStereo(ffmpeg, f)))
      const n = Math.min(orig[0].length, ...partes.map((p) => p[0].length))
      anotar({
        modo, tema: nombre, dura_s: +seconds.toFixed(1), tardo_s: Math.round(s), veces: +(s / seconds).toFixed(2), pedazos,
        sdr_suma_contra_original: +sdr([orig[0].subarray(0, n), orig[1].subarray(0, n)], sumar(partes, n)).toFixed(1),
        memoria_pico_mb: Math.round(process.resourceUsage().maxRSS / 1024), hora: new Date().toTimeString().slice(0, 8),
      })
    }
  }
}

main().catch((e) => { console.error(e); process.exit(1) })
