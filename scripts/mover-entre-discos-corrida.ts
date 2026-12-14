// Corrida supervisada de mover entre dos discos (revisión del código del 11/12/2026, etapa 3; bitácora en
// docs/pruebas/2026-12-12-mover-entre-discos.md). Copia N temas reales de tu Música (solo los lee) a una carpeta del disco interno
// y los pasa de verdad a otro disco con el motor de operaciones, que ahora compara la copia con el original byte a byte antes de
// sacarlo (core/safefs.ts). Mide cuánto suma esa comparación (un archivo de 50 MB y la tanda entera, contra la forma de antes y
// contra sacar huellas), controla que cada tema llegó idéntico al de tu Música y prueba copias que se corrompen a propósito: tienen
// que frenar, con el original intacto y sin copia. Al terminar borra sus dos carpetas de prueba. No toca tu Música ni la base.
//
//   node scripts/run-ts.mjs scripts/mover-entre-discos-corrida.ts --origen <carpeta en C:> --destino <carpeta en otro disco> [--musica <Música>] [--n 200]
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from '@paila/core/db'
import { copyDurable } from '@paila/core/journal'
import { mismoContenido, moverCarpetaSegura, moverSeguro } from '@paila/core/safefs'
import { runMoves } from '@paila/core/ops/run'
import type { Step } from '@paila/core/ops/types'
import { entregar } from '@paila/core/sockseek/carpetas'
import { mountOf } from '@paila/core/volumes'

const arg = (n: string, def?: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : def }
const ORIGEN = path.resolve(arg('origen') ?? ''), DESTINO = path.resolve(arg('destino') ?? ''), MUSICA = arg('musica', 'F:/M\u00fasica')!, N = Number(arg('n', '200'))
if (!arg('origen') || !arg('destino')) { console.error('Faltan --origen y --destino'); process.exit(2) }
if (mountOf(ORIGEN).toLowerCase() === mountOf(DESTINO).toLowerCase()) { console.error('Origen y destino están en el mismo disco: así no se prueba nada'); process.exit(2) }
for (const d of [ORIGEN, DESTINO]) if (fs.existsSync(d)) { console.error(`${d} ya existe: elegí una carpeta nueva (el script la borra al terminar)`); process.exit(2) }

