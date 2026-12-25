// NAPIA: la prueba larga de «una sola conexión a Soulseek» (G10, docs/pruebas/2026-12-13-conexion-unica.md). Deja prendido el
// servidor de sockseek (`sockseek daemon`) muchas horas y le manda trabajo como un día normal: listas chicas seguido, una grande
// de vez en cuando, «Ver qué hay en la red» cada tanto (también mientras baja, que es lo nuevo) y, de vez en cuando, una lista
// cancelada a la mitad pidiéndoselo al servidor. Anota cada corte, cada reconexión, la memoria y cómo terminó cada trabajo.
// Entra con la cuenta de la config de sockseek (este script no la lee). Baja a <carpeta>/bajadas: nunca a D:\Música.
// Al terminar (o con Ctrl+C) cancela lo que quede y apaga el servidor por su número de proceso.
// Uso:
//   node scripts/run-ts.mjs scripts/conexion-larga.ts <carpeta> <sockseek.exe> [--horas 8] [--escucha 49998] [--echar]
//        [--simulado <carpeta de archivos>]   (sin cuenta: sockseek hace de Soulseek con esos archivos, minutos en vez de horas)
//   node scripts/run-ts.mjs scripts/conexion-larga.ts informe <carpeta>
// --echar: al final entra con la misma cuenta desde otro sockseek (una búsqueda) y mira que el servidor NO vuelva a entrar
// solo (con el sockseek de NAPIA 3.1.0-napia.4 o más: SOCKSEEK_DAEMON_KICKED_STAY_OUT). Con uno más viejo se pelearían la cuenta.
// Tests de las partes puras: tests/conexion-larga.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { sockseekCsv } from '@paila/core/listexport'
import { CALIDAD_ARGS, ACCION_VACIA } from '@paila/core/sockseek/args'
import { hechoDe } from '@paila/core/sockseek/servidor'

/** Temas muy compartidos para bajar (los de la medición de ritmo y más): casi siempre hay copia, así un fallo dice algo. */
export const PARA_BAJAR: [string, string][] = [
  ['The Beatles', 'Let It Be'], ['Queen', 'Bohemian Rhapsody'], ['Michael Jackson', 'Billie Jean'], ['Nirvana', 'Smells Like Teen Spirit'],
  ['Fleetwood Mac', 'Dreams'], ['ABBA', 'Dancing Queen'], ['Bob Marley', 'One Love'], ['Eagles', 'Hotel California'],
  ['Daft Punk', 'One More Time'], ['Madonna', 'Like a Prayer'], ['John Lennon', 'Imagine'], ['The Beatles', 'Hey Jude'],
  ['Oasis', 'Wonderwall'], ['Bee Gees', "Stayin' Alive"], ['a-ha', 'Take On Me'], ['Toto', 'Africa'],
  ['The Police', 'Every Breath You Take'], ['Stevie Wonder', 'Superstition'], ['Aretha Franklin', 'Respect'], ['Gloria Gaynor', 'I Will Survive'],
  ['AC/DC', 'Back in Black'], ['R.E.M.', 'Losing My Religion'], ['Radiohead', 'Creep'], ['Daft Punk', 'Get Lucky'],
  ['Adele', 'Rolling in the Deep'], ['The Beatles', 'Yesterday'], ['Bob Dylan', 'Like a Rolling Stone'], ['Dire Straits', 'Sultans of Swing'],
  ['The Clash', 'London Calling'], ['Blondie', 'Heart of Glass'], ['Eurythmics', 'Sweet Dreams'], ['Depeche Mode', 'Enjoy the Silence'],
  ['New Order', 'Blue Monday'], ['The Killers', 'Mr. Brightside'], ['Metallica', 'Enter Sandman'], ['Amy Winehouse', 'Rehab'],
  ['Kate Bush', 'Running Up That Hill'], ['Pink Floyd', 'Wish You Were Here'], ['The Rolling Stones', 'Paint It Black'], ['David Bowie', 'Space Oddity'],
  ['U2', 'With or Without You'], ['The Cure', 'Just Like Heaven'], ['Coldplay', 'Yellow'], ['Elton John', 'Rocket Man'],
  ['Soda Stereo', 'De Música Ligera'], ['Virus', 'Wadu Wadu'], ['Charly García', 'Demoliendo Hoteles'], ['Los Fabulosos Cadillacs', 'Matador'],
  ['Gustavo Cerati', 'Crimen'], ['Los Abuelos de la Nada', 'Mil Horas'], ['Babasónicos', 'Irresponsables'], ['Sumo', 'Mañana en el Abasto'],
  ['Spinetta', 'Seguir viviendo sin tu amor'], ['Fito Páez', 'Mariposa Tecknicolor'], ['Los Redondos', 'Ji Ji Ji'], ['Calle 13', 'Atrévete-te-te'],
  ['Manu Chao', 'Clandestino'], ['Café Tacvba', 'Eres'], ['Shakira', 'Ciega, Sordomuda'], ['Juana Molina', 'Un Día'],
]
/** Lo que se mira con «Ver qué hay en la red» (solo busca): fácil, difícil y lo que casi nadie tiene. */
export const PARA_MIRAR = [
  'de musica ligera soda stereo', 'Soda Stereo - De Música Ligera', 'Virus - Wadu Wadu', 'babasonicos los calientes romina cohn remix',
  'Perota Chingo - Ríos', 'Bersuit Vergarabat - Mi Caramelo', 'Los Gardelitos - Anabel', 'Daddy Yankee - Pose', 'Almafuerte - Buitres',
  'Charly García - Los Dinosaurios', 'Miranda! - Don', 'Illya Kuryaki - Jaguar House', 'Kevin Johansen - Sur o no Sur', 'Divididos - Spaghetti del Rock',
]

