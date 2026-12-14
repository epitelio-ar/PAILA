// Mide "Buscar nombres oficiales" contra internet de verdad, sobre una COPIA de la base (nunca la real): cuánto tarda cada
// fuente, cuántos pedidos hace, cuánto demora cada respuesta y cuántas veces el servicio pidió ir más despacio (429/503).
// Sirve para comparar un cambio del buscador con el mismo trabajo: `--desde` borra de la copia lo buscado desde esa hora
// (las fuentes de nombres), y entonces la corrida repite exactamente esas búsquedas.
//   node scripts/run-ts.mjs scripts/medir-oficial.ts --db <copia.db> --claves <claves.json> [--desde 2026-12-11T01:39] [--salida <informe.json>]
// Solo escribe en la copia de la base (la caché de internet) y en el informe.
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from '@paila/core/db'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { officialFindings } from '@paila/core/official-findings'
import { realFetch, type FetchFn } from '@paila/core/online/http'

const arg = (k: string, d = '') => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const dbFile = arg('--db'), clavesFile = arg('--claves'), desde = arg('--desde'), salida = arg('--salida')
if (!dbFile || !fs.existsSync(dbFile)) { console.error('Falta --db con la copia de la base'); process.exit(2) }
if (/[\\/]Roaming[\\/]PAILA[\\/]paila\.db$/i.test(path.resolve(dbFile))) { console.error('Esa parece la base real: usá una copia'); process.exit(2) }
const claves = clavesFile ? JSON.parse(fs.readFileSync(clavesFile, 'utf8')) as { discogs_consumer_key?: string; discogs_consumer_secret?: string; acoustid_app_key?: string } : {}
const keys = () => ({
  acoustid: claves.acoustid_app_key ?? null,
  discogs: claves.discogs_consumer_key && claves.discogs_consumer_secret ? { key: claves.discogs_consumer_key, secret: claves.discogs_consumer_secret } : null,
})

const db = openDb(dbFile)
if (desde) {
  const r = db.prepare("DELETE FROM online_cache WHERE looked_at >= ? AND source IN ('musicbrainz', 'deezer', 'discogs', 'acoustid', 'audd')").run(desde)
  console.log(`Borrado de la copia lo buscado desde ${desde}: ${r.changes} respuestas`)
}

// cada pedido que sale: a quién, cuándo, cuánto tardó y qué respondió
const pedidos: { host: string; t: number; ms: number; status: number }[] = []
const t0 = Date.now()
const fetchFn: FetchFn = async (url, init) => {
  const at = Date.now()
  const host = new URL(url).host
  try {
    const r = await realFetch(url, init)
    pedidos.push({ host, t: at - t0, ms: Date.now() - at, status: r.status })
    return r
  } catch (e) { pedidos.push({ host, t: at - t0, ms: Date.now() - at, status: 0 }); throw e }
}

const s = new OfficialSearch(db, { ua: 'PAILA/medicion (https://github.com/epitelio-ar/PAILA)', keys, useDeezer: () => true, fetchFn })
const rows = cleanedRows(db)
const falta = s.todo(rows)
console.log(`Falta preguntar: ${JSON.stringify(falta)}`)

// por fuente: en qué segundo terminó, y cuánto llevaba hecho al final de cada minuto
const fin: Record<string, number> = {}
const porMinuto: Record<string, Record<string, number>>[] = []
let ultimo = -1
const r = await s.run(rows, (p) => {
  const seg = (Date.now() - t0) / 1000, m = Math.floor(seg / 60)
  for (const [src, v] of Object.entries(p.bySource)) if (v && v.total > 0 && v.done >= v.total && fin[src] == null) fin[src] = Math.round(seg)
  if (m !== ultimo) { ultimo = m; console.log(`  min ${m}: ${p.done}/${p.total} · encontrados ${p.found} · ${JSON.stringify(p.bySource)}`) }
  porMinuto[m] = { ...(p.bySource as Record<string, Record<string, number>>) }
}, () => false)
const total = (Date.now() - t0) / 1000

const pct = (a: number[], q: number) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0)
const hosts: Record<string, unknown> = {}
for (const h of new Set(pedidos.map((p) => p.host))) {
  const mine = pedidos.filter((p) => p.host === h), ms = mine.map((p) => p.ms)
  const estados: Record<string, number> = {}
  for (const p of mine) estados[p.status] = (estados[p.status] ?? 0) + 1
  hosts[h] = { pedidos: mine.length, estados, ms_mediana: pct(ms, 0.5), ms_p90: pct(ms, 0.9), ms_max: Math.max(...ms), hasta_seg: Math.round(Math.max(...mine.map((p) => p.t + p.ms)) / 1000) }
}
// lo que importa al final: cuántos temas quedan con propuesta (para comparar que un cambio no pierda nada)
const hallazgos = officialFindings(db, rows)
const props = [...hallazgos.values()].flat()
const informe = {
  cuando: new Date().toISOString(), falta_antes: falta, segundos: Math.round(total), minutos: Math.round(total / 6) / 10,
  resultado: r, termina_seg: fin, hosts, por_minuto: porMinuto,
  temas_con_propuesta: hallazgos.size, propuestas: props.length, alta: props.filter((f) => f.conf === 'alta').length,
  falta_despues: s.todo(rows),
}
console.log(JSON.stringify({ ...informe, por_minuto: undefined }, null, 1))
if (salida) { fs.writeFileSync(salida, JSON.stringify({ ...informe, pedidos }, null, 1)); console.log(`→ ${salida}`) }
db.close()
