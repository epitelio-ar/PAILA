// Ayudas de los tests del motor de internet (tests/motor-*.test.ts): una base con discos en sus carpetas, sin año ni género
// (así todas las búsquedas tienen qué preguntar), y un internet simulado que anota a qué servicio le llegó cada pedido y cuándo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import type { FetchFn, HttpRes } from '@paila/core/online/http'
import { ajustarRitmos, servicioDe } from '@paila/core/online/ritmo'

/** Una base nueva por test con `discos` discos de 3 temas cada uno; las filas de los servicios, de cero. */
export function baseConDiscos(discos = 2) {
  let dir = ''
  const base = { db: null as unknown as Db }
  beforeEach(() => {
    ajustarRitmos()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-motor-'))
    const db = base.db = openDb(path.join(dir, 'paila.db'))
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    const put = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, title, album, codec) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', 200, ?, ?, ?, 'mp3')")
    let id = 1
    for (let d = 1; d <= discos; d++) for (let t = 1; t <= 3; t++) put.run(id++, `Artista ${d}/Disco ${d}/0${t} Tema ${d}-${t}.mp3`, `Artista ${d}`, `Tema ${d}-${t}`, `Disco ${d}`)
  })
  afterEach(() => { base.db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  return base
}

export const res = (status: number, body: unknown, headers: Record<string, string> = {}): HttpRes =>
  ({ ok: status < 400, status, json: async () => body, arrayBuffer: async () => new ArrayBuffer(0), headers: { get: (k) => headers[k.toLowerCase()] ?? null } })

/** Lo que contesta cada servicio cuando no encuentra nada (una respuesta válida, no un error). */
const VACIO: Record<string, unknown> = {
  MusicBrainz: { artists: [], recordings: [], releases: [] }, Discogs: { results: [] }, Deezer: { data: [] },
  AcoustID: { status: 'ok', results: [] }, AudD: { status: 'success', result: null }, iTunes: { results: [] }, 'Cover Art Archive': {},
}

/** Un internet que contesta "no hay nada" y anota cada pedido: `salidas` = servicio → a qué hora salió cada uno. */
export function internetFalso(responder?: (url: string, servicio: string) => HttpRes | undefined) {
  const salidas = new Map<string, number[]>()
  const fetchFn: FetchFn = async (url) => {
    const s = servicioDe(url) ?? new URL(url).hostname
    salidas.set(s, [...(salidas.get(s) ?? []), Date.now()])
    return responder?.(url, s) ?? res(200, VACIO[s] ?? {})
  }
  return { fetchFn, salidas }
}

/** La menor separación entre dos pedidos seguidos (ms); Infinity con menos de dos. */
export const separacionMinima = (ts: number[] = []) => { const t = [...ts].sort((a, b) => a - b); return t.slice(1).reduce((m, x, i) => Math.min(m, x - t[i]), Infinity) }
