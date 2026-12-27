// NAPIA: ¿a qué hora rinde más Soulseek desde esta PC? (pedido del autor, 09/12/2026). Cada ronda hace las mismas 20 búsquedas
// con sockseek 3.1 con freno y una cuenta de prueba al azar (nunca la del autor), cuenta copias y usuarios, y baja 3 temas chicos
// para medir cuánto tarda la primera copia que sirve y a qué velocidad llega. Lo bajado se borra al final de cada ronda.
// Uso (con el archivo ya armado por esbuild, para que no dependa de la copia de trabajo):
//   node napia-hora.mjs ronda <carpeta> <sockseek.exe>        una ronda ahora; deja <carpeta>/rondas/<fecha-hora>.json
//   node napia-hora.mjs programar <carpeta> <sockseek.exe> 8 3 [desde] [primera]   las rondas cada 3 horas (proceso suelto,
//                                                     oculto); con «desde» (hora ISO) y «primera», retoma un programa ya empezado
//   node napia-hora.mjs informe <carpeta>                     la tabla por hora, en markdown
// Respeta el aviso de medición de velocidad (%TEMP%\paila-medicion.lock): si está, espera hasta 30 min y si no, saltea la ronda.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { sockseekCsv } from '@paila/core/listexport'
import { esElCorrido } from './corrido.mjs'

// Sin Beatles, Fleetwood Mac, «Gasolina» ni Bicep «Glue»: en la ronda de prueba del 09/12 dieron 0 por el límite de búsquedas del
// servidor (las últimas de una tanda larga vuelven vacías; buscados solos dieron cientos), y se cambiaron antes de entenderlo
const BUSQUEDAS: [string, string, string][] = [
  ['rock nacional', 'Soda Stereo', 'Persiana Americana'], ['rock nacional', 'Patricio Rey y sus Redonditos de Ricota', 'Jijiji'],
  ['rock nacional', 'Charly García', 'Demoliendo Hoteles'], ['rock nacional', 'Divididos', 'El 38'],
  ['cumbia', 'Los Palmeras', 'Bombón Asesino'], ['cumbia', 'Damas Gratis', 'Se Te Ve la Tanga'],
  ['cumbia', 'La Nueva Luna', 'Y Ahora Te Vas'], ['cumbia', 'Gilda', 'No Me Arrepiento de Este Amor'],
  ['electrónica', 'Daft Punk', 'One More Time'], ['electrónica', 'Peggy Gou', 'Starry Night'],
  ['electrónica', 'Fred again..', 'Delilah (pull me out of this)'], ['electrónica', 'deadmau5', 'Strobe'],
  ['reggaetón', 'Bad Bunny', 'Tití Me Preguntó'], ['reggaetón', 'Don Omar', 'Danza Kuduro'], ['reggaetón', 'J Balvin', 'Mi Gente'],
  ['clásicos en inglés', 'Queen', 'Bohemian Rhapsody'], ['clásicos en inglés', 'Talking Heads', 'Once in a Lifetime'],
  ['clásicos en inglés', 'David Bowie', 'Heroes'], ['raro', 'Juana Molina', 'Un Día'], ['raro', 'Moondog', "Bird's Lament"],
]
const BAJADAS: [string, string][] = [['Ramones', 'Blitzkrieg Bop'], ['Gilda', 'Fuiste'], ['Charly García', 'Demoliendo Hoteles']]
const LOCK = path.join(os.tmpdir(), 'paila-medicion.lock')
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ahora = () => new Date().toISOString()

/** Sin tildes ni signos, en minúsculas: para ver si un nombre de archivo es de qué búsqueda. */
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const palabras = (s: string) => plano(s).split(' ').filter((w) => w.length > 2)

// con temas (CSV) sockseek da un renglón por archivo ({User, File}); con discos, uno por usuario con sus archivos ({User, Files})
interface Resultado { User: { Username: string; UploadSpeed?: number; HasFreeUploadSlot?: boolean }; File?: { Filename: string }; Files?: { Filename: string }[] }
const archivos = (r: Resultado) => r.Files ?? (r.File ? [r.File] : [])
/** A qué búsqueda corresponde una tanda de resultados de --print json-all: la que más palabras del título comparte con los archivos. */
export function deQuien(tanda: Resultado[], busquedas: [string, string, string][]): number {
  const nombres = plano(tanda.flatMap((r) => archivos(r).map((f) => f.Filename.split('\\').slice(-2).join(' '))).join(' '))
  let mejor = -1, puntos = 0
  busquedas.forEach(([, a, t], i) => {
    const p = palabras(t).filter((w) => nombres.includes(w)).length * 2 + palabras(a).filter((w) => nombres.includes(w)).length
    if (p > puntos) { mejor = i; puntos = p }
  })
  return mejor
}

