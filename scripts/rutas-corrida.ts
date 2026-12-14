// Corrida supervisada de M18 (Espacio y ZIP/RAR en el Aplicar único; core/propuestas-rutas.ts), sobre una COPIA de la base apuntando
// a D:\PAILA-trabajo\Música-copia. Nunca toca la Música original ni la base real (la real solo se lee para copiarla). Bitácora en
// docs/pruebas/.
//   preparar: copia la base (VACUUM INTO) y la apunta a la copia (necesita el aviso copia-en-uso.lock).
//   zip:      solo si la Música no tiene ningún comprimido ya abierto: arma en la COPIA dos .zip con un tema que ya está afuera
//             (para probar ZIP/RAR de verdad), escanea la copia y vuelve a anotar el "antes". `comparar` los muestra de más.
//   vista:    lo que Espacio encuentra que no es música y los comprimidos que ya están abiertos afuera, TODO, con controles
//             automáticos (nada que sea un tema, de un sample pack o de PAILA) y la lista entera en vista.md para revisar a ojo.
//   aplicar:  suma una muestra a la lista (lo que Espacio tilda solo, más hasta 40 de cada otro tipo, y todos los comprimidos que
//             sobran), toca 1 archivo y 1 comprimido "por afuera" (riesgo 2), y aplica con el Aplicar único. Después controla: cada uno
//             en la papelera, con su tamaño; los tocados sin tocar y con el motivo; ningún tema movido; la tanda con sus partes.
//   deshacer: deshace desde el Historial el Aplicar de la corrida y controla que todo volvió (con su tamaño y su fecha).
//   comparar: la copia contra el original (scripts/motor-comparar.ts).
//
//   node scripts/run-ts.mjs scripts/rutas-corrida.ts preparar --base <paila.db real> --datos <carpeta>
//   node scripts/run-ts.mjs scripts/rutas-corrida.ts vista|aplicar|deshacer --datos <carpeta>
//   node scripts/run-ts.mjs scripts/rutas-corrida.ts comparar --datos <carpeta> --original "D:/Música"
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { History } from '@paila/core/history'
import { kindFor, type Rule } from '@paila/core/collections'
import { aplicarTodo, descartar, paraAplicar } from '@paila/core/aplicar'
import { proponerComprimido, proponerLimpieza, propuestasRuta } from '@paila/core/propuestas-rutas'
import type { ArchiveTrashPlan, JunkFile } from '@paila/shared/types'
import { makeZip } from '@paila/core/zip'
import { createServices } from '../apps/paila/electron/context'
import { comparar } from './motor-comparar'
import { arg, controlar, count, datos, dbFile, fail, log, mode, open, unknownFiles, visibles, type Antes } from './corte-base'

const corridaFile = datos && path.join(datos, 'corrida.json')
interface Archivo { rootId: number; rel: string; size: number; mtime: number }
interface Corrida { startedAt: string; antes: Antes; muestra?: Archivo[]; zips?: ArchiveTrashPlan[]; tocados?: { rel: string; que: string }[]; tanda?: number }
const leer = () => JSON.parse(fs.readFileSync(corridaFile, 'utf8')) as Corrida
const guardar = (c: Corrida) => fs.writeFileSync(corridaFile, JSON.stringify(c, null, 1))
/** Donde PAILA no toca nada: samples, proyectos, sets y lo excluido. */
const NO = new Set(['produccion', 'proyectos', 'sets', 'excluir'])
const seg = (t0: number) => `${((Date.now() - t0) / 1000).toFixed(1)} s`
const MB = (b: number) => `${(b / 1e6).toFixed(1)} MB`

function servicios() {
  const { lib, root, rootPath } = open()
  const c = createServices({ lib, ffprobe: findFfprobe()!, ffmpeg: findFfmpeg()!, userData: datos, version: 'corrida' })
  return { lib, root, rootPath, c }
}

