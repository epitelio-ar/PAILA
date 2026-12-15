// `mb:proposals` (Disco, año y pista) se arma en un hilo aparte (core/mbworker.ts, core/mb-hilo.ts): antes trababa la ventana ~1,6 s la
// primera vez (banco de velocidad del 14/12). Sin reloj: se mira que lo arme el hilo y no el proceso principal, y que dé lo mismo.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { build } from 'esbuild'
import { externos } from '../scripts/externos.mjs'
import { openDb, type Db } from '@paila/core/db'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { propuestasEnHilo } from '@paila/core/mb-hilo'

let dir = '', db: Db | null = null
afterEach(() => { db?.close(); db = null; if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

function base() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mbhilo-'))
  const d = openDb(path.join(dir, 'paila.db'))
  db = d
  d.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', ?)").run(dir)
  d.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const id = Number(d.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, 'Soda Stereo/Signos.mp3', 1000, 1, 'musica', 'mp3', 'Soda Stereo', 'Signos', 200)").run().lastInsertRowid)
  const result = { mbid: 'm', score: 100, confidence: 'alta', artist: 'Soda Stereo', title: 'Signos', album: 'Signos', year: '1986', releaseId: null, track: null, genre: 'Rock', suspicious: false, todas: true }
  d.prepare("INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, 'ok', ?, 'x')").run(id, JSON.stringify(result))
  return d
}

describe('mb:proposals fuera del hilo principal', () => {
  it('las arma el hilo (no el proceso principal), dan lo mismo y no se repiten si la base no cambió', async () => {
    const d = base()
    const mb = new MusicBrainz(d, 'test')
    const esperado = mb.proposals()
    expect(esperado.length).toBeGreaterThan(0)
    const out = path.join(path.resolve('node_modules/.cache/paila-run'), `mb-worker-${process.pid}.mjs`)
    await build({ entryPoints: ['packages/core/mbworker.ts'], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', plugins: [externos] })
    try {
      let aca = 0
      const g = propuestasEnHilo(d, out, path.join(dir, 'paila.db'), () => { aca++; return mb.proposals() })
      expect(await g()).toEqual(esperado)
      expect(aca).toBe(0) // las armó el hilo
      await g()
      expect(aca).toBe(0)
    } finally { fs.rmSync(out, { force: true }) }
  })
  it('si el hilo no existe, se arman acá, como antes', async () => {
    const d = base()
    const mb = new MusicBrainz(d, 'test')
    let aca = 0
    const g = propuestasEnHilo(d, path.join(dir, 'no-existe.js'), path.join(dir, 'paila.db'), () => { aca++; return mb.proposals() })
    expect(await g()).toEqual(mb.proposals())
    expect(aca).toBe(1)
  })
})
