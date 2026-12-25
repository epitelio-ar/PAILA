// Mide el scratch de la onda de cerca en la app compilada (E98): si la onda sigue fluida mientras se arrastra con sonido (contra
// arrastrar mudo, como en la 1.1.14), qué pasa cuando el arrastre cruza de un tramo de audio al siguiente, cuánto tarda en llegar el
// audio en un tema de 5 minutos y en uno de 2 horas (al principio y al final), y cuánta memoria ocupa. Antes: `npm run build`.
//
//   node scripts/run-ts.mjs scripts/medir-scratch-app.ts [--json salida.json] [--guardar]
//
// No molesta y no suena (scripts/medir-onda/scratch.ts). Tarda unos minutos: arma dos temas de 2 horas. Para medir tiempos, que corra sola.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { puertoLibre, type App } from './conducir'
import { espera, mouse, preparar, type TemaDePrueba } from './medir-onda/preparar'
import { AYUDANTE, estado, hasta, manejar, mediana, p95, resumen, tomar } from './medir-onda/scratch'

const TONO = 220, DOS_HORAS = 7200
const TEMAS: TemaDePrueba[] = [
  { nombre: 'Cinco', hz: TONO, seg: 300, archivo: 'a - cinco minutos.flac' },
  { nombre: 'Largo', hz: TONO, seg: DOS_HORAS, archivo: 'b - dos horas.flac' },
  { nombre: 'Largo mp3', hz: TONO, seg: DOS_HORAS, archivo: 'c - dos horas variable.mp3', opc: ['-c:a', 'libmp3lame', '-q:a', '2'] },
]
const medido: Record<string, unknown> = {}
const anotar = (que: string, dato: unknown) => { medido[que] = dato; console.log(que, JSON.stringify(dato)) }
const mb = (n: number) => Math.round(n / 1048576)

/** La memoria propia (MB) de los procesos de ESTA app: el principal, la pantalla (ahí vive el plato) y todos juntos. */
function memoria(pid: number) {
  if (process.platform !== 'win32') {
    // en Mac, lo residente que da `ps` (incluye lo compartido: sirve para ver si crece, no para comparar con Windows)
    const filas = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)!)
      .map(([, id, padre, kb, que]) => ({ id: +id, padre: +padre, propia: +kb * 1024, pantalla: que.includes('--type=renderer') })).filter((f) => f.id === pid || f.padre === pid)
    const suma = (x: typeof filas) => mb(x.reduce((s, f) => s + f.propia, 0))
    return { principal: suma(filas.filter((f) => f.id === pid)), pantalla: suma(filas.filter((f) => f.pantalla)), todo: suma(filas) }
  }
  const filas = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='electron.exe'\" | ForEach-Object { '{0} {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId, $_.PrivatePageCount, ($_.CommandLine -match '--type=renderer') }"], { encoding: 'utf8', windowsHide: true })
    .trim().split(/\r?\n/).map((l) => l.trim().split(' ')).map(([id, padre, propia, pantalla]) => ({ id: +id, padre: +padre, propia: +propia, pantalla: pantalla === 'True' }))
  const hijos = filas.filter((f) => f.padre === pid)
  return { principal: mb(filas.find((f) => f.id === pid)?.propia ?? 0), pantalla: mb(hijos.filter((f) => f.pantalla).reduce((s, f) => s + f.propia, 0)), todo: mb([...hijos, ...filas.filter((f) => f.id === pid)].reduce((s, f) => s + f.propia, 0)) }
}

/** Cuadros por segundo y los cuadros más largos (ms) de lo anotado. */
function cuadros(c: number[]) {
  const d = c.slice(1).map((t, i) => t - c[i])
  return { porSegundo: d.length ? Math.round((d.length / (c.at(-1)! - c[0])) * 1000) : 0, mediana: +mediana(d).toFixed(1), p95: +p95(d).toFixed(1), masLargo: +Math.max(0, ...d).toFixed(1), deMasDe34: d.filter((x) => x > 34).length }
}