async function preparar() {
  const base = arg('--base')
  if (!base || !datos) fail('Uso: preparar --base <paila.db> --datos <carpeta>')
  const copia = 'D:\\PAILA-trabajo\\Música-copia'
  if (!fs.existsSync(path.join(path.dirname(copia), 'copia-en-uso.lock'))) fail('Falta el aviso copia-en-uso.lock')
  if (fs.existsSync(dbFile)) fail(`Ya hay una base en ${dbFile}: borrala a mano si querés empezar de nuevo`)
  fs.mkdirSync(datos, { recursive: true })
  const src = new DatabaseSync(base, { readOnly: true })
  src.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`)
  src.close()
  const raw = new DatabaseSync(dbFile)
  raw.prepare('UPDATE roots SET rel_path = ? WHERE id = 1').run(path.relative(path.parse(copia).root, copia).split(path.sep).join('/'))
  raw.exec('PRAGMA foreign_keys = ON')
  const otras = (raw.prepare('SELECT COUNT(*) AS n FROM files WHERE root_id != 1').get() as { n: number }).n
  raw.exec('DELETE FROM files WHERE root_id != 1; DELETE FROM roots WHERE id != 1')
  if (otras) log(`Sin las otras carpetas de música: ${otras} temas afuera de la copia.`)
  raw.close()
  const { lib, root } = open() // migra la copia de la base a la versión de hoy (v63)
  const antes: Antes = { files: visibles(lib), playlistItems: count(lib, 'SELECT COUNT(*) AS n FROM playlist_items'), batch: 0, unknown: unknownFiles(lib, root) }
  guardar({ startedAt: new Date().toISOString(), antes })
  log(`Copia lista: ${antes.files.length} temas visibles, ${antes.playlistItems} lugares en playlists, ${antes.unknown.length} audios sin fila.`)
  lib.close()
}

/** Los comprimidos que sobran (todo lo de adentro ya afuera), con su vista previa; los que no se pueden, con el motivo. */
function comprimidosQueSobran(c: ReturnType<typeof servicios>['c']) {
  const sobran = c.archives.list().filter((a) => a.audio && a.outside === a.audio)
  const planes: ArchiveTrashPlan[] = [], no: { rel: string; por: string }[] = []
  for (const a of sobran) { try { planes.push(c.archiveTrash.plan(a.id)) } catch (e) { no.push({ rel: a.rel, por: (e as Error).message }) } }
  return { todos: c.archives.list().length, planes, no }
}

/** La vista previa de todo, sin tocar archivos, con los controles de lo chico. */
async function vista() {
  const { lib, root, c } = servicios()
  let t0 = Date.now()
  const j = c.space.junk()
  log(`Espacio encontró ${j.files.length} archivos que no son música (${MB(j.files.reduce((s, f) => s + f.size, 0))}) y ${j.emptyDirs.length} carpetas vacías, en ${seg(t0)}.`)
  for (const [k, v] of Object.entries(j.byKind).sort((a, b) => b[1].bytes - a[1].bytes)) log(`  ${k}: ${v.count} (${MB(v.bytes)})`)
  // controles: cada uno pasa el control de Espacio (no es un tema, ni de un sample pack, ni de PAILA) y existe con ese tamaño
  const rules = (lib.roots()[0].rules ?? []) as Rule[]
  const bad: string[] = []
  for (const f of j.files) {
    const malo = c.space.controlar(f)
    if (malo) bad.push(`${f.rel}: ${malo}`)
    const k = kindFor(f.rel, rules)
    if (NO.has(k)) bad.push(`${f.rel}: está en una carpeta de tipo ${k}`)
    if (/(^|\/)(cover|folder)\.(jpe?g|png)$/i.test(f.rel)) bad.push(`${f.rel}: es una tapa cover/folder`)
    let st: fs.Stats | null = null
    try { st = fs.statSync(path.join(root, ...f.rel.split('/'))) } catch { /* no está */ }
    if (!st || st.size !== f.size) bad.push(`${f.rel}: no está o cambió de tamaño`)
  }
  t0 = Date.now()
  const z = comprimidosQueSobran(c)
  log(`ZIP/RAR: ${z.todos} comprimidos; ${z.planes.length} ya están abiertos afuera y se pueden mandar (${MB(z.planes.reduce((s, p) => s + p.bytes, 0))}), ${z.no.length} no (${seg(t0)}).`)
  for (const n of z.no) log(`  no se puede: ${n.rel} · ${n.por}`)
  for (const p of z.planes) {
    if (lib.db.prepare('SELECT 1 FROM files WHERE root_id = ? AND rel_path = ?').get(p.rootId, p.archiveRel)) bad.push(`${p.archiveRel}: es un tema`)
    const k = kindFor(p.archiveRel, rules)
    if (NO.has(k)) bad.push(`${p.archiveRel}: comprimido en una carpeta de tipo ${k}`)
  }
  const md = [`# Vista previa · Espacio y ZIP/RAR (M18) · ${new Date().toLocaleString('es-AR')}`, '',
    `## Lo que no es música (${j.files.length})`, '', '| Tipo | Tildado solo | Archivo | Tamaño | Por qué |', '|---|---|---|---|---|',
    ...[...j.files].sort((a, b) => a.kind.localeCompare(b.kind) || a.rel.localeCompare(b.rel)).map((f) => `| ${f.kind} | ${f.kind === 'basura' ? 'sí' : ''} | ${f.rel.replace(/\|/g, '\\|')} | ${MB(f.size)} | ${f.why} |`),
    '', `## Comprimidos ya abiertos afuera (${z.planes.length})`, '', '| Comprimido | Partes | Temas | Tamaño |', '|---|---|---|---|',
    ...z.planes.map((p) => `| ${p.archiveRel.replace(/\|/g, '\\|')} | ${p.files.length} | ${p.audio} | ${MB(p.bytes)} |`),
    '', `## Los que no se pueden (${z.no.length})`, '', ...z.no.map((n) => `- ${n.rel}: ${n.por}`)]
  fs.writeFileSync(path.join(datos, 'vista.md'), md.join('\n'))
  log(`Lista entera en ${path.join(datos, 'vista.md')}`)
  log(bad.length ? `PROBLEMAS (${bad.length}):\n  ${bad.slice(0, 40).join('\n  ')}` : 'Controles en orden: nada es un tema, de un sample pack, de un proyecto ni de PAILA; ninguna tapa cover/folder; cada archivo está con su tamaño.')
  lib.close()
}

