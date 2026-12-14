// Ayudas de los tests de "Buscar nombres oficiales" (tests/nombres-oficiales-*.test.ts): una base vacía por test y las
// respuestas de internet simuladas (no se usa la red).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import type { HttpRes } from '@paila/core/online/http'

/** Una base nueva para cada test (`base.db`), con `add` (un tema) y `huella` (su huella acústica). */
export function baseDePrueba() {
  let dir = '', nextId = 1
  const base = {
    db: null as unknown as Db,
    add: (rel: string, artist: string | null, title: string | null, duration = 200) => {
      const id = nextId++
      base.db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, title, codec) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', ?, ?, ?, 'mp3')").run(id, rel, duration, artist, title)
      return id
    },
    huella: (id: number, fp: string) => { base.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint) VALUES (?, 1, 1, 1, '', ?)").run(id, fp) },
  }
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-oficiales-'))
    base.db = openDb(path.join(dir, 'paila.db'))
    base.db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    base.db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    nextId = 1
  })
  afterEach(() => { base.db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  return base
}

/** Una respuesta de un servicio (con sus cabeceras, para el "volvé en N segundos"). */
export const res = (status: number, body: unknown, headers: Record<string, string> = {}): HttpRes => ({ ok: status < 400, status, json: async () => body, headers: { get: (k) => headers[k.toLowerCase()] ?? null } })
/** Una grabación como la devuelve MusicBrainz: de un disco de estudio (si no trae discos, PAILA la toma por rara). */
export const mbRec = (artistId: string, artist: string, title: string, seg: number) => ({ title, length: seg * 1000, 'artist-credit': [{ name: artist, joinphrase: '', artist: { id: artistId, name: artist } }], releases: [{ 'release-group': { 'secondary-types': [] } }] })
/** Lo que se le pidió a MusicBrainz en esa dirección. */
export const q = (url: string) => decodeURIComponent(new URL(url).searchParams.get('query') ?? '')
export const SIN_ESPERA = { musicbrainz: 0, deezer: 0, discogs: 0, acoustid: 0 }