async function medir(app: App, puerto: number, ids: number[]) {
  const m = await mouse(puerto), pid = app.pid
  const { x, y, volumen } = await app.js<{ x: number; y: number; volumen: number }>(AYUDANTE)
  if (volumen !== 0) throw new Error(`El reproductor no está con el volumen en cero (${volumen}): no sigo`)
  /** Con el mouse lejos, lleva el tema a `s`; después lo acerca y espera el audio de ahí: cuánto tardó desde que el mouse llegó. */
  const traer = async (s: number) => {
    await m.pasa(x, y - 500)
    await app.js(`document.querySelector('.player audio').currentTime = ${s}; 0`); await espera(500)
    await m.pasa(x, y)
    return hasta(async () => { const p = (await estado(app)).puesto; return !!p && p.desde <= Math.max(0, s - 8) && (p.hasta >= s + 8 || p.final) }, 30_000)
  }
  await espera(3000)
  const antes = memoria(pid)
  await m.pasa(x, y)
  anotar('5 minutos: abrir la salida y traer el primer audio (ms)', await hasta(async () => !!(await estado(app)).puesto, 10_000))
  const e = await estado(app), hz = e.hz
  await espera(1500)
  anotar('memoria antes de acercar el mouse y después, con la salida abierta y 40 s de audio (MB)', { antes, despues: memoria(pid) })

  // ¿la onda sigue fluida? El mismo arrastre de 5 s a velocidad normal, con sonido y mudo (sin plato, como la 1.1.14)
  await m.aprieta(x, y)
  const l0 = await app.js<number>('window.__s.freno.currentTime')
  await manejar(m, y, 300, (t) => x - (100 * t) / 300)
  const spp = (await app.js<number>('window.__s.freno.currentTime') - l0) / 100
  await m.suelta(x - 100, y); await espera(800)
  const fluidez: Record<string, unknown> = {}
  for (const vuelta of ['con sonido', 'mudo', 'con sonido (otra vez)', 'mudo (otra vez)']) {
    await app.js(`window.__s.freno.plato = ${vuelta.startsWith('mudo') ? 'null' : 'window.__s.plato'}; 0`)
    await m.aprieta(x, y); await espera(200); await tomar(app)
    const px = await manejar(m, y, 5000, (t) => x - t / 1000 / spp)
    const a = await tomar(app)
    await m.suelta(px, y); await espera(800)
    fluidez[vuelta] = { ...cuadros(a.cuadros), suena: +Math.max(0, ...a.med.map((q) => q[5])).toFixed(2) }
  }
  await app.js('window.__s.freno.plato = window.__s.plato; 0')
  anotar('fluidez de la onda arrastrando 5 s (cuadros)', fluidez)

  // el tema sonando y la onda corriendo mientras llega un tramo nuevo (15 MB): ¿se clava?
  const llegadas: unknown[] = []
  for (const s of [30, 120, 200, 75, 250]) {
    await m.pasa(x, y - 500); await app.js(`document.querySelector('.player audio').currentTime = ${s}; 0`); await espera(700); await tomar(app)
    await m.pasa(x, y)
    const ms = await hasta(async () => { const p = (await estado(app)).puesto; return !!p && p.desde <= s - 8 && p.hasta >= s + 8 }, 10_000)
    await espera(300)
    llegadas.push({ ms, ...cuadros((await tomar(app)).cuadros) })
  }
  anotar('la onda corriendo mientras llega un tramo (5 veces): cuánto tardó y los cuadros', llegadas)

  // un arrastre largo y rápido, que pasa de un tramo de audio al siguiente con la onda agarrada
  await app.tecla(' '); await espera(500)
  await traer(60); await espera(500)
  const p0 = (await estado(app)).puesto
  await m.aprieta(x, y); await espera(200); await tomar(app)
  let px = await manejar(m, y, 6000, (t) => x - (5 * t) / 1000 / spp) // 5×: 30 s de audio en 6 s
  let a = await tomar(app)
  await espera(600)
  const p1 = (await estado(app)).puesto
  await m.suelta(px, y); await espera(600)
  anotar('arrastre que cruza de tramo (5×, 30 s de audio): sonido y cuadros', { de: p0, a: p1, ...resumen(a, hz, TONO), cuadros: cuadros(a.cuadros) })

  // memoria: muchos tramos uno atrás del otro en el tema de 5 minutos
  const m5: number[] = [], t5: number[] = []
  for (let i = 0; i < 12; i++) { t5.push(await traer(20 + ((i * 97) % 260))); await espera(300); m5.push(memoria(pid).pantalla) }
  anotar('5 minutos: 12 tramos seguidos, lo que tardó cada uno (ms) y la memoria de la pantalla después de cada uno (MB)', { ms: t5, pantalla: m5, todo: memoria(pid) })

  // los temas de 2 horas: cuánto tarda el audio al principio, por el medio y cerca del final, y la memoria
  for (const [i, nombre] of [[1, '2 horas FLAC'], [2, '2 horas MP3 variable']] as const) {
    await app.js(`window.dispatchEvent(new CustomEvent('paila:ver-grilla', { detail: { id: ${ids[i]}, desde: 0 } })); 0`)
    await espera(3000)
    const onda = await hasta(() => app.js<boolean>("!!document.querySelector('.grilla-zoom canvas') && !document.querySelector('.gz-aviso')"), 300_000)
    await espera(2000)
    const lugares = [0, 600, 3600, 6600, 7150, 6600, 30, 5400], ms: number[] = [], mem: number[] = []
    for (const s of lugares) { ms.push(await traer(s)); await espera(300); mem.push(memoria(pid).pantalla) }
    // y que ahí suene: un arrastre de 2 s a velocidad normal cerca del final
    await traer(6600); await espera(300)
    await m.aprieta(x, y); await espera(200); await tomar(app)
    px = await manejar(m, y, 2000, (t) => x - t / 1000 / spp)
    a = await tomar(app)
    await m.suelta(px, y); await espera(500)
    anotar(nombre, { esperandoLaOndaDeCercaMs: onda, lugares, tardaMs: ms, memoriaPantallaMB: mem, memoria: memoria(pid), arrastreCercaDelFinal: resumen({ ...a, med: a.med.filter((q) => q[0] > (a.mano[0]?.[0] ?? 0) + 300) }, hz, TONO), cuadros: cuadros(a.cuadros) })
  }
  const fin = await estado(app)
  anotar('cortes que contó la salida en toda la medición', fin.cortes)
  anotar('salidas abiertas', fin.ctxs)
  await espera(56_000) // en pausa y con el mouse quieto sobre la onda: a los 20 s se deja de mirar y 30 s después la salida se duerme
  anotar('un minuto sin tocar, en pausa y con el mouse sobre la onda: la salida y la memoria (MB)', { estado: (await estado(app)).estado, memoria: memoria(pid) })
  m.cerrar()
}

console.log('armando la música de prueba (dos temas de 2 horas: tarda unos minutos)…')
const { tmp, abrir, mostrar, borrar, ids } = await preparar(TEMAS)
let app: App | null = null
try {
  const puerto = await puertoLibre()
  app = await abrir(puerto)
  await mostrar(app, false)
  await medir(app, puerto, ids)
  anotar('errores de la ventana', app.consola.filter((l) => /^ERROR|^error:/.test(l)).slice(0, 5))
} finally { app?.matar(); if (process.argv.includes('--guardar')) console.log(tmp); else process.on('exit', borrar) }
const json = process.argv.indexOf('--json')
if (json > 0) fs.writeFileSync(process.argv[json + 1], JSON.stringify(medido, null, 1))
