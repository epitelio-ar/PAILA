// Mide qué encuentra NAPIA con temas reales, SOLO BUSCANDO (no baja nada): la lista normal ("primera") y la otra vuelta a fondo
// ("vuelta", core/sockseek/otra-vuelta.ts), con los mismos argumentos que usa NAPIA y el sockseek con freno del instalador.
// Usa la cuenta de Soulseek de la config de sockseek (nunca la lee ni la muestra), así que cuida el cupo de búsquedas:
// tandas chicas (un login por tanda), una búsqueda a la vez, menos búsquedas por tiempo que NAPIA y una pausa entre tandas.
// Antes de cada tanda mira que no estén abiertos NAPIA ni SoulseekQt (con la misma cuenta se echan uno al otro): si están, frena.
// Como NAPIA, abre el puerto en el router mientras busca (UPnP o NAT-PMP, con vencimiento) y lo cierra al terminar: sin el
// puerto abierto llegan muchos menos resultados (solo de quienes tienen el suyo abierto) y la medición sale peor que NAPIA.
// Los nombres de los otros usuarios de Soulseek no se guardan; de cada archivo, solo las últimas tres partes de la ruta.
// Uso: node scripts/run-ts.mjs scripts/napia-buscar.ts <muestra.tsv> <salida.json> <primera|vuelta|cualquiera> [--desde salida-primera.json]
//   muestra.tsv: id, artist, title, album, length (con encabezado). "vuelta" y "cualquiera" buscan solo lo que no apareció en --desde.
//   "cualquiera": la otra vuelta sin exigir calidad ni duración (para saber si existe de alguna forma).
// Variables: NAPIA_SOCKSEEK (el .exe), NAPIA_PRUEBA_DIR (carpeta de salida de sockseek, nunca se baja nada), TANDA (20),
//   PAUSA_S (45), POR_TIEMPO (20 búsquedas cada 220 s; NAPIA usa 34), PUERTO (49998), EXTRA (más argumentos, para comparar).
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { buildArgs, listRows } from '../packages/core/sockseek/args'
import { A_FONDO, busquedaLimpia } from '../packages/core/sockseek/otra-vuelta'
import { sockseekCsv } from '../packages/core/listexport'
import { loose } from '../packages/core/names'
import { abrirPuerto, type Apertura } from '../packages/core/sockseek/router'
import type { NapiaOptions } from '@paila/shared/napia'

const [entrada, salida, modo, ...resto] = process.argv.slice(2)
const desde = resto[resto.indexOf('--desde') + 1]
if (!entrada || !salida || !['primera', 'vuelta', 'cualquiera'].includes(modo)) { console.error('Uso: napia-buscar.ts <muestra.tsv> <salida.json> <primera|vuelta|cualquiera> [--desde x.json]'); process.exit(2) }
const EXE = process.env.NAPIA_SOCKSEEK ?? path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'PAILA', 'resources', 'napia', 'recursos', 'sockseek', 'sockseek.exe')
const DIR = process.env.NAPIA_PRUEBA_DIR ?? 'D:/PAILA-trabajo/napia-prueba'
const PUERTO = Number(process.env.PUERTO) || 49998, EXTRA = (process.env.EXTRA ?? '').split(' ').filter(Boolean)
const TANDA = Number(process.env.TANDA) || 20, PAUSA = (Number(process.env.PAUSA_S) || 45) * 1000, POR_TIEMPO = String(Number(process.env.POR_TIEMPO) || 20)

interface Tema { id: string; artist: string; title: string; album: string | null; duration: number | null }
interface Res { id: string; pedido: string; buscado: string; encontrado: boolean; crudos: number | null; archivo: string | null; formato: string | null; kbps: number | null; duracion: number | null; error?: string }

