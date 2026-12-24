// Medición de velocidad del análisis y de escribir tags (08/12/2026, docs/pruebas/velocidad-2026-12-08.md). Sobre COPIAS de temas.
//
//   PAILA_MEDICION=1 node scripts/run-ts.mjs scripts/velocidad.ts --carpeta <muestra> [--partes etapas,analisis,tags]
//       [--modos normal,fondo,n5] [--tags 200] [--etapas-cada 3] [--etiqueta antes] [--salida resultado.json]
//
// - etapas: cada tema de a uno (nada más andando): cuánto tarda cada etapa del análisis (lectura con ffmpeg, calidad, huella,
//   BPM y tono, la lectura nativa de los hi-res) y la pasada precisa; y ffmpeg solo decodificando, para comparar.
// - analisis: el análisis de verdad, como la app (workers en procesos aparte con prioridad baja, la cola, la base), en cada modo:
//   temas por minuto, CPU, memoria, cuánto CPU usa el proceso principal (la base y los mensajes).
// - tags: un tema por etapa (copiar, leer, escribir, releer, huella del sonido, respaldo liviano, reemplazar) y una tanda de
//   `--tags` temas con Cambios pendientes (lo mismo que Aplicar). Trabaja en una copia aparte de la muestra, que se borra al final.
//
// Necesita PAILA_MEDICION=1 (así el análisis anota sus tiempos). El aviso de medición (%TEMP%\paila-medicion.lock) se toma solo
// mientras se mide cada parte y se suelta enseguida (scripts/turnos.mjs). Nunca escribe en la muestra: los tags van a la copia.
import { build } from 'esbuild'
import { externos } from './externos.mjs'
import { execFileSync, spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { tomarMedicion as tomarAvisoMedicion } from './turnos.mjs'
import { Library } from '@paila/core/library'
import { WorkerPool, forkSpawner } from '@paila/core/analysis/pool'
import { Slots } from '@paila/core/analysis/slots'
import { threadsFor } from '@paila/core/analysis/intensity'
import { analyzeFile, analyzePrecise } from '@paila/core/analysis/analyze'
import { isLossless } from '@paila/core/queue'
import { findFfprobe } from '@paila/core/probe'
import { pcmHash } from '@paila/core/audiohash'
import { readTags, writeTags } from '@paila/core/tagio'
import { fileSha1, saveDelta } from '@paila/core/ops/delta'
import { reemplazarEsperando, versionArchivo } from '@paila/core/reemplazar'
import { Changes } from '@paila/core/changes'
import type { Intensity } from '@paila/shared/types'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const FOLDER = arg('--carpeta', '')
const PARTES = arg('--partes', 'etapas,analisis,tags').split(',')
const MODES = arg('--modos', 'normal').split(',') as Intensity[]
const N_TAGS = Number(arg('--tags', '200'))
/** `--etapas-cada 3`: en la parte de etapas, uno de cada tantos temas (mismos temas en cada corrida). */
const ETAPAS_CADA = Number(arg('--etapas-cada', '1'))
const LABEL = arg('--etiqueta', 'sin etiqueta')
const SALIDA = arg('--salida', '')
/** `--prueba`: para probar el script (sin el aviso de medición; los números no valen). */
const PRUEBA = process.argv.includes('--prueba')
const tomarMedicion = (que: string) => (PRUEBA ? Promise.resolve(() => {}) : tomarAvisoMedicion(que))
if (!FOLDER || process.env.PAILA_MEDICION !== '1') {
  console.error('Uso: PAILA_MEDICION=1 node scripts/run-ts.mjs scripts/velocidad.ts --carpeta <carpeta con COPIAS de temas>')
  process.exit(2)
}

const out: Record<string, unknown> = { etiqueta: LABEL, fecha: new Date().toISOString(), cpu: os.cpus()[0].model.trim(), hilos: os.availableParallelism(), memoriaGB: Math.round(os.totalmem() / 1e9) }
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN }
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const r1 = (x: number) => Math.round(x * 10) / 10
const cpuTimes = () => os.cpus().reduce((a, c) => { const t = c.times; a.busy += t.user + t.nice + t.sys + t.irq; a.all += t.user + t.nice + t.sys + t.irq + t.idle; return a }, { busy: 0, all: 0 })
const grupo = (rel: string) => rel.split(/[\\/]/)[0]