const MB = (n: number) => `${(n / 1e6).toFixed(0)} MB`
const seg = (ms: number) => `${(ms / 1000).toFixed(2)} s`
const sha = (f: string) => { const h = crypto.createHash('sha256'), fd = fs.openSync(f, 'r'), b = Buffer.allocUnsafe(4 << 20); try { for (let n; (n = fs.readSync(fd, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, n)) } finally { fs.closeSync(fd) } return h.digest('hex') }
const cron = <T>(f: () => T): [number, T] => { const t = performance.now(); const r = f(); return [performance.now() - t, r] }
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
let fallas = 0
const control = (ok: boolean, que: string) => { console.log(`  ${ok ? 'bien' : 'MAL '} · ${que}`); if (!ok) fallas++ }
/** Mover como se hacía antes: copiar, dejar escrito en el disco, comparar el tamaño y sacar el original. */
const comoAntes = (a: string, b: string) => { fs.mkdirSync(path.dirname(b), { recursive: true }); copyDurable(a, b); if (fs.statSync(b).size !== fs.statSync(a).size) throw new Error('tamaño'); fs.rmSync(a) }
/** Un disco flojo de mentira: la copia de los archivos que diga `cuales` queda del mismo tamaño con un byte cambiado. */
const copiar = fs.copyFileSync.bind(fs), cp = fs.cpSync.bind(fs)
const romper = (f: string) => { const fd = fs.openSync(f, 'r+'), u = Buffer.alloc(1), pos = Math.floor(fs.fstatSync(fd).size / 2); try { fs.readSync(fd, u, 0, 1, pos); u[0] ^= 0xff; fs.writeSync(fd, u, 0, 1, pos) } finally { fs.closeSync(fd) } }
const discoFlojo = (cuales: (from: string) => boolean) => { fs.copyFileSync = ((from: string, to: string, m?: number) => { copiar(from, to, m); if (cuales(from)) romper(to) }) as typeof fs.copyFileSync }
const discoSano = () => { fs.copyFileSync = copiar; fs.cpSync = cp }

fs.mkdirSync(ORIGEN, { recursive: true }); fs.mkdirSync(DESTINO, { recursive: true })
const db = openDb(path.join(ORIGEN, 'paila.db'))
try {
  console.log(`Origen ${ORIGEN} (disco ${mountOf(ORIGEN)}) → destino ${DESTINO} (disco ${mountOf(DESTINO)})`)

  // 1. un archivo de 50 MB: la forma de antes, la de ahora, y lo que costaría con huellas
  console.log('\n1. Un archivo de 50 MB')
  const grande = path.join(ORIGEN, 'medida', '50mb.bin'), alla = path.join(DESTINO, 'medida', '50mb.bin')
  fs.mkdirSync(path.dirname(grande), { recursive: true })
  const t = { antes: [] as number[], ahora: [] as number[], comparar: [] as number[], huellas: [] as number[] }
  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(grande, crypto.randomBytes(50 * 1024 * 1024))
    t.antes.push(cron(() => comoAntes(grande, alla))[0])
    fs.rmSync(alla)
    fs.writeFileSync(grande, crypto.randomBytes(50 * 1024 * 1024))
    t.ahora.push(cron(() => moverSeguro(grande, alla))[0])
    fs.copyFileSync(alla, grande)
    t.comparar.push(cron(() => mismoContenido(grande, alla))[0])
    t.huellas.push(cron(() => sha(grande) === sha(alla))[0])
    fs.rmSync(alla); fs.rmSync(grande)
  }
  console.log(`  como antes (copiar + tamaño):        ${seg(mediana(t.antes))}  (${t.antes.map(seg).join(', ')})`)
  console.log(`  ahora (copiar + comparar los bytes): ${seg(mediana(t.ahora))}  (${t.ahora.map(seg).join(', ')})`)
  console.log(`  solo comparar byte a byte:           ${seg(mediana(t.comparar))}`)
  console.log(`  solo comparar con dos huellas SHA-256: ${seg(mediana(t.huellas))}`)

  // 2. la tanda: N temas reales, dos juegos en el disco interno (uno para cada forma)
  console.log(`\n2. Una tanda de ${N} temas reales (se leen de ${MUSICA})`)
  const todos = (fs.readdirSync(MUSICA, { recursive: true }) as string[]).filter((f) => /\.(mp3|flac|wav|aiff?|m4a|ogg|wma)$/i.test(f) && !/(^|[\\/])_PAILA[\\/]/.test(f))
    .map((f) => ({ rel: f, size: fs.statSync(path.join(MUSICA, f)).size })).filter((f) => f.size > 0 && f.size < 120e6)
  const paso = Math.max(1, Math.floor(todos.length / N)), muestra = todos.filter((_, i) => i % paso === 0).slice(0, N)
  const bytes = muestra.reduce((a, f) => a + f.size, 0)
  console.log(`  ${todos.length} temas en la carpeta; muestra de ${muestra.length} (uno cada ${paso}), ${MB(bytes)}; el más grande, ${MB(Math.max(...muestra.map((f) => f.size)))}`)
  console.log(`  con acentos, eñes u otros signos en la ruta: ${muestra.filter((f) => /[^\x20-\x7e]/.test(f.rel)).length}; rutas de más de 200 letras: ${muestra.filter((f) => f.rel.length > 200).length}`)
  const huella = new Map<string, string>()
  for (const f of muestra) {
    huella.set(f.rel, sha(path.join(MUSICA, f.rel)))
    for (const juego of ['antes', 'ahora']) { const d = path.join(ORIGEN, juego, f.rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(MUSICA, f.rel), d) }
  }
  const [tAntes] = cron(() => { for (const f of muestra) comoAntes(path.join(ORIGEN, 'antes', f.rel), path.join(DESTINO, 'antes', f.rel)) })
  const pasos = (juego: string, fs_: { rel: string }[]): Step<null>[] => fs_.map((f) => ({ kind: 'sacar', op: 'bandeja', rootId: null, fileId: null, src: path.join(ORIGEN, juego, f.rel), dst: path.join(DESTINO, juego, f.rel), data: null }))
  let anotados = 0
  const [tAhora, r] = cron(() => runMoves(db, pasos('ahora', muestra), { rootPath: () => null, annotate: () => { anotados++ } }))
  console.log(`  como antes (copiar + tamaño, sin diario): ${seg(tAntes)}`)
  console.log(`  ahora, con el motor (diario + copiar + comparar los bytes): ${seg(tAhora)}  → ${seg(tAhora - tAntes)} más, ${((tAhora - tAntes) / muestra.length).toFixed(0)} ms por tema`)
  control(r.done.length === muestra.length && !r.failed.length && anotados === muestra.length, `el motor movió ${r.done.length} de ${muestra.length}, fallados ${r.failed.length}${r.failed[0] ? ` (${r.failed[0].error})` : ''}`)
  const distintos = muestra.filter((f) => sha(path.join(DESTINO, 'ahora', f.rel)) !== huella.get(f.rel))
  control(!distintos.length, `cada tema que llegó es idéntico al de tu Música (SHA-256): ${muestra.length - distintos.length} de ${muestra.length}${distintos[0] ? `; distinto: ${distintos[0].rel}` : ''}`)
  control(muestra.every((f) => !fs.existsSync(path.join(ORIGEN, 'ahora', f.rel))), 'ningún original quedó también en el disco de origen')
  const fechas = muestra.filter((f) => Math.abs(fs.statSync(path.join(DESTINO, 'ahora', f.rel)).mtimeMs - fs.statSync(path.join(MUSICA, f.rel)).mtimeMs) > 2000)
  control(!fechas.length, `cada tema llegó con su fecha (${muestra.length - fechas.length} de ${muestra.length})`)
  control((db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n === 0, 'no quedó nada a medio anotar en el diario')

  // 3. copias que se corrompen a propósito: de 12 temas, 3 llegan con un byte cambiado (mismo tamaño)
  console.log('\n3. Copias que se corrompen a propósito (un byte cambiado, mismo tamaño)')
  const doce = muestra.slice(0, 12), rotos = new Set([1, 5, 10].map((i) => path.join(ORIGEN, 'rotos', doce[i].rel)))
  for (const f of doce) { const d = path.join(ORIGEN, 'rotos', f.rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(MUSICA, f.rel), d) }
  discoFlojo((from) => rotos.has(from))
  const r3 = runMoves(db, pasos('rotos', doce), { rootPath: () => null, annotate: () => {} })
  discoSano()
  control(r3.done.length === 9 && r3.failed.length === 3 && r3.failed.every((f) => rotos.has(f.step.src)), `pasaron ${r3.done.length} y frenaron ${r3.failed.length}: justo los 3 que se corrompieron`)
  console.log(`  motivo que ve la persona: «${r3.failed[0]?.error}»`)
  control(r3.failed.every((f) => fs.existsSync(f.step.src) && sha(f.step.src) === huella.get(path.relative(path.join(ORIGEN, 'rotos'), f.step.src))), 'los 3 originales siguen en su lugar, idénticos')
  control(r3.failed.every((f) => !fs.existsSync(f.step.dst!)), 'no quedó ninguna copia rota en el otro disco')
  control(r3.done.every((s) => !fs.existsSync(s.src) && sha(s.dst!) === huella.get(path.relative(path.join(DESTINO, 'rotos'), s.dst!))), 'los otros 9 llegaron idénticos')
  control((db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n === 0, 'no quedó nada a medio anotar en el diario')
  // con el control de antes (solo el tamaño) esas tres copias pasaban
  const viejo = [...rotos][0], viejoAlla = path.join(DESTINO, 'como-antes', path.basename(viejo)), original = sha(viejo)
  fs.copyFileSync(viejo, `${viejo}.copia`)
  discoFlojo(() => true)
  let paso3 = true
  try { comoAntes(`${viejo}.copia`, viejoAlla) } catch { paso3 = false }
  discoSano()
  control(paso3 && sha(viejoAlla) !== original, 'con el control de antes (solo el tamaño) la copia rota pasaba y el original se sacaba: era el agujero')

  // 4. una carpeta entera (los respaldos que van a la papelera de otro disco)
  console.log('\n4. Una carpeta entera a otro disco')
  const carpeta = path.join(ORIGEN, 'tags-20261212-101010'), carpetaAlla = path.join(DESTINO, 'papelera', 'tags-20261212-101010')
  for (const f of muestra.slice(20, 40)) { const d = path.join(carpeta, f.rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(MUSICA, f.rel), d) }
  fs.cpSync = ((from: string, to: string, o: fs.CopySyncOptions) => { cp(from, to, o); romper(path.join(to, muestra[33].rel)) }) as typeof fs.cpSync
  let frenada = ''
  try { moverCarpetaSegura(carpeta, carpetaAlla) } catch (e) { frenada = (e as Error).message }
  discoSano()
  control(!!frenada && !fs.existsSync(carpetaAlla) && muestra.slice(20, 40).every((f) => sha(path.join(carpeta, f.rel)) === huella.get(f.rel)), `con un archivo de 20 corrompido frena, la carpeta queda entera donde estaba y la copia se saca («${frenada}»)`)
  moverCarpetaSegura(carpeta, carpetaAlla)
  control(!fs.existsSync(carpeta) && muestra.slice(20, 40).every((f) => sha(path.join(carpetaAlla, f.rel)) === huella.get(f.rel)), 'sin corromper, llega entera (20 de 20 idénticos) y se saca de donde estaba')

  // 5. NAPIA: una bajada que pasa a la carpeta de la lista en otro disco
  console.log('\n5. NAPIA: pasar una bajada a otro disco')
  const bajada = (i: number) => { const d = path.join(ORIGEN, 'trabajo', path.basename(muestra[i].rel)); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(MUSICA, muestra[i].rel), d); return d }
  const b1 = bajada(50), lista = path.join(DESTINO, 'NAPIA', 'Lista')
  discoFlojo(() => true)
  let motivo = ''
  try { entregar(b1, lista) } catch (e) { motivo = (e as Error).message }
  discoSano()
  control(!!motivo && sha(b1) === huella.get(muestra[50].rel) && fs.readdirSync(lista).length === 0, `si la copia sale mal, la bajada queda en la carpeta de trabajo y no entra nada a la lista («${motivo}»)`)
  const final = entregar(b1, lista)
  control(!fs.existsSync(b1) && sha(final) === huella.get(muestra[50].rel), 'sin corromper, llega idéntica y sale de la carpeta de trabajo')

  console.log(fallas ? `\n${fallas} control(es) MAL` : '\nTodos los controles, bien.')
} finally {
  discoSano()
  db.close()
  fs.rmSync(ORIGEN, { recursive: true, force: true }); fs.rmSync(DESTINO, { recursive: true, force: true })
  console.log(`Carpetas de prueba borradas: ${ORIGEN} y ${DESTINO}`)
}
process.exitCode = fallas ? 1 : 0