const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }

/** Corre sockseek oculto, con tope de tiempo; corta por número de proceso (y sus hijos) si se pasa. Devuelve las líneas con su segundo. */
export function correr(exe: string, args: string[], cwd: string, topeMs: number): Promise<{ lineas: [number, string][]; salida: number | null; cortado: boolean }> {
  return new Promise((res) => {
    const t0 = Date.now(), lineas: [number, string][] = []
    const p = spawn(exe, args, { cwd, windowsHide: true })
    let resto = '', cortado = false
    const leer = (b: string) => { resto += b; const ls = resto.split(/\r?\n/); resto = ls.pop() ?? ''; for (const l of ls) lineas.push([(Date.now() - t0) / 1000, l]) }
    p.stdout.setEncoding('utf8').on('data', leer); p.stderr.setEncoding('utf8').on('data', leer)
    const tope = setTimeout(() => { cortado = true; spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }) }, topeMs)
    p.on('close', (c) => { clearTimeout(tope); if (resto) lineas.push([(Date.now() - t0) / 1000, resto]); res({ lineas, salida: c, cortado }) })
  })
}

/** Cuánto tarda en abrir una conexión con el servidor de Soulseek (ms), o null si no contesta en 5 s. */
export const alServidor = () => new Promise<number | null>((res) => {
  const t0 = Date.now(), s = net.connect(2242, 'server.slsknet.org')
  const fin = (v: number | null) => { s.destroy(); res(v) }
  s.setTimeout(5000, () => fin(null)); s.on('connect', () => fin(Date.now() - t0)); s.on('error', () => fin(null))
})

/** Lo que pasaba en la PC: otros sockseek (NAPIA del autor bajando: comparte la conexión), NAPIA abierta, uso de CPU. */
export function contexto(carpeta: string) {
  const ps = spawnSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'sockseek|NAPIA' } | ForEach-Object { $_.Name + '|' + $_.CommandLine }; '#cpu ' + (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average"], { encoding: 'utf8', windowsHide: true }).stdout ?? ''
  const ls = ps.split(/\r?\n/).filter(Boolean)
  const ajenos = ls.filter((l) => /^sockseek/i.test(l) && !l.includes(path.basename(carpeta)))
  return { otrosSockseek: ajenos.length, napiaAbierta: ls.some((l) => /^NAPIA/i.test(l)), cpu: Number(ls.find((l) => l.startsWith('#cpu'))?.slice(5)) || null }
}

