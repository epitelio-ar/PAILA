// Mide el motor de internet sin internet de verdad (las respuestas son simuladas; los ritmos, los de verdad):
// 1. Cuatro búsquedas a la vez (nombres oficiales, géneros, Completar desde internet y Discos): ¿cuántos pedidos por segundo le
//    llegan a cada servicio? MusicBrainz y Discogs permiten uno por segundo en total.
// 2. Un pedido que no contesta nunca: ¿cuánto tarda Cancelar en cortar la búsqueda?
//   node scripts/run-ts.mjs scripts/medir-motor.ts [--segundos 10]
// Solo escribe en una base de prueba en la carpeta temporal, que borra al terminar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { openDb, type Db } from '@paila/core/db'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { GenreSearch } from '@paila/core/genres-run'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import type { FetchFn } from '@paila/core/online/http'

const arg = (k: string, d = '') => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const SEGUNDOS = Number(arg('--segundos', '10'))
const SERVICIO: Record<string, string> = { 'musicbrainz.org': 'MusicBrainz', 'api.discogs.com': 'Discogs', 'api.deezer.com': 'Deezer' }
const CUERPO: Record<string, unknown> = { MusicBrainz: { artists: [], recordings: [], releases: [] }, Discogs: { results: [] }, Deezer: { data: [] } }

function baseDePrueba(dir: string): Db {
  const db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const put = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, title, album, codec) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', 200, ?, ?, ?, 'mp3')")
  // 10 discos de 4 temas, cada uno en su carpeta, sin año ni género: todas las búsquedas tienen qué preguntar
  let id = 1
  for (let d = 1; d <= 10; d++) for (let t = 1; t <= 4; t++) put.run(id++, `Artista ${d}/Disco ${d}/0${t} Tema ${d}-${t}.mp3`, `Artista ${d}`, `Tema ${d}-${t}`, `Disco ${d}`)
  return db
}

/** Cuántos pedidos entraron en el segundo más cargado, y la menor separación entre dos seguidos. */
function resumen(ts: number[]) {
  const t = [...ts].sort((a, b) => a - b)
  let peor = 0, minimo = Infinity
  for (let i = 0; i < t.length; i++) {
    let n = 0
    for (let j = i; j < t.length && t[j] - t[i] < 1000; j++) n++
    peor = Math.max(peor, n)
    if (i) minimo = Math.min(minimo, t[i] - t[i - 1])
  }
  return { pedidos: t.length, enElPeorSegundo: peor, separacionMinimaMs: Number.isFinite(minimo) ? Math.round(minimo) : null }
}

async function ritmo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-motor-'))
  const db = baseDePrueba(dir)
  const salidas = new Map<string, number[]>()
  const fetchFn: FetchFn = async (url) => {
    const s = SERVICIO[new URL(url).host] ?? new URL(url).host
    salidas.set(s, [...(salidas.get(s) ?? []), performance.now()])
    return { ok: true, status: 200, json: async () => CUERPO[s] ?? {}, arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } } as never
  }
  const discogs = { token: 'prueba' }
  const hasta = Date.now() + SEGUNDOS * 1000
  const corte = () => Date.now() > hasta
  const filas = cleanedRows(db)
  await Promise.all([
    new OfficialSearch(db, { ua: 'medir', keys: () => ({ discogs }), fetchFn }).run(filas, () => {}, corte),
    new GenreSearch(db, { ua: 'medir', keys: () => ({ discogs }), fetchFn }).run(filas, () => {}, corte),
    new MusicBrainz(db, 'medir', fetchFn as never).run(() => {}, corte).catch(() => null),
    new AlbumCheck(db, new AlbumSources(db, { ua: 'medir', discogs, fetchFn })).run(() => {}, corte).catch(() => null),
  ])
  db.close()
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(`\n1. Nombres + géneros + Completar + Discos a la vez, ${SEGUNDOS} s:`)
  for (const [s, ts] of [...salidas].sort()) console.log(`   ${s.padEnd(12)} ${JSON.stringify(resumen(ts))}`)
}

async function cancelar() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-motor-'))
  const db = baseDePrueba(dir)
  // nadie contesta nunca; si quien pide manda una señal de corte, se le hace caso (como el `fetch` de verdad)
  const fetchFn: FetchFn = (_url, init) => new Promise((_res, rej) => {
    const s = (init as { signal?: AbortSignal } | undefined)?.signal
    s?.addEventListener('abort', () => rej(s.reason ?? new Error('abortado')))
  })
  let cancelado = false
  const t0 = performance.now()
  setTimeout(() => { cancelado = true }, 300)
  const TOPE = 8000
  const fin = await Promise.race([
    new OfficialSearch(db, { ua: 'medir', keys: () => ({}), fetchFn }).run(cleanedRows(db), () => {}, () => cancelado).then(() => performance.now()),
    new Promise<null>((r) => setTimeout(() => r(null), TOPE)),
  ])
  console.log('\n2. Cancelar con un pedido colgado (se aprieta Cancelar a los 0,3 s):')
  console.log(fin == null ? `   NO cortó: a los ${TOPE / 1000} s la búsqueda seguía esperando` : `   cortó ${Math.round(fin - t0 - 300)} ms después de Cancelar`)
  try { db.close(); fs.rmSync(dir, { recursive: true, force: true }) } catch { /* la búsqueda colgada todavía tiene la base abierta */ }
  return fin != null
}

await ritmo()
await cancelar()
process.exit(0)