const RITMO = { listaChicaMin: 10, chicos: 3, listaGrandeMin: 120, grandes: 15, mirarSeg: 120, cancelarCada: 8, sondeoSeg: 30 }
const SIMULADO = { listaChicaMin: 0.3, chicos: 3, listaGrandeMin: 2, grandes: 8, mirarSeg: 5, cancelarCada: 3, sondeoSeg: 3 }

/** Los KB de memoria de una línea de `tasklist /FO CSV /NH` («"sockseek.exe","16240","Console","1","96.272 KB"»): MB, o null. */
export function memoriaMb(linea: string): number | null {
  const m = /"([\d.,\s]+)\s*K/.exec(linea)
  return m ? Math.round(Number(m[1].replace(/\D/g, '')) / 1024) : null
}

/** Qué dice una línea del registro del servidor: lo mismo que mira NAPIA (core/sockseek/servidor.ts). */
export { hechoDe }
export type Hecho = NonNullable<ReturnType<typeof hechoDe>>

export interface Trabajo { tipo: 'lista' | 'grande' | 'mirar' | 'cancelada'; nombre: string; inicio: number; fin: number; salida: number | null; temas: number; bajados: number; fallados: number; resultados?: number; cortado?: boolean; despuesDeCancelar?: number }

/** Cómo terminó una lista, según los avisos `track_state` de `--progress-json`. */
export function cuentaLista(lineas: string[]): { bajados: number; fallados: number } {
  let bajados = 0, fallados = 0
  for (const l of lineas) {
    if (!l.startsWith('{')) continue
    try {
      const e = JSON.parse(l) as { type?: string; data?: { terminalOutcome?: string } }
      if (e.type !== 'track_state') continue
      if (e.data?.terminalOutcome === 'Succeeded') bajados++
      else if (e.data?.terminalOutcome === 'Failed') fallados++
    } catch { /* línea cortada */ }
  }
  return { bajados, fallados }
}

/** Cuántas copias trajo «Ver qué hay en la red» (`--print json-all`: una lista JSON). */
export function cuentaResultados(salida: string): number | null {
  const i = salida.indexOf('[')
  if (i < 0) return null
  try { return (JSON.parse(salida.slice(i)) as unknown[]).length } catch { return null }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const hora = (t: number) => new Date(t).toLocaleTimeString('es-AR', { hour12: false })

function puertoLibre(): Promise<number> {
  return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)) }); s.on('error', rej) })
}