/** Memoria (MB) de cada proceso (tasklist es rápido y no carga la PC). */
function processes(): { pid: number; name: string; mb: number }[] {
  const o = execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
  return o.split(/\r?\n/).filter(Boolean).map((l) => {
    const c = l.split('","').map((x) => x.replace(/^"|"$/g, ''))
    return { name: c[0], pid: Number(c[1]), mb: Number(c[4].replace(/[^\d]/g, '')) / 1024 }
  })
}

/** ffmpeg solo decodificando (un hilo, como el análisis): lo mínimo que cuesta leer el tema. */
function soloDecodificar(file: string): Promise<number> {
  const t0 = performance.now()
  return new Promise((resolve) => {
    const p = spawn(ffmpeg, ['-threads', '1', '-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-f', 'null', '-'], { windowsHide: true, stdio: 'ignore' })
    p.on('close', () => resolve(performance.now() - t0))
    p.on('error', () => resolve(NaN))
  })
}

interface Fila { id: number; root_id: number; rel_path: string; kind: string; ext: string; codec: string | null; sample_rate: number | null; bits: number | null; channels: number | null; kbps: number | null; duration: number | null; size: number }
const filas = (lib: Library) => lib.db.prepare('SELECT id, root_id, rel_path, kind, ext, codec, sample_rate, bits, channels, kbps, duration, size FROM files WHERE trashed_at IS NULL ORDER BY id').all() as unknown as Fila[]
const trabajo = (f: Fila, file: string) => ({ ffmpeg, file, ext: f.ext, lossless: isLossless(f.codec, f.ext), sampleRate: f.sample_rate, bits: f.bits, channels: f.channels, duration: f.duration, withDj: f.kind !== 'sets' && (f.duration ?? 0) <= 20 * 60 })

async function biblioteca(dir: string, carpeta: string) {
  fs.mkdirSync(dir, { recursive: true })
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe(), () => {})
  await lib.addRoot(carpeta, [{ rel: '', kind: 'musica' }, { rel: 'Sets', kind: 'sets' }])
  const t0 = Date.now()
  await lib.scan()
  return { lib, scanS: (Date.now() - t0) / 1000 }
}

// ---------- etapas: de a un tema ----------
async function etapas(lib: Library, base: string) {
  const fs_ = filas(lib).filter((_, i) => i % ETAPAS_CADA === 0)
  const suelta = await tomarMedicion(`velocidad: etapas del análisis (${LABEL})`)
  const porTema: Record<string, unknown>[] = []
  try {
    for (const f of fs_) {
      const file = path.join(base, f.rel_path)
      const deco = await soloDecodificar(file)
      const raw = await analyzeFile(trabajo(f, file))
      let precisa: { lectura: number; votos: number } | null = null
      if (f.kind === 'musica' && raw.dj?.bpm) {
        try { precisa = ((await analyzePrecise({ ffmpeg, file, duration: f.duration })) as unknown as { tiempos: { lectura: number; votos: number } }).tiempos } catch { precisa = null }
      }
      porTema.push({ grupo: grupo(f.rel_path), ext: f.ext, dur: f.duration, mb: r1(f.size / 1e6), total: raw.ms, soloDecodificar: Math.round(deco), ...raw.tiempos, precisaLectura: precisa?.lectura, precisaVotos: precisa?.votos })
      process.stdout.write('.')
    }
  } finally { suelta() }
  console.log()
  // sumas por etapa (ms) y por minuto de audio
  const claves = ['total', 'soloDecodificar', 'lectura', 'calidad', 'huella', 'bpmTono', 'nativa', 'huecos', 'mp3', 'precisaLectura', 'precisaVotos']
  const minutos = sum(porTema.map((t) => (t.dur as number) ?? 0)) / 60
  const tabla = (filtro: (t: Record<string, unknown>) => boolean) => {
    const ts = porTema.filter(filtro)
    return Object.fromEntries(claves.map((k) => [k, Math.round(sum(ts.map((t) => (t[k] as number) ?? 0)) / Math.max(1, ts.length))]))
  }
  const res = {
    temas: porTema.length, minutosDeAudio: Math.round(minutos),
    promedioPorTema: tabla(() => true),
    porGrupo: Object.fromEntries([...new Set(porTema.map((t) => t.grupo as string))].map((g) => [g, { temas: porTema.filter((t) => t.grupo === g).length, ...tabla((t) => t.grupo === g) }])),
    porTema,
  }
  console.log('Etapas (ms por tema, promedio):', res.promedioPorTema)
  for (const [g, v] of Object.entries(res.porGrupo)) console.log(`  ${g}:`, v)
  return res
}

