// Corregir lo que PAILA escribió desde otra canción (13/12; core/otra-cancion.ts, bitácora docs/pruebas/2026-12-13-correccion-30.md).
// Busca los temas cuyo disco, año, género o número puso Completar desde internet desde OTRA grabación (el sonido trajo otra canción),
// decide qué es cada archivo de verdad (el tema de sus tags, o la otra canción mal nombrada: esos no se tocan y se listan aparte) y
// propone el valor bueno: lo que tenía antes, lo de hoy si coincide con algún lanzamiento del tema, o el disco original del tema y
// su año (MusicBrainz), o vaciarlo. Si el disco cambia y PAILA le había puesto la tapa de ese disco, la tapa vuelve a la de antes
// (o va la del disco original, de Cover Art Archive, o ninguna).
//
//   node scripts/run-ts.mjs scripts/corregir-otra-cancion.ts --base <paila.db> --datos <datos.json> [--tabla <tabla.md>] [--armar | --aplicar | --ordenar [--si]]
//
// Sin modo solo muestra la tabla (abre la base de solo lectura). --datos guarda lo que contestaron AcoustID (la huella, con cuántas
// veces se mandó cada grabación) y MusicBrainz (1 pedido por segundo); la próxima vez lo usa sin preguntar, así la base real recibe
// exactamente lo que se revisó. Todos los modos que escriben piden PAILA cerrada:
//   --armar:   saca de Cambios pendientes lo que armó antes esta corrección (solo eso: lo que tiene la nota de otra canción) y arma
//              lo nuevo, cada cambio con su nota. No escribe archivos.
//   --aplicar: aplica esos cambios con el mismo motor que el botón Aplicar (aplicarTodo: respaldo, Historial, se puede deshacer).
//   --ordenar: la regla de carpetas de Ordenar, solo para los temas que quedaron en una carpeta con el disco de la otra canción
//              ("2014 - One of the Boys/Roar.mp3"): muestra adónde va cada uno; con --si lo aplica igual que Aplicar (una carpeta
//              que queda vacía va a la papelera de PAILA). Los demás quedan donde están, como el resto de la biblioteca (lo que
//              Ordenar mueva de toda la biblioteca lo decide el autor ahí).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Db } from '@paila/core/db'
import { afectados, armar, corregir, corregirTapa, discoOriginal, edicionesDe, queEs, tapaDeOtra, type Afectado, type Correccion, type DatosTema, type HuellaRes, type MbGrabacion } from '@paila/core/otra-cancion'
import { comoSeLlama } from '@paila/core/mb-pista'
import { normalize } from '@paila/core/duplicates'
import { Polite } from '@paila/core/online/http'
import type { MbResult } from '@paila/core/musicbrainz'
import { Library } from '@paila/core/library'
import { findFfmpeg, findFfprobe } from '@paila/core/probe'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import { proponerMover } from '@paila/core/propuestas'
import { reglaElegida } from '@paila/core/estado-dejar'
import { quietosPorPares } from '@paila/core/revision-armar'
import { createServices } from '../apps/paila/electron/context'

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const base = arg('--base'), archivoDatos = arg('--datos'), tabla = arg('--tabla')
const modo = (['--armar', '--aplicar', '--ordenar'] as const).find((m) => process.argv.includes(m)) ?? null
if (!base || !fs.existsSync(base) || !archivoDatos) { console.error('Uso: --base <paila.db> --datos <datos.json> [--tabla <md>] [--armar | --aplicar | --ordenar [--si]]'); process.exit(2) }
// con PAILA abierta la base tiene su diario de escritura al lado (-wal): escribir ahí se pisaría con la app
const wal = `${base}-wal`
if (modo && fs.existsSync(wal) && fs.statSync(wal).size > 0) { console.error('PAILA parece abierta con esta base (está su -wal): cerrala y probá de nuevo.'); process.exit(2) }
const abierta = () => { try { return process.platform === 'win32' && /PAILA\.exe/i.test(execFileSync('tasklist', ['/FI', 'IMAGENAME eq PAILA.exe', '/NH'], { encoding: 'utf8', timeout: 15_000 })) } catch { return false } }
if (modo && !/PAILA-trabajo/i.test(path.resolve(base)) && abierta()) { console.error('PAILA está abierta: cerrala y probá de nuevo.'); process.exit(2) }

const lib = modo ? new Library(base, findFfprobe()!) : null
const db: Db = lib ? lib.db : new DatabaseSync(base, { readOnly: true }) as unknown as Db