function memoria(pid: number): number | null {
  const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'latin1', windowsHide: true })
  return memoriaMb(r.stdout ?? '')
}

/** Corre un sockseek cliente y junta su salida; a los `topeMs` lo cancela en el servidor y mata el proceso. */
function cliente(exe: string, args: string[], cwd: string, topeMs: number, cancelar: () => Promise<void>): Promise<{ lineas: string[]; salida: number | null; cortado: boolean }> {
  return new Promise((res) => {
    const p = spawn(exe, args, { cwd, windowsHide: true }), lineas: string[] = []
    let resto = '', cortado = false
    const leer = (b: string) => { resto += b; const ls = resto.split(/\r?\n/); resto = ls.pop() ?? ''; lineas.push(...ls) }
    p.stdout.setEncoding('utf8').on('data', leer); p.stderr.on('data', () => {})
    const tope = setTimeout(() => { cortado = true; void cancelar().finally(() => { if (p.pid) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }) }) }, topeMs)
    p.on('close', (c) => { clearTimeout(tope); if (resto) lineas.push(resto); res({ lineas, salida: c, cortado }) })
  })
}

async function prueba(carpeta: string, exe: string, opciones: string[]) {
  const val = (n: string) => { const i = opciones.indexOf(n); return i >= 0 ? opciones[i + 1] : undefined }
  const simulado = val('--simulado'), r = simulado ? SIMULADO : RITMO
  const horas = Number(val('--horas') ?? (simulado ? 0.1 : 8)), fin = Date.now() + horas * 3600_000
  for (const d of ['listas', 'indices', 'bajadas', 'trabajos']) fs.mkdirSync(path.join(carpeta, d), { recursive: true })
  const anotar = (archivo: string, o: object) => fs.appendFileSync(path.join(carpeta, archivo), JSON.stringify({ t: Date.now(), ...o }) + '\n')
  const puerto = await puertoLibre(), url = `http://127.0.0.1:${puerto}`
  const motor = ['--listen-port', val('--escucha') ?? '49998', '--concurrent-searches', '2']
  const daemon: ChildProcess = spawn(exe, ['daemon', '--server-port', String(puerto), '-o', path.join(carpeta, 'bajadas'), ...motor,
    ...(simulado ? ['--no-config', '--mock-files-dir', simulado, '--mock-files-slow'] : [])], {
    cwd: carpeta, windowsHide: true, env: { ...process.env, AllowedHosts: '127.0.0.1', SOCKSEEK_DAEMON_KICKED_STAY_OUT: '1', SOCKSEEK_RECONNECT_MAX_SECONDS: '300' },
  })
  const pid = daemon.pid!
  fs.writeFileSync(path.join(carpeta, 'servidor.json'), JSON.stringify({ pid, puerto, exe, inicio: Date.now(), horas, simulado: !!simulado }, null, 1))
  const log = fs.createWriteStream(path.join(carpeta, 'servidor.log'), { flags: 'a' })
  let restoLog = ''
  const leerLog = (b: string) => {
    log.write(b); restoLog += b
    const ls = restoLog.split(/\r?\n/); restoLog = ls.pop() ?? ''
    for (const l of ls) { const h = hechoDe(l); if (h) { anotar('hechos.jsonl', { hecho: h, linea: l.slice(0, 300) }); console.log(`${hora(Date.now())} ${h}: ${l.slice(0, 160)}`) } }
  }
  daemon.stdout!.setEncoding('utf8').on('data', leerLog); daemon.stderr!.setEncoding('utf8').on('data', leerLog)
  let vivo = true
  daemon.on('close', (c) => { vivo = false; anotar('hechos.jsonl', { hecho: 'servidor-cerrado', codigo: c }) })
  const apagar = () => { if (vivo) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }) }
  process.on('SIGINT', () => { apagar(); process.exit(130) })
  process.on('exit', apagar)

  const api = async (ruta: string, metodo = 'GET') => { try { const x = await fetch(url + ruta, { method: metodo, signal: AbortSignal.timeout(10_000) }); return x.ok ? await x.json() : null } catch { return null } }
  for (let i = 0; i < 40 && !(await api('/api/server/info')); i++) await espera(500)
  console.log(`${hora(Date.now())} servidor ${pid} en ${url} hasta ${hora(fin)}`)

  // sondeo: estado de la conexión y memoria
  let ultimo = ''
  const sondeo = setInterval(() => void api('/api/server/status').then((s: { soulseekClient?: { state?: string }; activeJobCount?: number; restartCount?: number } | null) => {
    const estado = s?.soulseekClient?.state ?? (vivo ? 'sin respuesta' : 'cerrado')
    anotar('muestras.jsonl', { estado, activos: s?.activeJobCount ?? null, reinicios: s?.restartCount ?? null, mb: vivo ? memoria(pid) : null })
    if (estado !== ultimo) { anotar('hechos.jsonl', { hecho: 'estado', estado }); ultimo = estado }
  }), r.sondeoSeg * 1000)

  const base = (nombre: string) => ['--remote', url, '--workflow-id', randomUUID(), ...(simulado ? ['--no-config'] : []), '--index-path', path.join(carpeta, 'indices', `${nombre}.csv`)]
  const cancelarFlujo = (args: string[]) => async () => { await api(`/api/workflows/${args[args.indexOf('--workflow-id') + 1]}/cancel`, 'POST') }
  let n = 0, pos = 0, siguienteGrande = Date.now() + r.listaGrandeMin * 60_000
  const trabajos: Promise<void>[] = []
  const lista = (tipo: 'lista' | 'grande') => {
    n++
    const cuantos = tipo === 'grande' ? r.grandes : r.chicos, nombre = `${tipo}-${String(n).padStart(3, '0')}`
    const temas = Array.from({ length: cuantos }, () => PARA_BAJAR[pos++ % PARA_BAJAR.length]).map(([artist, title]) => ({ artist, title }))
    const csv = path.join(carpeta, 'listas', `${nombre}.csv`); fs.writeFileSync(csv, sockseekCsv(temas))
    const args = [csv, '--input-type', 'csv', ...base(nombre), ...CALIDAD_ARGS.buena, '--search-timeout', '8000', '--wildcard-retry', '--pref-strict-album', '--remove-ft',
      '--on-complete', ACCION_VACIA, '--progress-json', ...(pos > PARA_BAJAR.length ? ['--no-skip-existing'] : [])]
    const cancelarla = tipo === 'lista' && n % r.cancelarCada === 0, inicio = Date.now()
    trabajos.push((async () => {
      const t0 = Date.now()
      const corrida = cliente(exe, args, carpeta, (tipo === 'grande' ? 90 : 25) * 60_000, cancelarFlujo(args))
      let despues: number | undefined
      if (cancelarla) {
        // cancelar apenas empieza a bajar algo, y contar si sigue llegando
        while (Date.now() - t0 < 3 * 60_000 && !fs.existsSync(path.join(carpeta, 'bajadas', nombre))) await espera(1000)
        await cancelarFlujo(args)()
        const contar = () => (fs.existsSync(path.join(carpeta, 'bajadas', nombre)) ? fs.readdirSync(path.join(carpeta, 'bajadas', nombre)).filter((f) => !f.endsWith('.csv')).length : 0)
        const antes = contar(); await espera(20_000); despues = contar() - antes
      }
      const c = await corrida, cuenta = cuentaLista(c.lineas)
      const t: Trabajo = { tipo: cancelarla ? 'cancelada' : tipo, nombre, inicio, fin: Date.now(), salida: c.salida, temas: cuantos, ...cuenta, cortado: c.cortado, ...(despues !== undefined ? { despuesDeCancelar: despues } : {}) }
      fs.writeFileSync(path.join(carpeta, 'trabajos', `${nombre}.log`), c.lineas.filter((l) => !l.includes('download_progress')).join('\n'))
      anotar('trabajos.jsonl', t)
      console.log(`${hora(t.fin)} ${t.tipo} ${nombre}: ${t.bajados}/${t.temas} bajados, ${t.fallados} fallados, ${Math.round((t.fin - t.inicio) / 1000)} s${t.despuesDeCancelar !== undefined ? `, ${t.despuesDeCancelar} llegaron después de cancelar` : ''}`)
    })())
  }
  const mirar = async (texto: string) => {
    const nombre = `mirar-${String(++n).padStart(3, '0')}`, inicio = Date.now()
    const args = [texto, '--input-type', 'string', '--song', '--print', 'json-all', '--no-progress', ...base(nombre)]
    const c = await cliente(exe, args, carpeta, 90_000, cancelarFlujo(args))
    const t: Trabajo = { tipo: 'mirar', nombre, inicio, fin: Date.now(), salida: c.salida, temas: 1, bajados: 0, fallados: 0, resultados: cuentaResultados(c.lineas.join('\n')) ?? -1, cortado: c.cortado }
    anotar('trabajos.jsonl', { ...t, texto })
  }

  lista('lista')
  let proximaLista = Date.now() + r.listaChicaMin * 60_000, m = 0
  while (Date.now() < fin && vivo) {
    if (Date.now() >= siguienteGrande) { lista('grande'); siguienteGrande += r.listaGrandeMin * 60_000 }
    if (Date.now() >= proximaLista) { lista('lista'); proximaLista += r.listaChicaMin * 60_000 }
    await mirar(PARA_MIRAR[m++ % PARA_MIRAR.length])
    await espera(r.mirarSeg * 1000)
  }
  console.log(`${hora(Date.now())} fin del tiempo: espero los trabajos que quedan (como mucho 15 min)`)
  await Promise.race([Promise.all(trabajos), espera(15 * 60_000)])

  if (opciones.includes('--echar') && vivo && !simulado) {
    // otra entrada con la misma cuenta: el servidor tiene que quedar afuera y no volver solo
    anotar('hechos.jsonl', { hecho: 'echar-prueba', paso: 'entra otro sockseek con la misma cuenta' })
    const otro = await cliente(exe, ['Queen Bohemian Rhapsody', '--input-type', 'string', '--song', '--print', 'json-all', '--no-progress'], carpeta, 90_000, async () => {})
    anotar('hechos.jsonl', { hecho: 'echar-prueba', paso: 'el otro terminó', resultados: cuentaResultados(otro.lineas.join('\n')), salida: otro.salida })
    await espera(60_000)
    const s = await api('/api/server/status') as { soulseekClient?: { state?: string } } | null
    anotar('hechos.jsonl', { hecho: 'echar-prueba', paso: 'un minuto después', estado: s?.soulseekClient?.state ?? null })
  }
  clearInterval(sondeo)
  for (const w of ((await api('/api/workflows')) as { workflowId: string; state: string }[] | null) ?? []) if (w.state === 'active') await api(`/api/workflows/${w.workflowId}/cancel`, 'POST')
  apagar()
  await espera(2000)
  console.log(informe(carpeta))
  // lo que quede esperando (una lista a cancelar, un tope de tiempo) no tiene que dejar el script colgado
  process.exit(0)
}

