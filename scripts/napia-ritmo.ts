// NAPIA: ¿cada cuánto se puede buscar en Soulseek sin que las búsquedas vuelvan vacías? (pedido del autor, 10/12/2026). Hace
// tandas de 25 búsquedas de temas que todo el mundo tiene (si uno da 0, es un freno, no que falte), con 0, 10, 20 y 40 s entre
// una y otra, y anota en qué búsqueda aparece la primera vacía y cuántas hay. Si hubo vacías, prueba un tema suelto a los 0, 1, 3,
// 5 y 10 minutos para ver cuánto tarda en volver a contestar. Solo busca: no baja nada (--print). Sockseek 3.1 con freno y una
// cuenta de prueba al azar (nunca la del autor). Si hay otro sockseek andando (la NAPIA del autor bajando), espera y lo anota.
// Uso (con el archivo ya armado por esbuild, en el disco C:, para que no dependa de la copia de trabajo ni del disco externo):
//   node napia-ritmo.mjs serie <carpeta> <sockseek.exe> [40,20,10,0]       una serie ahora, con esos ritmos en ese orden
//   node napia-ritmo.mjs programar <carpeta> <sockseek.exe> 2@ya,3@<ISO>   cada serie a su hora (1: 40,20,10,0; 2 y 3: 0,c2,c5,c5x)
// Un ritmo es "40" (una búsqueda a la vez, una cada 40 s), "c2" (2 a la vez con el límite de sockseek, 34 cada 220 s, como NAPIA)
// o "c5x" (5 a la vez sin límite). La serie 1 mostró que una a la vez no baja de ~30 s por búsqueda: para apurar hace falta más
// de una a la vez, y esas tandas son de 50 temas, para pasar una ventana entera de 220 s.
//   node napia-ritmo.mjs informe <carpeta>                                  las tablas en markdown
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { alServidor, contexto, correr } from './napia-hora'
import { esElCorrido } from './corrido.mjs'

/** 50 temas distintos que tienen cientos de copias en Soulseek a cualquier hora; cada tanda usa 25 o 50, empezando en otro lugar. */
export const CONTROLES: [string, string][] = [
  ['The Beatles', 'Let It Be'], ['Queen', 'Bohemian Rhapsody'], ['Michael Jackson', 'Billie Jean'], ['Nirvana', 'Smells Like Teen Spirit'],
  ['Fleetwood Mac', 'Dreams'], ['ABBA', 'Dancing Queen'], ['Bob Marley', 'One Love'], ['Eagles', 'Hotel California'],
  ['Daft Punk', 'One More Time'], ['Madonna', 'Like a Prayer'], ['John Lennon', 'Imagine'], ['The Beatles', 'Hey Jude'],
  ["Guns N' Roses", "Sweet Child O' Mine"], ['Oasis', 'Wonderwall'], ['Bee Gees', "Stayin' Alive"], ['Michael Jackson', 'Thriller'],
  ['Prince', 'Purple Rain'], ['a-ha', 'Take On Me'], ['Toto', 'Africa'], ['The Police', 'Every Breath You Take'],
  ['Stevie Wonder', 'Superstition'], ['Aretha Franklin', 'Respect'], ['Gloria Gaynor', 'I Will Survive'], ['Bon Jovi', "Livin' on a Prayer"],
  ['AC/DC', 'Back in Black'], ['R.E.M.', 'Losing My Religion'], ['Radiohead', 'Creep'], ['Daft Punk', 'Get Lucky'],
  ['Adele', 'Rolling in the Deep'], ['Mark Ronson', 'Uptown Funk'], ['Queen', 'Another One Bites the Dust'], ['The Beatles', 'Yesterday'],
  ['Elvis Presley', "Can't Help Falling in Love"], ['Bob Dylan', 'Like a Rolling Stone'], ['Dire Straits', 'Sultans of Swing'],
  ['The Clash', 'London Calling'], ['Blondie', 'Heart of Glass'], ['Eurythmics', 'Sweet Dreams'], ['Tears for Fears', 'Everybody Wants to Rule the World'],
  ['Depeche Mode', 'Enjoy the Silence'], ['New Order', 'Blue Monday'], ['The Killers', 'Mr. Brightside'], ['Red Hot Chili Peppers', 'Californication'],
  ['Metallica', 'Enter Sandman'], ['Pharrell Williams', 'Happy'], ['Gorillaz', 'Feel Good Inc.'], ['Amy Winehouse', 'Rehab'],
  ['Bruce Springsteen', 'Born in the U.S.A.'], ['Simon & Garfunkel', 'The Sound of Silence'], ['Kate Bush', 'Running Up That Hill'],
]
/** Dan 0 en todas las tandas, a cualquier ritmo (series 1 y 2): no es un freno, les pasa a esos temas. No cuentan como vacías. */
export const SIEMPRE_CERO = new Set(['Prince - Purple Rain', 'Gorillaz - Feel Good Inc.'])
/** Para probar si ya volvió a contestar: otros temas igual de compartidos, para no repetir uno de la tanda recién buscada. */
export const SONDEOS: [string, string][] = [
  ['Pink Floyd', 'Wish You Were Here'], ['The Rolling Stones', 'Paint It Black'], ['Led Zeppelin', 'Stairway to Heaven'],
  ['David Bowie', 'Space Oddity'], ['U2', 'With or Without You'], ['Whitney Houston', 'I Wanna Dance with Somebody'],
  ['The Cure', 'Just Like Heaven'], ['Coldplay', 'Yellow'], ['Elton John', 'Rocket Man'], ['Survivor', 'Eye of the Tiger'],
]
const POR_TANDA = 25
const ENFRIAR_MIN = [0, 1, 3, 5, 10]
/** Entre tanda y tanda, para arrancar sin freno (lo que tarda en volver a contestar, con margen). */
const ENTRE_TANDAS_MIN = 12
const LOCK = path.join(os.tmpdir(), 'paila-medicion.lock')
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ahora = () => new Date().toISOString()
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Los temas de la tanda n: `cuantos` de los 50, cada tanda empezando 7 más adelante (así un tema no cae siempre en el mismo puesto). */
export const temasDeTanda = (n: number, cuantos = POR_TANDA) => Array.from({ length: cuantos }, (_, i) => CONTROLES[(n * 7 + i) % CONTROLES.length])