/** Una ronda: búsquedas (copias, usuarios, con lugar libre, velocidad que anuncian) y 3 bajadas chicas (primera copia, bajado, velocidad). */
async function ronda(carpeta: string, exe: string) {
  const inicio = new Date(), nombre = inicio.toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const dir = path.join(carpeta, 'rondas'); fs.mkdirSync(dir, { recursive: true })
  const archivo = path.join(dir, `${nombre}.json`)
  for (let i = 0; fs.existsSync(LOCK) && i < 30; i++) await espera(60_000)
  if (fs.existsSync(LOCK)) { fs.writeFileSync(archivo, JSON.stringify({ inicio: inicio.toISOString(), salteada: 'aviso de medición de velocidad' }, null, 1)); return }
  const conf = path.join(carpeta, 'cuenta.conf'), tmp = path.join(carpeta, 'tmp', nombre)
  fs.mkdirSync(tmp, { recursive: true })
  const ctx = contexto(carpeta), servidorMs = await alServidor()
  const puerto = ['--listen-port', ctx.otrosSockseek ? '49996' : '49998']
  // 1) 3 bajadas chicas, con «fast-search» (baja apenas aparece una copia que sirve): primera copia y velocidad real. Van
  // primero: después de las 20 búsquedas el servidor devolvía todo vacío (ronda de las 00:19, 0 de 3)
  fs.writeFileSync(path.join(tmp, 'bajadas.csv'), sockseekCsv(BAJADAS.map(([artist, title]) => ({ artist, title }))))
  const d = await correr(exe, ['bajadas.csv', '--config', conf, '-p', path.join(tmp, 'bajado'), '--progress-json', '--fast-search', '--pref-format', 'mp3', '--search-timeout', '10000', ...puerto], tmp, 10 * 60_000)
  const bajadas = bajadasDe(d.lineas)
  fs.writeFileSync(path.join(dir, `${nombre}-bajadas.log`), d.lineas.filter(([, l]) => !l.includes('download_progress') || l.includes('"percent":100')).map(([t, l]) => `${t.toFixed(1)} ${l}`).join('\n'))
  await espera(90_000) // que se renueve el cupo de búsquedas
  // 2) las 20 búsquedas, sin bajar nada
  fs.writeFileSync(path.join(tmp, 'busquedas.csv'), sockseekCsv(BUSQUEDAS.map(([, artist, title]) => ({ artist, title }))))
  const b = await correr(exe, ['busquedas.csv', '--config', conf, '--print', 'json-all', '--search-timeout', '10000', ...puerto], tmp, 8 * 60_000)
  const porBusqueda = BUSQUEDAS.map(([genero, a, t]) => ({ genero, tema: `${a} - ${t}`, copias: 0, usuarios: 0, conLugar: 0, velocidadMediana: null as number | null }))
  for (const [, l] of b.lineas) {
    if (!l.startsWith('[')) continue
    let tanda: Resultado[]; try { tanda = JSON.parse(l) } catch { continue }
    const i = deQuien(tanda, BUSQUEDAS); if (i < 0) continue
    const usuarios = new Map(tanda.map((r) => [r.User.Username, r.User]))
    porBusqueda[i] = { ...porBusqueda[i], copias: tanda.reduce((n, r) => n + archivos(r).filter((f) => /\.(mp3|flac|wav|aiff?|m4a|ogg|opus)$/i.test(f.Filename)).length, 0),
      usuarios: usuarios.size, conLugar: [...usuarios.values()].filter((u) => u.HasFreeUploadSlot).length, velocidadMediana: mediana([...usuarios.values()].map((u) => u.UploadSpeed ?? 0)) }
  }
  fs.rmSync(tmp, { recursive: true, force: true })
  const fin = { inicio: inicio.toISOString(), hora: inicio.getHours(), fin: ahora(), contexto: ctx, servidorMs,
    busquedas: { segundos: b.lineas.at(-1)?.[0] ?? null, salida: b.salida, cortado: b.cortado, porBusqueda },
    bajadas: { salida: d.salida, cortado: d.cortado, temas: bajadas } }
  fs.writeFileSync(archivo, JSON.stringify(fin, null, 1))
}

/** De los eventos JSON de una corrida: por tema, segundos hasta la primera copia elegida, hasta tenerlo, intentos y velocidad (kB/s). */
export function bajadasDe(lineas: [number, string][]) {
  const temas = new Map<string, { busca?: number; primera?: number; listo?: number; inicioUltimo?: number; tam?: number; intentos: number; ok: boolean }>()
  let busquedaGeneral: number | undefined
  const porTam = new Map<number, string>() // el avance no dice el tema: se lo encuentra por el tamaño del archivo
  for (const [s, l] of lineas) {
    if (!l.startsWith('{')) { if (/searching:/i.test(l) && busquedaGeneral == null) busquedaGeneral = s; continue }
    let e: { type: string; data?: Record<string, unknown> }; try { e = JSON.parse(l) } catch { continue }
    const d = e.data ?? {}, clave = plano(String(d.title ?? ''))
    if (e.type === 'search_start') { const k = plano(String(d.title ?? '')); { const t = temas.get(k); temas.set(k, { ...(t ?? { intentos: 0, ok: false }), busca: t?.busca ?? s }) } }
    if (e.type === 'download_start') {
      const k = [...temas.keys()].find((x) => x && clave.includes(x)) ?? clave
      const t = temas.get(k) ?? { intentos: 0, ok: false, busca: busquedaGeneral }
      temas.set(k, { ...t, primera: t.primera ?? s, inicioUltimo: s, tam: Number(d.size) || t.tam, intentos: t.intentos + 1 })
      if (Number(d.size)) porTam.set(Number(d.size), k)
    }
    // con «fast-search», la 3.x a veces da «Sequence contains no elements» con el archivo ya bajado entero (args.ts, RAPIDO):
    // llegar al 100 % cuenta como bajado
    if (e.type === 'download_progress' && Number(d.totalBytes) > 0 && Number(d.bytesTransferred) >= Number(d.totalBytes)) {
      const k = porTam.get(Number(d.totalBytes)), t = k != null ? temas.get(k) : undefined
      if (k != null && t && !t.ok) temas.set(k, { ...t, listo: s, ok: true })
    }
    if (e.type === 'track_state' && d.terminalOutcome === 'Succeeded') {
      const k = [...temas.keys()].find((x) => x && clave.includes(x)) ?? clave, t = temas.get(k)
      if (t && !t.ok) temas.set(k, { ...t, listo: s, ok: true })
    }
  }
  return [...temas.entries()].map(([tema, t]) => ({ tema, ok: t.ok, intentos: t.intentos,
    primeraCopia: t.busca != null && t.primera != null ? +(t.primera - t.busca).toFixed(1) : null,
    hastaTenerlo: t.busca != null && t.listo != null ? +(t.listo - t.busca).toFixed(1) : null,
    kBs: t.ok && t.tam && t.listo != null && t.inicioUltimo != null && t.listo > t.inicioUltimo ? Math.round(t.tam / 1024 / (t.listo - t.inicioUltimo)) : null }))
}