/** El resumen en markdown: cortes y reconexiones, memoria y cómo terminó cada tipo de trabajo. */
export function informe(carpeta: string): string {
  const leer = <T,>(a: string): (T & { t: number })[] => (fs.existsSync(path.join(carpeta, a)) ? fs.readFileSync(path.join(carpeta, a), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as T & { t: number }) : [])
  const servidor = JSON.parse(fs.readFileSync(path.join(carpeta, 'servidor.json'), 'utf8')) as { inicio: number; horas: number }
  const hechos = leer<{ hecho: string; linea?: string; estado?: string; paso?: string }>('hechos.jsonl')
  const muestras = leer<{ mb: number | null; estado: string }>('muestras.jsonl')
  const trabajos = leer<Trabajo>('trabajos.jsonl')
  const mbs = muestras.map((x) => x.mb).filter((x): x is number => x != null)
  const ultima = muestras.at(-1)?.t ?? servidor.inicio
  const s: string[] = [`## Prueba larga: ${new Date(servidor.inicio).toLocaleString('es-AR', { hour12: false })} a ${hora(ultima)} (${((ultima - servidor.inicio) / 3600_000).toFixed(1)} h)`, '']
  const cuenta = (h: string) => hechos.filter((x) => x.hecho === h).length
  s.push(`- **Entradas a Soulseek:** ${cuenta('entra')} · **cortes:** ${cuenta('corte')} · **reconexiones:** ${cuenta('reconecto')} · **echado por otra entrada:** ${cuenta('echado')} · **motor rearmado:** ${cuenta('motor')} · **error permanente:** ${cuenta('permanente')}`)
  if (mbs.length) s.push(`- **Memoria del servidor:** al empezar ${mbs[0]} MB, máximo ${Math.max(...mbs)} MB, al final ${mbs.at(-1)} MB (${mbs.length} muestras)`)
  const sinRespuesta = muestras.filter((x) => x.estado === 'sin respuesta').length
  if (sinRespuesta) s.push(`- **El servidor no contestó** en ${sinRespuesta} muestras`)
  s.push('', '| Trabajo | Cuántos | Temas | Bajados | Fallados | Cortados por tiempo | Duración promedio |', '|---|---|---|---|---|---|---|')
  for (const tipo of ['lista', 'grande', 'cancelada', 'mirar'] as const) {
    const ts = trabajos.filter((t) => t.tipo === tipo)
    if (!ts.length) continue
    const suma = (f: (t: Trabajo) => number) => ts.reduce((a, t) => a + f(t), 0)
    s.push(`| ${tipo} | ${ts.length} | ${suma((t) => t.temas)} | ${suma((t) => t.bajados)} | ${suma((t) => t.fallados)} | ${ts.filter((t) => t.cortado).length} | ${Math.round(suma((t) => t.fin - t.inicio) / ts.length / 1000)} s |`)
  }
  const mirados = trabajos.filter((t) => t.tipo === 'mirar')
  if (mirados.length) s.push('', `- **Ver qué hay en la red:** ${mirados.filter((t) => (t.resultados ?? 0) > 0).length} de ${mirados.length} con resultados; ${mirados.filter((t) => (t.resultados ?? 0) < 0).length} sin respuesta legible`)
  const canceladas = trabajos.filter((t) => t.tipo === 'cancelada')
  if (canceladas.length) s.push(`- **Canceladas a la mitad:** ${canceladas.length}; temas que llegaron igual después de cancelar: ${canceladas.reduce((a, t) => a + (t.despuesDeCancelar ?? 0), 0)}`)
  const raros = hechos.filter((x) => ['corte', 'reconecto', 'echado', 'motor', 'permanente', 'servidor-cerrado', 'echar-prueba'].includes(x.hecho))
  if (raros.length) s.push('', '### Lo que pasó con la conexión', '', ...raros.map((x) => `- ${hora(x.t)} · ${x.hecho}${x.paso ? `: ${x.paso}` : ''}${x.estado ? ` (${x.estado})` : ''}${x.linea ? `: \`${x.linea.slice(0, 140)}\`` : ''}`))
  return s.join('\n')
}

const [modo, ...resto] = process.argv.slice(2)
if (modo === 'informe' && resto[0]) console.log(informe(resto[0]))
else if (modo && resto[0] && !process.env.VITEST) void prueba(path.resolve(modo), resto[0], resto.slice(1))
else if (!process.env.VITEST) { console.error('Uso: conexion-larga.ts <carpeta> <sockseek.exe> [--horas 8] [--escucha 49998] [--echar] [--simulado <carpeta>] · conexion-larga.ts informe <carpeta>'); process.exit(2) }