const temas: Tema[] = fs.readFileSync(entrada, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split('\t')).map(([id, artist, title, album, length]) => ({ id, artist, title, album: album || null, duration: Number(length) > 0 ? Number(length) : null }))
let lista = temas
if (modo !== 'primera') {
  const antes: Res[] = JSON.parse(fs.readFileSync(desde, 'utf8')).res
  const ok = new Set(antes.filter((r) => r.encontrado).map((r) => r.id))
  lista = temas.filter((t) => !ok.has(t.id))
}

const opciones: NapiaOptions = { calidad: modo === 'cualquiera' ? 'cualquiera' : 'buena', sacarRemaster: true, primeros: null, saltearTenes: false }
/** Lo que se le pasa a sockseek por tema: la lista normal como la arma NAPIA, o la búsqueda limpia de la otra vuelta. */
const comoVa = (t: Tema) => {
  if (modo === 'primera') return listRows([t], opciones)[0] ?? null
  const b = busquedaLimpia(t)
  return b.title ? { ...b, album: t.album, duration: modo === 'cualquiera' ? null : t.duration } : null
}

/** Otro sockseek, NAPIA o SoulseekQt abiertos (con la misma cuenta se echan): no se busca. */
function ocupado(): string | null {
  try {
    const ps = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(sockseek|SoulseekQt)' -or ($_.Name -eq 'PAILA.exe' -and $_.CommandLine -match '--napia') } | ForEach-Object { $_.Name + ' ' + $_.ProcessId }"], { encoding: 'utf8', timeout: 30_000 }).trim()
    return ps || null
  } catch { return null }
}

const corta = (f: string) => f.replace(/\\/g, '/').split('/').filter(Boolean).slice(-3).join('/')
const res: Res[] = []
const guardar = (extra: object = {}) => fs.writeFileSync(salida, JSON.stringify({ modo, exe: EXE, args: argsDe('<lista.csv>'), ritmo: { tanda: TANDA, pausaS: PAUSA / 1000, busquedasCada220s: Number(POR_TIEMPO), concurrentes: 1 }, ...extra, res }, null, 1))

function argsDe(csv: string) {
  const base = buildArgs({ csvPath: csv, outputDir: DIR, options: opciones, freno: true, sinAcciones: true })
  const fondo = modo === 'primera' ? [] : A_FONDO
  return [...base, ...fondo, ...(modo === 'cualquiera' ? ['--length-tol', '-1'] : []), '--no-write-index', '--concurrent-searches', '1', '--concurrent-jobs', '1', '--searches-per-time', POR_TIEMPO, '--listen-port', String(PUERTO), ...EXTRA, '--print', 'json']
}