async function aplicar() {
  const { lib, root, rootPath, c } = servicios()
  const cor = leer()
  descartar(lib.db, c.changes)
  const j = c.space.junk()
  // lo que Espacio tilda sola (basura), y hasta 40 de cada otro tipo
  const porTipo = new Map<string, JunkFile[]>()
  for (const f of j.files) porTipo.set(f.kind, [...(porTipo.get(f.kind) ?? []), f])
  const elegidos = [...porTipo].flatMap(([k, fs2]) => (k === 'basura' ? fs2 : fs2.slice(0, 40)))
  const st = (rel: string) => fs.statSync(path.join(root, ...rel.split('/')))
  const muestra: Archivo[] = elegidos.map((f) => ({ rootId: f.rootId, rel: f.rel, size: f.size, mtime: st(f.rel).mtimeMs }))
  const r1 = proponerLimpieza(lib.db, elegidos, rootPath, (it) => c.space.controlar(it))
  log(`Sumados de Espacio: ${r1.sumados} de ${elegidos.length}${r1.failed.length ? ` · no entraron: ${r1.failed.map((f) => `${f.rel} (${f.error})`).join('; ')}` : ''}`)
  const z = comprimidosQueSobran(c)
  for (const p of z.planes) proponerComprimido(lib.db, p)
  log(`Sumados de ZIP/RAR: ${z.planes.length}`)
  log(`En la lista: ${paraAplicar(lib.db, c.changes).length} (${propuestasRuta(lib.db).length} de Espacio y ZIP/RAR)`)
  // riesgo 2: uno de Espacio y un comprimido cambian por afuera después de sumarlos
  const tocados: { rel: string; que: string }[] = []
  const unoJunk = muestra.find((f) => f.size > 0 && f.size < 5e6)
  if (unoJunk) { fs.appendFileSync(path.join(root, ...unoJunk.rel.split('/')), Buffer.alloc(8)); tocados.push({ rel: unoJunk.rel, que: 'Espacio' }) }
  const unZip = z.planes.find((p) => p.files.length === 1)
  if (unZip) { const f = path.join(root, ...unZip.files[0].rel.split('/')); const t = new Date(Date.now() + 120_000); fs.utimesSync(f, t, t); tocados.push({ rel: unZip.archiveRel, que: 'ZIP/RAR (solo la fecha)' }) }
  log(`Tocados por afuera: ${tocados.map((t) => `${t.rel} (${t.que})`).join(' · ')}`)
  guardar({ ...cor, muestra, zips: z.planes, tocados })

  const t0 = Date.now()
  const r = await lib.ops.run('aplicando', () => aplicarTodo({ db: lib.db, changes: c.changes, trash: c.trash, organizer: c.organizer, space: c.space, archiveTrash: c.archiveTrash, rootPath }))
  log(`Aplicar único en ${seg(t0)}: ${JSON.stringify(r.partes)} · tanda ${r.tanda} · ${r.failed.length} no se pudieron${r.failed.length ? `: ${r.failed.slice(0, 10).map((f) => `${f.rel} (${f.error})`).join('; ')}` : ''}`)
  guardar({ ...leer(), tanda: r.tanda ?? undefined })

  // controles
  const bad: string[] = []
  const tocado = new Set(tocados.map((t) => t.rel))
  const enPapelera = (rel: string) => (lib.db.prepare("SELECT to_rel AS t FROM moves_log WHERE from_rel = ? AND undone_at IS NULL AND to_rel LIKE '\\_PAILA/papelera/%' ESCAPE '\\' ORDER BY id DESC").get(rel) as { t: string } | undefined)?.t
  const deZip = new Set(z.planes.map((p) => p.archiveRel)) // un comprimido sumado en los dos lados va por ZIP/RAR: se controla abajo
  for (const f of muestra.filter((x) => !r1.failed.some((y) => y.rel === x.rel) && !deZip.has(x.rel))) {
    const esta = fs.existsSync(path.join(root, ...f.rel.split('/')))
    if (tocado.has(f.rel)) { if (!esta) bad.push(`el tocado se mandó igual: ${f.rel}`); continue }
    if (esta) { bad.push(`sigue en su lugar: ${f.rel}`); continue }
    const t = enPapelera(f.rel)
    if (!t) { bad.push(`no está ni anotado en la papelera: ${f.rel}`); continue }
    const s = fs.statSync(path.join(root, ...t.split('/')))
    if (s.size !== f.size) bad.push(`${f.rel} cambió de tamaño en la papelera`)
  }
  for (const p of z.planes) {
    const fue = !!lib.db.prepare('SELECT 1 FROM archive_trashed WHERE archive_id = ? AND restored_at IS NULL').get(p.archiveId)
    if (tocado.has(p.archiveRel)) { if (fue) bad.push(`el comprimido tocado se mandó igual: ${p.archiveRel}`); continue }
    if (!fue) bad.push(`el comprimido no se mandó: ${p.archiveRel}`)
    for (const f of p.files) if (fs.existsSync(path.join(root, ...f.rel.split('/')))) bad.push(`sigue en su lugar: ${f.rel}`)
  }
  const motivos = new Map(r.failed.map((f) => [f.rel, f.error]))
  for (const t of tocados) if (!motivos.has(t.rel)) bad.push(`el tocado no volvió con el motivo: ${t.rel}`)
  bad.push(...controlar(lib, root, cor.antes, true)) // ningún tema se movió ni cambió
  const quedan = paraAplicar(lib.db, c.changes)
  if (quedan.some((p) => !p.error)) bad.push(`quedaron ${quedan.filter((p) => !p.error).length} en la lista sin motivo`)
  const tanda = lib.db.prepare('SELECT partes FROM tandas ORDER BY id DESC LIMIT 1').get() as { partes: string } | undefined
  log(`Tanda anotada: ${tanda?.partes ?? 'ninguna'}`)
  const h = historial(lib, c, rootPath).list()[0]
  log(`En el Historial: ${h?.kind} · ${h?.summary}`)
  log(bad.length ? `PROBLEMAS (${bad.length}):\n  ${bad.slice(0, 40).join('\n  ')}` : `Todo en orden: ${muestra.filter((f) => !deZip.has(f.rel) && !tocado.has(f.rel)).length} de Espacio y ${z.planes.length - (unZip ? 1 : 0)} comprimidos en la papelera con su tamaño, los ${tocados.length} tocados por afuera sin tocar y con el motivo, ningún tema movido, una sola tanda.`)
  lib.close()
}