// lo guardado: por tema, la huella y las grabaciones; y la lista de temas de la corrección (para --aplicar y --ordenar, cuando
// los datos ya cambiaron y el diario ya no los muestra como escritos desde otra canción)
interface Guardado { temas: Record<string, DatosTema>; ids?: number[]; dudas?: number[]; /** el disco de la otra canción que tenía cada tema */ discoViejo?: Record<string, string> }
const guardado: Guardado = fs.existsSync(archivoDatos) ? JSON.parse(fs.readFileSync(archivoDatos, 'utf8')) as Guardado : { temas: {} }
const guardar = () => fs.writeFileSync(archivoDatos, JSON.stringify(guardado))

// ---------- preguntar lo que falta (AcoustID y MusicBrainz, a su ritmo) ----------
const UA = 'PAILA/correccion (https://github.com/epitelio-ar/PAILA)'
const mbHttp = new Polite('MusicBrainz', undefined, undefined, UA)
const acHttp = new Polite('AcoustID', undefined, undefined, UA)
const caaHttp = new Polite('Cover Art Archive', undefined, undefined, UA)
/** La tapa del disco original (Cover Art Archive, por su grupo de lanzamiento), guardada al lado de --datos. */
async function tapaDe(grupo: string): Promise<string | null> {
  const dir = path.join(path.dirname(path.resolve(archivoDatos!)), 'tapas'), f = path.join(dir, `${grupo}.jpg`), no = `${f}.no`
  if (!fs.existsSync(f) && !fs.existsSync(no)) {
    fs.mkdirSync(dir, { recursive: true })
    const res = await caaHttp.get(`https://coverartarchive.org/release-group/${grupo}/front-500`, { Accept: 'image/*' })
    const b = res.ok ? new Uint8Array(await res.arrayBuffer!()) : null
    if (b && b.length > 1000) fs.writeFileSync(f, b); else fs.writeFileSync(no, String(res.status))
  }
  return fs.existsSync(f) ? JSON.stringify({ mime: 'image/jpeg', data: fs.readFileSync(f).toString('base64') }) : null
}
const claveAcoustid = () => {
  const local = path.resolve('claves.local.json')
  if (fs.existsSync(local)) { const k = (JSON.parse(fs.readFileSync(local, 'utf8')) as { acoustid?: string }).acoustid; if (k) return k }
  return (db.prepare("SELECT value FROM settings WHERE key = 'claves.acoustid'").get() as { value: string } | undefined)?.value ?? null
}
async function json<T>(res: Awaited<ReturnType<Polite['get']>>): Promise<T | null> {
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`respondió ${res.status}`)
  return await res.json() as T
}
async function preguntar(t: Afectado): Promise<DatosTema> {
  const row = db.prepare('SELECT a.chromaprint AS cp, f.duration AS dur FROM files f JOIN analysis a ON a.file_id = f.id WHERE f.id = ?').get(t.fileId) as { cp: string | null; dur: number | null } | undefined
  let huella: HuellaRes[] = []
  const clave = claveAcoustid()
  if (row?.cp && row.dur && clave) {
    const body = `client=${encodeURIComponent(clave)}&duration=${Math.round(row.dur)}&meta=recordings+releasegroups+sources+compress&format=json&fingerprint=${encodeURIComponent(row.cp)}`
    const j = await json<{ results?: HuellaRes[] }>(await acHttp.get('https://api.acoustid.org/v2/lookup', { 'Content-Type': 'application/x-www-form-urlencoded' }, { method: 'POST', body }))
    huella = j?.results ?? []
  }
  // de la huella, las grabaciones que se llaman como el tema (las 15 que más veces se mandaron), con sus ediciones
  const veces = new Map<string, number>()
  for (const h of huella) if (h.score >= 0.85) for (const r of h.recordings ?? []) if (r.id && comoSeLlama(t.title, r.title) !== 'otro') veces.set(r.id, (veces.get(r.id) ?? 0) + (r.sources ?? 1))
  const grabaciones: MbGrabacion[] = []
  for (const id of [...veces].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([id]) => id)) {
    const r = await json<MbGrabacion>(await mbHttp.get(`https://musicbrainz.org/ws/2/recording/${id}?inc=releases+release-groups+artist-credits&fmt=json`))
    if (r) grabaciones.push({ ...r, deHuella: true })
  }
  // por el nombre (100 grabaciones, sin la duración); con varios artistas en el tag, también con el primero
  const esc = (s: string) => s.replace(/["\\]/g, ' ')
  const primero = t.artist.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i)[0]
  for (const artista of [...new Set([t.artist, primero])]) {
    const q = `recording:"${esc(t.title)}" AND artist:"${esc(artista)}"`
    const j = await json<{ recordings?: MbGrabacion[] }>(await mbHttp.get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=100`))
    const recs = (j?.recordings ?? []).filter((r) => normalize(r.title) === normalize(t.title) || comoSeLlama(t.title, r.title) === 'igual')
    grabaciones.push(...recs.filter((r) => !grabaciones.some((g) => g.id === r.id)))
    if (recs.length) break
  }
  return { huella, grabaciones }
}

const temas = afectados(db)
console.log(`Temas con datos puestos desde otra canción: ${temas.length}`)
let preguntas = 0
for (const t of temas) {
  if (guardado.temas[t.fileId]) continue
  preguntas++
  process.stdout.write(`  internet: ${t.artist} - ${t.title}… `)
  guardado.temas[t.fileId] = await preguntar(t)
  guardar()
  console.log(`${guardado.temas[t.fileId].grabaciones.length} grabaciones`)
}
if (preguntas) console.log(`(${preguntas} temas preguntados)`)

/** El grupo de lanzamiento del disco que PAILA escribió desde la otra canción (de lo que contestó MusicBrainz por el sonido). */
function grupoEscrito(t: Afectado): string | null {
  const album = t.campos.find((c) => c.field === 'album')?.ahora
  const row = db.prepare("SELECT result FROM mb_lookup WHERE file_id = ? AND status = 'ok'").get(t.fileId) as { result: string } | undefined
  if (!album || !row) return null
  try { return (JSON.parse(row.result) as MbResult).discos?.find((d) => normalize(d.titulo) === normalize(album))?.grupo ?? null } catch { return null }
}

// ---------- la tabla: qué es cada archivo y qué se propone ----------
const NOMBRE: Record<string, string> = { album: 'disco', year: 'año', genre: 'género', track: 'n.º', cover: 'tapa' }
const DE: Record<Correccion['de'], string> = { antes: 'lo que tenía antes', musicbrainz: 'el disco original (MusicBrainz)', vacio: 'nada confiable: se vacía' }
const PORQUE = { soloOtra: 'la huella solo conoce la otra canción', duracion: 'dura lo mismo que la otra canción', masVeces: 'la huella la reconoce más veces como la otra' }
const celda = (s: string | null | undefined) => (s ? s.replace(/\|/g, '\\|') : '(vacío)')
const filas: string[] = ['| tema | la otra canción | disco original | campo | ahora | propuesta | por qué |', '|---|---|---|---|---|---|---|']
const dudas: string[] = []
const todas: Correccion[] = []
const ids: number[] = [], idsDudas: number[] = []
for (const t of temas) {
  const d = guardado.temas[t.fileId]
  const es = queEs(t, d)
  const tema = celda(`${t.artist} - ${t.title}`), otra = celda(`${t.otra.titulo}${t.otra.artista ? `, ${t.otra.artista}` : ''}`)
  if (es.es === 'otra') {
    idsDudas.push(t.fileId)
    dudas.push(`| ${tema} | ${otra} | ${PORQUE[es.porque]} | ${t.campos.map((c) => `${NOMBRE[c.field]} ${celda(c.ahora)}`).join(', ')} |`)
    continue
  }
  ids.push(t.fileId)
  const eds = edicionesDe(t, d.grabaciones)
  const orig = discoOriginal(t, eds)
  const cs = corregir(t, eds, grupoEscrito(t))
  const tapa = tapaDeOtra(db, t)
  const ct = tapa && cs.some((c) => c.field === 'album') ? corregirTapa(t, tapa, cs, orig && !tapa.antes ? await tapaDe(orig.grupo) : null) : null
  if (ct) cs.push(ct)
  todas.push(...cs)
  if (ct) filas.push(`| ${tema} | ${otra} | ${orig ? `${celda(orig.disco)} (${orig.anio})` : '—'} | tapa | la de antes | ${ct.de === 'antes' ? 'la que tenía antes' : ct.valor ? `la de ${celda(orig?.disco)}` : '(sin tapa)'} | ${DE[ct.de]} |`)
  for (const e of t.campos) {
    const c = cs.find((x) => x.field === e.field)
    filas.push(`| ${tema} | ${otra} | ${orig ? `${celda(orig.disco)} (${orig.anio})` : '—'} | ${NOMBRE[e.field]} | ${celda(e.ahora)} | ${c ? celda(c.valor) : '= (queda)'} | ${c ? DE[c.de] : 'es de un lanzamiento de este tema'} |`)
  }
}
console.log(`\n${filas.join('\n')}\n`)
if (dudas.length) console.log(`Parecen de verdad la otra canción (mal nombrados): no se tocan.\n| tema | la otra canción | por qué | lo que tiene |\n|---|---|---|---|\n${dudas.join('\n')}\n`)
const cuenta = (de: Correccion['de']) => todas.filter((c) => c.de === de).length
console.log(`Correcciones: ${todas.length} en ${new Set(todas.map((c) => c.fileId)).size} temas (disco original ${cuenta('musicbrainz')}, lo de antes ${cuenta('antes')}, vaciar ${cuenta('vacio')}); temas sin nada que corregir: ${ids.filter((i) => !todas.some((c) => c.fileId === i)).length}; para el autor: ${dudas.length}`)
if (tabla) { fs.mkdirSync(path.dirname(path.resolve(tabla)), { recursive: true }); fs.writeFileSync(tabla, `${filas.join('\n')}\n\n${dudas.join('\n')}\n`) }

// ---------- los modos que escriben ----------
/** Lo pendiente que armó esta corrección: lo que tiene la nota de otra canción. */
const deLaCorreccion = (d: Db) => (d.prepare("SELECT p.id, p.file_id AS fileId, p.field FROM pending_changes p JOIN pending_nota n ON n.file_id = p.file_id AND n.field = p.field WHERE json_extract(n.nota, '$.tipo') = 'otraCancion'").all() as { id: number; fileId: number; field: string }[])

if (lib && modo) {
  const c = createServices({ lib, ffprobe: findFfprobe()!, ffmpeg: findFfmpeg()!, userData: path.dirname(path.resolve(base)), version: 'correccion' })
  const deps = { db: lib.db, changes: c.changes, trash: c.trash, organizer: c.organizer, reemplazar: undefined, space: c.space, archiveTrash: c.archiveTrash, rootPath: c.rootPath }
  if (modo === '--armar') {
    const viejos = deLaCorreccion(lib.db)
    c.changes.discard(viejos.map((v) => v.id))
    console.log(`Sacados de Cambios pendientes: ${viejos.length} (los que había armado antes esta corrección)`)
    guardado.ids = ids; guardado.dudas = idsDudas
    guardado.discoViejo = Object.fromEntries(temas.flatMap((t) => { const a = t.campos.find((x) => x.field === 'album')?.ahora; return a && ids.includes(t.fileId) ? [[t.fileId, a]] : [] }))
    guardar()
    const n = armar(lib.db, c.changes, todas)
    console.log(`Armados en Cambios pendientes: ${n} (de ${todas.length}). Nada se escribió en los archivos.`)
  } else if (modo === '--aplicar') {
    const mios = deLaCorreccion(lib.db)
    console.log(`Aplicando ${mios.length} cambios de ${new Set(mios.map((m) => m.fileId)).size} temas…`)
    const r = await aplicarTodo(deps, { ids: mios.map((m) => m.id), onProgress: (p) => process.stdout.write(`\r  ${p.done}/${p.total}   `) })
    console.log(`\nAplicados: ${r.applied}; fallaron: ${r.failed.length}${r.failed.map((f) => `\n  ${f.rel}: ${f.error}`).join('')}`)
  } else {
    const mios = new Set(guardado.ids ?? [])
    if (!mios.size) { console.error('No hay temas guardados de esta corrección (--armar primero).'); process.exit(2) }
    const o = reglaElegida(lib.db)
    const plan = c.organizer.plan(o, true, quietosPorPares(lib.db))
    const choque = new Map((plan.clashes ?? []).map((x) => [x.fileId, x.with]))
    // solo los que están en una carpeta con el nombre del disco de la otra canción
    const enCarpetaMala = (m: { fileId: number; from: string }) => { const v = guardado.discoViejo?.[m.fileId]; return !!v && normalize(path.basename(path.dirname(m.from))).includes(normalize(v)) }
    const otros = plan.moves.filter((m) => mios.has(m.fileId) && !enCarpetaMala(m))
    const mueve = plan.moves.filter((m) => mios.has(m.fileId) && enCarpetaMala(m))
    console.log(`Regla de carpetas: ${o.rule} (en ${o.dest || 'la raíz'}). Se mueven ${mueve.length} de ${mios.size} temas:`)
    for (const m of mueve) console.log(`  ${m.from}\n    → ${m.to}${choque.has(m.fileId) ? `   (CHOCA con ${choque.get(m.fileId)})` : ''}`)
    if (otros.length) console.log(`Quedan donde están (no están en una carpeta de la otra canción; Ordenar los movería con el resto):${otros.map((m) => `\n  ${m.from} (→ ${m.to})`).join('')}`)
    if (process.argv.includes('--si')) {
      const sinChoque = mueve.filter((m) => !choque.has(m.fileId))
      proponerMover(lib.db, sinChoque)
      const lista = paraAplicar(lib.db, c.changes).filter((p) => p.field === 'mover' && mios.has(p.fileId))
      const r = await aplicarTodo(deps, { ids: lista.map((p) => p.id), onProgress: (p) => process.stdout.write(`\r  ${p.done}/${p.total}   `) })
      console.log(`\nMovidos: ${r.applied}; fallaron: ${r.failed.length}${r.failed.map((f) => `\n  ${f.rel}: ${f.error}`).join('')}`)
    } else console.log('Solo se mostró: para moverlos, --si.')
  }
} else console.log('Solo se mostró: para armarlos en Cambios pendientes, --armar (con PAILA cerrada).')
lib?.db.close()