// ---------- analisis: como la app ----------
async function analisis(lib: Library) {
  const cache = path.resolve('node_modules/.cache/paila-run')
  fs.mkdirSync(cache, { recursive: true })
  const worker = path.join(cache, `analysis-worker-${process.pid}.mjs`)
  await build({ entryPoints: ['packages/core/analysis/worker.ts'], outfile: worker, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', plugins: [externos] })
  const total = lib.trackCount()
  const threads = os.availableParallelism()
  const res: Record<string, unknown>[] = []
  try {
    for (const mode of MODES) {
      lib.db.exec('DELETE FROM analysis')
      const n = /^n\d+$/.test(mode) ? Number(mode.slice(1)) : threadsFor(mode, threads) // "n5": 5 a la vez, para buscar el mejor número
      const suelta = await tomarMedicion(`velocidad: análisis ${mode} (${LABEL})`)
      try {
        const before = new Set(processes().filter((p) => p.name === 'ffmpeg.exe').map((p) => p.pid))
        const pool = new WorkerPool(forkSpawner(worker), n)
        const slots = new Slots(n)
        const mem: { worker: number; ffmpeg: number; workers: number; ffmpegs: number }[] = []
        let c0 = cpuTimes()
        const cpu: number[] = []
        const fases: { fase: string; s: number }[] = []
        let fase = ''
        const t0 = Date.now()
        let cpuMedir = 0 // lo que gasta la medición misma (tasklist), para no contarlo como del análisis
        const sampler = setInterval(() => {
          const u0 = process.cpuUsage()
          const ps = processes(), pids = new Set(pool.pids)
          const w = ps.filter((p) => pids.has(p.pid)), f = ps.filter((p) => p.name === 'ffmpeg.exe' && !before.has(p.pid))
          if (w.length) mem.push({ worker: w.reduce((a, p) => a + p.mb, 0), ffmpeg: f.reduce((a, p) => a + p.mb, 0), workers: w.length, ffmpegs: f.length })
          const c1 = cpuTimes()
          cpu.push((100 * (c1.busy - c0.busy)) / Math.max(1, c1.all - c0.all))
          c0 = c1
          if (lib.status.phase !== fase) { fase = lib.status.phase; fases.push({ fase, s: (Date.now() - t0) / 1000 }) }
          const u = process.cpuUsage(u0); cpuMedir += u.user + u.system
        }, 1000)
        const cpuMain0 = process.cpuUsage()
        const s = await lib.analyze(pool, ffmpeg, slots)
        const t1 = Date.now()
        const cpuMain = process.cpuUsage(cpuMain0)
        clearInterval(sampler)
        await pool.close()
        const allS = (t1 - t0) / 1000
        const precisaEn = fases.find((x) => /Segunda pasada/.test(x.fase))?.s ?? allS
        const ms = (lib.db.prepare('SELECT ms FROM analysis WHERE ms IS NOT NULL').all() as { ms: number }[]).map((r) => r.ms)
        const r = {
          modo: mode, temasALaVez: n, temas: total, errores: s.errors,
          completoS: r1(precisaEn), temasPorMinuto: r1(total / (precisaEn / 60)), sPorTema: r1(precisaEn / total),
          conPrecisaS: r1(allS), precisaS: r1(allS - precisaEn), temasPorMinutoConPrecisa: r1(total / (allS / 60)),
          cpuMediana: Math.round(median(cpu)), cpuPromedio: Math.round(sum(cpu) / Math.max(1, cpu.length)),
          procesoPrincipalCpuS: r1((cpuMain.user + cpuMain.system - cpuMedir) / 1e6), medicionCpuS: r1(cpuMedir / 1e6),
          memoriaPorWorkerMB: Math.round(median(mem.map((m) => m.worker / m.workers))), memoriaPicoMB: Math.round(Math.max(0, ...mem.map((m) => m.worker + m.ffmpeg))),
          ffmpegALaVez: median(mem.map((m) => m.ffmpegs)),
          msPorTemaEnElWorker: Math.round(median(ms)),
          fases,
        }
        console.log({ ...r, fases: undefined })
        // lo que dio cada tema (sin lo que cambia de una corrida a otra: fecha y tiempo), para comparar antes y después
        if (!out.resultados) {
          const filasA = lib.db.prepare('SELECT f.rel_path AS rel, a.* FROM analysis a JOIN files f ON f.id = a.file_id ORDER BY f.rel_path').all() as Record<string, unknown>[]
          const otro = lib.db.prepare('SELECT f.rel_path AS rel, o.textos FROM analysis_otro o JOIN files f ON f.id = o.file_id').all() as { rel: string; textos: string }[]
          const textos = new Map(otro.map((x) => [x.rel, x.textos]))
          out.resultados = Object.fromEntries(filasA.map(({ rel, file_id: _id, analyzed_at: _at, ms: _ms, prints_at: _p, ...x }) => [rel as string, { ...x, otro: textos.get(rel as string) ?? null }]))
        }
        res.push(r)
      } finally { suelta() }
    }
  } finally { fs.rmSync(worker, { force: true }) }
  return res
}

// ---------- tags ----------
async function tags(dirDatos: string, base: string) {
  // copia aparte (los tags nunca se escriben en la muestra); los sets quedan afuera: no se les suelen cambiar tags en tanda
  const copia = path.join(path.dirname(path.resolve(FOLDER)), `velocidad-tags-${process.pid}`)
  const elegidos: string[] = []
  const recorrer = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'Sets') recorrer(p) } else if (/\.(mp3|flac|wav|aiff|m4a|opus)$/i.test(e.name)) elegidos.push(p) } }
  recorrer(base)
  const lista = elegidos.sort().slice(0, N_TAGS)
  for (const f of lista) { const d = path.join(copia, path.relative(base, f)); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(f, d) }
  const res: Record<string, unknown> = {}
  try {
    const { lib } = await biblioteca(path.join(dirDatos, 'tags'), copia)
    const fs_ = filas(lib)
    // la huella del sonido que dejaría el análisis (Aplicar la usa como "antes"), sacada de a 4 sin medir
    const ins = lib.db.prepare('INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, audio_md5, audio_size, audio_mtime, prints_at) VALUES (?, 99, ?, ?, ?, ?, ?, ?, ?)')
    const cola = [...fs_]
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let f = cola.shift(); f; f = cola.shift()) {
        const file = path.join(copia, f.rel_path)
        const st = fs.statSync(file)
        try { ins.run(f.id, st.size, st.mtimeMs, new Date().toISOString(), await pcmHash(ffmpeg, file), st.size, st.mtimeMs, new Date().toISOString()) } catch { /* sin huella: escribe igual, decodificando el original */ }
      }
    }))

    // 1) etapas de un tema, de a uno (20 temas, los primeros de cada formato), en temporales aparte
    const suelta1 = await tomarMedicion(`velocidad: tags de a uno (${LABEL})`)
    const etapasTags: Record<string, number | string>[] = []
    try {
      const porExt = new Map<string, Fila[]>()
      for (const f of fs_) porExt.set(f.ext, [...(porExt.get(f.ext) ?? []), f])
      const muestra = [...porExt.values()].flatMap((xs) => xs.slice(0, Math.max(2, Math.round(20 * xs.length / fs_.length))))
      for (const f of muestra) {
        const file = path.join(copia, f.rel_path)
        const tmp = path.join(copia, '_PAILA', 'escribiendo', `etapas.${f.ext}`)
        const delta = path.join(copia, '_PAILA', 'respaldos', 'etapas.paila')
        fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.mkdirSync(path.dirname(delta), { recursive: true })
        const t: Record<string, number | string> = { ext: f.ext, mb: r1(f.size / 1e6) }
        let m = performance.now()
        const lap = (k: string) => { const n = performance.now(); t[k] = Math.round((n - m) * 10) / 10; m = n }
        fs.copyFileSync(file, tmp); lap('copiar')
        readTags(file, { exact: true }); lap('leerAntes')
        writeTags(tmp, { album: 'Prueba de velocidad' }); lap('escribir')
        readTags(tmp, { exact: true }); lap('releer')
        await pcmHash(ffmpeg, tmp); lap('huellaSonido')
        await saveDelta(file, tmp, delta, { fileId: f.id, rel: f.rel_path }); lap('respaldoLiviano')
        const fd = fs.openSync(tmp, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd); lap('sincronizar')
        const otro = `${tmp}.final`
        fs.copyFileSync(file, otro); m = performance.now() // reemplazar sobre una copia (no se toca la copia de la tanda)
        await reemplazarEsperando(tmp, otro, versionArchivo(otro)); lap('reemplazar')
        fs.rmSync(otro, { force: true })
        etapasTags.push(t)
      }
      fs.rmSync(path.join(copia, '_PAILA'), { recursive: true, force: true })
    } finally { suelta1() }
    const claves = ['copiar', 'leerAntes', 'escribir', 'releer', 'huellaSonido', 'respaldoLiviano', 'sincronizar', 'reemplazar']
    res.deAUno = { temas: etapasTags.length, promedioMs: Object.fromEntries(claves.map((k) => [k, r1(sum(etapasTags.map((t) => t[k] as number)) / etapasTags.length)])), porTema: etapasTags }
    console.log('Tags de a uno (ms promedio):', (res.deAUno as { promedioMs: unknown }).promedioMs)

    // 2) la tanda entera con Cambios pendientes (lo mismo que hace Aplicar)
    const ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dirDatos, 'tags', 'resguardo'))
    ch.stage(fs_.map((f) => f.id), 'album', 'Prueba de velocidad (tanda)')
    const suelta2 = await tomarMedicion(`velocidad: tanda de tags (${LABEL})`)
    try {
      let c0 = cpuTimes()
      const cpu: number[] = []
      const sampler = setInterval(() => { const c1 = cpuTimes(); cpu.push((100 * (c1.busy - c0.busy)) / Math.max(1, c1.all - c0.all)); c0 = c1 }, 1000)
      const cpuMain0 = process.cpuUsage()
      const t0 = Date.now()
      const r = await ch.apply()
      const s = (Date.now() - t0) / 1000
      const cpuMain = process.cpuUsage(cpuMain0)
      clearInterval(sampler)
      // cómo quedó cada archivo, byte a byte (para comparar antes y después)
      res.huellas = Object.fromEntries(await Promise.all(fs_.map(async (f) => [f.rel_path, await fileSha1(path.join(copia, f.rel_path))] as const)))
      res.tanda = { temas: fs_.length, aplicados: r.applied, fallados: r.failed.length, errores: r.failed.slice(0, 5).map((x) => x.error), s: r1(s), temasPorMinuto: r1(fs_.length / (s / 60)), sPorTema: Math.round((s / fs_.length) * 100) / 100, cpuMediana: Math.round(median(cpu)), procesoPrincipalCpuS: r1((cpuMain.user + cpuMain.system) / 1e6) }
      console.log('Tanda de tags:', res.tanda)
    } finally { suelta2() }
    lib.close()
  } finally {
    fs.rmSync(copia, { recursive: true, force: true })
  }
  return res
}

async function main() {
  const base = path.resolve(FOLDER)
  const dirDatos = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-velocidad-'))
  try {
    const { lib, scanS } = await biblioteca(path.join(dirDatos, 'analisis'), base)
    out.temas = lib.trackCount()
    out.escaneoS = scanS
    console.log(`${out.cpu} · ${out.hilos} hilos · ${out.temas} temas · etiqueta: ${LABEL}`)
    if (PARTES.includes('etapas')) out.etapas = await etapas(lib, base)
    if (PARTES.includes('analisis')) out.analisis = await analisis(lib)
    lib.close()
    if (PARTES.includes('tags')) out.tags = await tags(dirDatos, base)
  } finally {
    fs.rmSync(dirDatos, { recursive: true, force: true })
    if (SALIDA) fs.writeFileSync(SALIDA, JSON.stringify(out, null, 1))
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1 })