function historial(lib: ReturnType<typeof servicios>['lib'], c: ReturnType<typeof servicios>['c'], rootPath: (id: number) => string | null) {
  return new History(lib.db, { changes: c.changes, trash: c.trash, organizer: c.organizer, replacer: c.replacer, improver: c.improver, listas: c.playlistOps, requests: c.requests, imports: c.imports, added: c.inboxAdd, archives: c.archiveExtract, archiveTrash: c.archiveTrash, carpetas: c.space.empty, rootPath })
}

async function deshacer() {
  const { lib, root, rootPath, c } = servicios()
  const cor = leer()
  const h = historial(lib, c, rootPath)
  const mine = h.list().filter((e) => e.at >= cor.startedAt && !e.undone && e.canUndo)
  log(`Del Historial, de esta corrida: ${mine.map((e) => `${e.kind} ${e.id} (${e.files}) · ${e.summary}`).join(' · ')}`)
  for (const e of mine) {
    const t0 = Date.now()
    const r = await lib.ops.run('deshaciendo', () => h.undo(e.kind, e.id))
    log(`Deshecho ${e.kind} ${e.id}: ${r.done} en ${seg(t0)}${r.failed.length ? ` · fallas ${r.failed.length}: ${r.failed.slice(0, 5).map((f) => `${f.rel} (${f.error})`).join('; ')}` : ''}`)
  }
  descartar(lib.db, c.changes)
  const bad = controlar(lib, root, cor.antes, true)
  // cada archivo de la muestra volvió con su tamaño (los tocados, con lo que se les sumó) y cada parte de cada comprimido también
  const tocado = new Set((cor.tocados ?? []).map((t) => t.rel))
  const sumado = new Set((cor.tocados ?? []).filter((t) => t.que === 'Espacio').map((t) => t.rel)) // a esos se les sumaron 8 bytes
  for (const f of cor.muestra ?? []) {
    let s: fs.Stats | null = null
    try { s = fs.statSync(path.join(root, ...f.rel.split('/'))) } catch { /* no volvió */ }
    if (!s) bad.push(`no volvió: ${f.rel}`)
    else if (s.size !== f.size + (sumado.has(f.rel) ? 8 : 0)) bad.push(`volvió con otro tamaño: ${f.rel}`)
    else if (!tocado.has(f.rel) && Math.abs(s.mtimeMs - f.mtime) > 2000) bad.push(`volvió con otra fecha: ${f.rel}`)
  }
  for (const p of cor.zips ?? []) for (const f of p.files) {
    let s: fs.Stats | null = null
    try { s = fs.statSync(path.join(root, ...f.rel.split('/'))) } catch { /* no volvió */ }
    if (!s || s.size !== f.size) bad.push(`la parte no volvió igual: ${f.rel}`)
  }
  log(bad.length ? `PROBLEMAS después de deshacer (${bad.length}):\n  ${bad.slice(0, 40).join('\n  ')}` : `Todo volvió: ${(cor.muestra ?? []).length} de Espacio y ${(cor.zips ?? []).length} comprimidos en su lugar, con su tamaño; cada tema donde estaba; playlists intactas; diario vacío.`)
  lib.close()
}