/** Un ritmo: "40" (de a una, una cada 40 s; "0" una atrás de otra), "c2" (de a 2 con el límite de sockseek) o "c5x" (de a 5, sin límite). */
export function ritmo(r: string) {
  const m = /^c(\d+)(x?)$/.exec(r)
  return m ? { d: 0, juntas: Number(m[1]), limite: !m[2], cuantos: 50 } : { d: Number(r), juntas: 1, limite: false, cuantos: POR_TANDA }
}

/** El ritmo para sockseek. De a una: su limitador con cupo 1 cada `d` s. Con límite: lo que sockseek trae (34 cada 220 s). */
export function argsDeRitmo(r: string): string[] {
  const { d, juntas, limite } = ritmo(r)
  if (limite) return ['--concurrent-searches', String(juntas)]
  return ['--concurrent-searches', String(juntas), '--searches-per-time', d > 0 ? '1' : '1000', '--searches-renew-time', String(d > 0 ? d : 220)]
}

/** CSV para sockseek (Artist,Title), con comillas cuando hacen falta. */
export const csv = (temas: [string, string][]) => ['Artist,Title', ...temas.map((t) => t.map((x) => (/[",]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(','))].join('\n') + '\n'

export interface Busqueda { puesto: number; tema: string; inicio: number | null; copias: number; resultado: string }
/** De los eventos de --progress-json: por tema, en orden, cuándo empezó a buscarse (s desde la primera) y cuántos resultados dio. */
export function porBusqueda(lineas: [number, string][], temas: [string, string][]): Busqueda[] {
  const filas: Busqueda[] = temas.map(([a, t], i) => ({ puesto: i + 1, tema: `${a} - ${t}`, inicio: null, copias: 0, resultado: 'sin respuesta' }))
  const cual = (d: Record<string, unknown>) => temas.findIndex(([a, t]) => plano(t) === plano(String(d.title ?? '')) && plano(a) === plano(String(d.artist ?? '')))
  let t0: number | null = null
  for (const [, l] of lineas) {
    if (!l.startsWith('{')) continue
    let e: { type: string; timestamp?: string; data?: Record<string, unknown> }; try { e = JSON.parse(l) } catch { continue }
    const i = cual(e.data ?? {}); if (i < 0) continue
    if (e.type === 'search_start' && filas[i].inicio == null) {
      const t = Date.parse(e.timestamp ?? ''); if (t0 == null) t0 = t
      filas[i].inicio = +((t - t0) / 1000).toFixed(1)
    }
    if (e.type === 'track_state' && e.data?.lifecycleState === 'Terminal') {
      filas[i].copias = Number(e.data.rawResultCount) || 0
      filas[i].resultado = String(e.data.terminalOutcome ?? '')
    }
  }
  return filas
}

/** Lo que importa de una tanda: distancia real entre búsquedas, primera vacía (puesto) y cuántas vacías. No cuentan los temas que
 * dan 0 siempre ni, si el tope de tiempo cortó la tanda, las que quedaron sin respuesta por el corte. */
export function resumen(bs: Busqueda[], cortado = false) {
  const inicios = bs.map((b) => b.inicio).filter((x): x is number => x != null).sort((a, b) => a - b)
  const intervalo = inicios.length > 1 ? +((inicios.at(-1)! - inicios[0]) / (inicios.length - 1)).toFixed(1) : null
  const vacias = bs.filter((b) => b.copias === 0 && !SIEMPRE_CERO.has(b.tema) && !(cortado && b.resultado === 'sin respuesta'))
  return { intervalo, primeraVacia: vacias[0]?.puesto ?? null, vacias: vacias.length, puestos: vacias.map((b) => b.puesto) }
}

/** Espera a que no haya una medición de velocidad ni otro sockseek (la NAPIA del autor); devuelve cuántos minutos esperó. */
async function despejado(carpeta: string, anotar: (s: string) => void) {
  let min = 0
  while ((fs.existsSync(LOCK) || contexto(carpeta).otrosSockseek) && min < 120) {
    if (min === 0) anotar(fs.existsSync(LOCK) ? 'espera: medición de velocidad' : 'espera: hay otro sockseek andando (NAPIA del autor)')
    await espera(60_000); min++
  }
  return min
}

async function buscar(carpeta: string, exe: string, temas: [string, string][], paso: string, nombre: string) {
  const tmp = path.join(carpeta, 'tmp', nombre); fs.mkdirSync(tmp, { recursive: true })
  fs.writeFileSync(path.join(tmp, 'temas.csv'), csv(temas))
  // de a una, sockseek tarda ~30 s por búsqueda (serie 1, donde un tope más corto cortó las últimas); con límite, ventanas de 220 s
  const tope = (temas.length * (Math.max(ritmo(paso).d, 30) + 15) + 300) * 1000
  const r = await correr(exe, ['temas.csv', '--config', path.join(carpeta, 'cuenta.conf'), '--print', 'json-all', '--progress-json',
    '--search-timeout', '8000', '--listen-port', '49996', ...argsDeRitmo(paso)], tmp, tope)
  fs.rmSync(tmp, { recursive: true, force: true })
  // los errores de sockseek (no los resultados, que son enormes) quedan para entender una vacía rara
  const otras = r.lineas.filter(([, l]) => !l.startsWith('[') && !l.startsWith('{')).map(([t, l]) => `${t.toFixed(1)} ${l}`).slice(0, 200)
  return { busquedas: porBusqueda(r.lineas, temas), salida: r.salida, cortado: r.cortado, segundos: r.lineas.at(-1)?.[0] ?? null, otras }
}

let sondeo = 0
/** Una serie: una tanda por distancia, cada una seguida (si hubo vacías) de los sondeos para ver cuándo vuelve a contestar. */
async function serie(carpeta: string, exe: string, distancias: string[], s: number) {
  const dir = path.join(carpeta, 'tandas'); fs.mkdirSync(dir, { recursive: true })
  const anotar = (x: string) => fs.appendFileSync(path.join(carpeta, 'programa.log'), `${ahora()} serie ${s}: ${x}\n`)
  for (const [k, d] of distancias.entries()) {
    const n = (s - 1) * distancias.length + k, nombre = `s${s}-t${k + 1}-d${d}`
    const esperoNapia = await despejado(carpeta, anotar)
    anotar(`tanda ${k + 1} (${d} s) empieza`)
    const ctx = contexto(carpeta), servidorMs = await alServidor(), inicio = ahora()
    const b = await buscar(carpeta, exe, temasDeTanda(n, ritmo(d).cuantos), d, nombre)
    const res = resumen(b.busquedas, b.cortado), fin = Date.now()
    const sondeos: { min: number; tema: string; copias: number; esperoNapia: number }[] = []
    if (res.vacias) for (const min of ENFRIAR_MIN) {
      while (Date.now() < fin + min * 60_000) await espera(Math.min(15_000, fin + min * 60_000 - Date.now()))
      const espero = await despejado(carpeta, anotar), tema = SONDEOS[sondeo++ % SONDEOS.length]
      const p = await buscar(carpeta, exe, [tema], '0', `${nombre}-m${min}`)
      sondeos.push({ min, tema: `${tema[0]} - ${tema[1]}`, copias: p.busquedas[0].copias, esperoNapia: espero })
    }
    fs.writeFileSync(path.join(dir, `${nombre}.json`), JSON.stringify({ serie: s, tanda: k + 1, distancia: d, temas: ritmo(d).cuantos, inicio, fin: ahora(), esperoNapia,
      contexto: ctx, servidorMs, ...res, sondeos, salida: b.salida, cortado: b.cortado, segundos: b.segundos, busquedas: b.busquedas, otras: b.otras }, null, 1))
    anotar(`tanda ${k + 1} (${d} s) terminó: ${res.vacias} vacías (primera en ${res.primeraVacia ?? '—'}), cada ${res.intervalo} s; sondeos ${sondeos.map((x) => `${x.min}′=${x.copias}`).join(' ') || '—'}`)
    if (k < distancias.length - 1) { const hasta = fin + ENTRE_TANDAS_MIN * 60_000; while (Date.now() < hasta) await espera(Math.min(30_000, hasta - Date.now())) }
  }
}

const SERIES: Record<number, string[]> = { 1: ['40', '20', '10', '0'], 2: ['0', 'c2', 'c5', 'c5x'], 3: ['0', 'c2', 'c5', 'c5x'] }
async function programar(carpeta: string, exe: string, plan: string) {
  fs.appendFileSync(path.join(carpeta, 'programa.log'), `${ahora()} arranca (pid ${process.pid}); series ${plan}\n`)
  for (const [s, cuando] of plan.split(',').map((x) => x.split('@'))) {
    const t = cuando === 'ya' ? 0 : Date.parse(cuando)
    while (Date.now() < t) await espera(Math.min(60_000, t - Date.now()))
    await serie(carpeta, exe, SERIES[Number(s)], Number(s))
  }
  fs.appendFileSync(path.join(carpeta, 'programa.log'), `${ahora()} fin\n`)
}

function informe(carpeta: string) {
  const dir = path.join(carpeta, 'tandas')
  const ts = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).sort((a, b) => a.inicio.localeCompare(b.inicio))
  const h = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  for (const t of ts) Object.assign(t, resumen(t.busquedas, t.cortado)) // con las reglas de ahora (lo que da 0 siempre, el corte)
  const t1 = ['| serie | hora | ritmo pedido | cada (s, real) | temas por hora | primera vacía | vacías | de | en qué puestos | NAPIA del autor | servidor (ms) |', '|---|---|---|---|---|---|---|---|---|---|---|']
  for (const t of ts) t1.push(`| ${t.serie} | ${h(t.inicio)} | ${t.distancia} | ${t.intervalo ?? '—'} | ${t.intervalo ? Math.round(3600 / t.intervalo) : '—'} | ${t.primeraVacia ?? 'ninguna'} | ${t.vacias} | ${t.busquedas.length} | ${t.puestos.join(', ') || '—'} | ${t.contexto.otrosSockseek || t.esperoNapia ? `sí (esperó ${t.esperoNapia} min)` : 'no'} | ${t.servidorMs ?? 'no contestó'} |`)
  const t2 = ['| serie | ritmo | ' + ENFRIAR_MIN.map((m) => `${m} min`).join(' | ') + ' |', '|---|---|' + ENFRIAR_MIN.map(() => '---|').join('')]
  for (const t of ts.filter((x) => x.sondeos.length)) t2.push(`| ${t.serie} | ${t.distancia} | ${ENFRIAR_MIN.map((m) => t.sondeos.find((x: { min: number }) => x.min === m)?.copias ?? '—').join(' | ')} |`)
  const t3 = ['| tema | ' + ts.map((t) => `s${t.serie} ${t.distancia}s`).join(' | ') + ' |', '|---|' + ts.map(() => '---|').join('')]
  for (const [a, ti] of CONTROLES) t3.push(`| ${a} - ${ti} | ${ts.map((t) => { const b = t.busquedas.find((x: Busqueda) => x.tema === `${a} - ${ti}`); return b ? `${b.copias}${b.copias ? '' : ` (#${b.puesto})`}` : '·' }).join(' | ')} |`)
  console.log([t1.join('\n'), '', 'Sondeos (copias de un tema suelto, minutos después de una tanda con vacías):', '', t2.join('\n'), '', 'Copias por tema y tanda (0 con su puesto):', '', t3.join('\n')].join('\n'))
}

// solo cuando se lo corre (no cuando un test importa las funciones)
const [modo, carpeta, exe, extra] = esElCorrido(import.meta.filename, 'napia-ritmo.ts') ? process.argv.slice(2) : []
if (modo === 'serie') await serie(carpeta, exe, (extra ?? '40,20,10,0').split(','), 1)
else if (modo === 'programar') await programar(carpeta, exe, extra)
else if (modo === 'informe') informe(carpeta)
else if (modo) { console.error('Uso: serie|programar|informe <carpeta> [sockseek.exe] [distancias|hora]'); process.exit(2) }