/** Las rondas a horario fijo desde ahora (cada `cada` horas); una ronda que no pudo empezar a tiempo (PC apagada) queda anotada. */
async function programar(carpeta: string, exe: string, cuantas: number, cada: number, desde?: string, primera = 1) {
  const t0 = desde ? Date.parse(desde) : Date.now(), bitacora = path.join(carpeta, 'programa.log')
  const anotar = (s: string) => fs.appendFileSync(bitacora, `${ahora()} ${s}\n`)
  anotar(`arranca: ${cuantas} rondas cada ${cada} h (pid ${process.pid}; aviso de medición: ${LOCK})`)
  for (let i = primera - 1; i < cuantas; i++) {
    const cuando = t0 + i * cada * 3_600_000
    while (Date.now() < cuando) await espera(Math.min(60_000, cuando - Date.now()))
    if (Date.now() - cuando > 3_600_000) { anotar(`ronda ${i + 1} salteada: empezó tarde (${Math.round((Date.now() - cuando) / 60_000)} min)`); continue }
    anotar(`ronda ${i + 1} empieza`)
    try { await ronda(carpeta, exe); anotar(`ronda ${i + 1} terminó`) } catch (e) { anotar(`ronda ${i + 1} falló: ${String(e)}`) }
  }
  anotar('fin')
}

/** La tabla por hora, en markdown. */
function informe(carpeta: string) {
  const dir = path.join(carpeta, 'rondas')
  const rs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), log = path.join(dir, f.replace(/\.json$/, '-bajadas.log'))
    // las bajadas se vuelven a calcular del registro: así vale también para rondas medidas antes de un arreglo
    if (r.bajadas && fs.existsSync(log)) r.bajadas.temas = bajadasDe(fs.readFileSync(log, 'utf8').split('\n').map((l): [number, string] => [Number(l.slice(0, l.indexOf(' '))), l.slice(l.indexOf(' ') + 1)]))
    return r
  })
  const fila = ['| hora | copias (total 20 búsquedas) | usuarios | con lugar libre | búsquedas sin nada | 1.ª copia (s, mediana) | bajados | velocidad (kB/s, mediana) | servidor (ms) | NAPIA del autor bajando | CPU |', '|---|---|---|---|---|---|---|---|---|---|---|']
  for (const r of rs) {
    const h = new Date(r.inicio).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    if (r.salteada) { fila.push(`| ${h} | salteada: ${r.salteada} |||||||||| `); continue }
    const pb = r.busquedas.porBusqueda as { copias: number; usuarios: number; conLugar: number }[]
    const tm = r.bajadas.temas as { ok: boolean; primeraCopia: number | null; kBs: number | null }[]
    const suma = (k: 'copias' | 'usuarios' | 'conLugar') => pb.reduce((n, x) => n + x[k], 0)
    fila.push(`| ${h} | ${suma('copias')} | ${suma('usuarios')} | ${suma('conLugar')} | ${pb.filter((x) => !x.copias).length} | ${mediana(tm.map((t) => t.primeraCopia).filter((x): x is number => x != null)) ?? '—'} | ${tm.filter((t) => t.ok).length}/${BAJADAS.length} | ${mediana(tm.map((t) => t.kBs).filter((x): x is number => x != null)) ?? '—'} | ${r.servidorMs ?? 'no contestó'} | ${r.contexto.otrosSockseek ? 'sí' : 'no'} | ${r.contexto.cpu ?? '—'} % |`)
  }
  console.log(fila.join('\n'))
}

// solo cuando se lo corre (no cuando un test importa las funciones)
const [modo, carpeta, exe, n, cada, desde, primera] = esElCorrido(import.meta.filename, 'napia-hora.ts') ? process.argv.slice(2) : []
if (modo === 'ronda') await ronda(carpeta, exe)
else if (modo === 'programar') await programar(carpeta, exe, Number(n) || 8, Number(cada) || 3, desde, Number(primera) || 1)
else if (modo === 'informe') informe(carpeta)
else if (modo) { console.error('Uso: ronda|programar|informe <carpeta> [sockseek.exe] [rondas] [horas]'); process.exit(2) }