async function correrTanda(filas: { t: Tema; v: NonNullable<ReturnType<typeof comoVa>> }[], n: number) {
  const csv = path.join(path.dirname(path.resolve(salida)), `tanda-${modo}-${n}.csv`)
  fs.writeFileSync(csv, sockseekCsv(filas.map((f) => f.v)))
  const args = argsDe(csv)
  const out = await new Promise<{ code: number | null; texto: string }>((resolve) => {
    const p = spawn(EXE, args, { windowsHide: true })
    let texto = '', hechos = 0
    // cada tema que termina se anota al momento: con la vuelta a fondo una tanda tarda ~10 min y sin esto parecía trabada
    p.stdout.setEncoding('utf8').on('data', (d: string) => {
      texto += d
      const n = (texto.match(/"lifecycleState":"Terminal"/g) ?? []).length
      if (n > hechos) { hechos = n; console.log(`  · ${res.length + n}/${total} (${Math.round((Date.now() - t0) / 60000)} min)`) }
    })
    p.stderr.setEncoding('utf8').on('data', (d: string) => (texto += d))
    // tope por tanda (3 min por tema): si sockseek se queda sin contestar, se corta solo y la tanda cuenta como no encontrada
    const tope = setTimeout(() => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F']) } catch { /* ya terminó */ } }, (5 + 3 * filas.length) * 60_000)
    p.on('close', (code) => { clearTimeout(tope); resolve({ code, texto }) })
  })
  fs.rmSync(csv, { force: true })
  const lineas = out.texto.split(/\r?\n/)
  const resultados = lineas.filter((l) => l.startsWith('['))
  const estados = lineas.filter((l) => l.startsWith('{"type":"track_state"')).map((l) => JSON.parse(l).data).filter((d) => d.lifecycleState === 'Terminal')
  const error = lineas.find((l) => /\[error\]|Unknown argument|Input error/i.test(l))
  filas.forEach((f, i) => {
    let arr: { File: { Filename: string; Bitrate?: number; Length?: number; BitDepth?: number } }[] = []
    try { arr = resultados.length === filas.length ? JSON.parse(resultados[i]) : [] } catch { /* línea rota */ }
    const file = arr[0]?.File
    const est = estados.find((e) => loose(`${e.title}`) === loose(f.v.title)) ?? estados[i]
    res.push({
      id: f.t.id, pedido: `${f.t.artist} - ${f.t.title}`, buscado: `${f.v.artist} - ${f.v.title}`, encontrado: !!file,
      crudos: typeof est?.rawResultCount === 'number' ? est.rawResultCount : null,
      archivo: file ? corta(file.Filename) : null, formato: file ? path.extname(file.Filename).slice(1).toLowerCase() : null,
      kbps: file?.Bitrate ?? (file?.BitDepth ? 1411 : null), duracion: file?.Length ?? null,
      ...(error && !file ? { error: error.slice(0, 160) } : resultados.length !== filas.length ? { error: `salieron ${resultados.length} resultados para ${filas.length} temas` } : {}),
    })
  })
  return { code: out.code, error }
}

const filas = lista.map((t) => ({ t, v: comoVa(t) })).filter((f): f is { t: Tema; v: NonNullable<ReturnType<typeof comoVa>> } => !!f.v)
const total = filas.length
const t0 = Date.now()
let puerto: Apertura | null = null
try { puerto = await abrirPuerto(PUERTO, { lease: 3600 }) } catch { /* sin router: se busca igual */ }
const cerrar = async () => { if (puerto?.ok) await puerto.cerrar().catch(() => {}) }
console.log(puerto?.ok ? `Puerto ${PUERTO} abierto en el router (${puerto.mapeo.via})` : `Puerto ${PUERTO} sin abrir: ${puerto && !puerto.ok ? puerto.detalle : 'sin router'}`)
console.log(`${modo}: ${filas.length} temas en tandas de ${TANDA}, ${POR_TIEMPO} búsquedas cada 220 s, pausa ${PAUSA / 1000} s`)
for (let i = 0; i < filas.length; i += TANDA) {
  const quien = ocupado()
  if (quien) { console.log(`Frenado: está abierto ${quien}`); guardar({ frenado: quien }); await cerrar(); process.exit(3) }
  if (puerto?.ok) await puerto.renovar().catch(() => false)
  const r = await correrTanda(filas.slice(i, i + TANDA), i / TANDA)
  const hechos = res.length, ok = res.filter((x) => x.encontrado).length
  console.log(`[${Math.round((Date.now() - t0) / 60000)} min] ${hechos}/${filas.length} · encontrados ${ok}${r.error ? ` · ${r.error.slice(0, 100)}` : ''}`)
  guardar({ minutos: Math.round((Date.now() - t0) / 60000) })
  if (r.error && /Unknown argument|Input error/i.test(r.error)) { console.log('sockseek no aceptó los argumentos: no tiene sentido seguir'); break }
  if (i + TANDA < filas.length) await new Promise((ok) => setTimeout(ok, PAUSA))
}
await cerrar()
guardar({ minutos: Math.round((Date.now() - t0) / 60000), fin: true, puertoAbierto: !!puerto?.ok })
console.log(`Listo: ${res.filter((x) => x.encontrado).length}/${res.length} encontrados`)