/** Dos .zip de prueba en la copia, cada uno con un tema que ya está afuera al lado (mismo nombre, mismo tamaño). */
async function zip() {
  const { lib, root } = open()
  const disco = 'Biblioteca/flowanastasia/2022 - Face Yourself'
  for (const [nombre, tema] of [['prueba M18 a', 'For Jana.mp3'], ['prueba M18 b', 'Higher Forces.mp3']]) {
    const z = path.join(root, ...`${disco} (${nombre}).zip`.split('/'))
    if (!fs.existsSync(z)) fs.writeFileSync(z, makeZip([{ name: tema, data: fs.readFileSync(path.join(root, ...disco.split('/'), tema)) }]))
    log(`Armado en la copia: ${disco} (${nombre}).zip con «${tema}»`)
  }
  const t0 = Date.now()
  await lib.scan()
  log(`Copia escaneada en ${seg(t0)}.`)
  const antes: Antes = { files: visibles(lib), playlistItems: count(lib, 'SELECT COUNT(*) AS n FROM playlist_items'), batch: 0, unknown: unknownFiles(lib, root) }
  guardar({ ...leer(), antes })
  log(`"Antes" anotado de nuevo: ${antes.files.length} temas visibles, ${antes.playlistItems} lugares en playlists.`)
  lib.close()
}

if (mode === 'preparar') await preparar()
else if (mode === 'zip') await zip()
else if (mode === 'vista') await vista()
else if (mode === 'aplicar') await aplicar()
else if (mode === 'deshacer') await deshacer()
else if (mode === 'comparar') await comparar(arg('--original'), leer().startedAt)
else fail('Modos: preparar, vista, aplicar, deshacer, comparar')
