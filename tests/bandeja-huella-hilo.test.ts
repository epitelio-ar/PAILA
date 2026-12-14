// La comparación por la huella de la Bandeja en un hilo aparte (core/huellas-hilo.ts, core/huellasworker.ts), 14/12/2026: en el
// proceso principal trababa la ventana unos 11 s seguidos cuando llegaban muchos archivos (perfil con la base del autor:
// `bestAlignment`, 35 s de cálculo en un minuto). El hilo tiene que dar exactamente lo mismo que `matchByPrint`. Sin reloj.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'esbuild'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { encodeFingerprint } from '@paila/core/analysis/chromaprint'
import { matchByPrint } from '@paila/core/printmatch'
import { HuellasHilo } from '@paila/core/huellas-hilo'
import { externos } from '../scripts/externos.mjs'

const raiz = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(raiz, f), 'utf8')

/** Números al azar, siempre los mismos. */
function azar(semilla: number) { let s = semilla >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s } }

let dir = '', db: Db, script = ''
const huellas: Uint32Array[] = []
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-huellas-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const r = azar(7)
  for (let id = 1; id <= 20; id++) {
    const fp = new Uint32Array(1000).map(() => r())
    huellas[id] = fp
    db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, title, codec) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', 125, 'A', ?, 'mp3')").run(id, `t${id}.mp3`, `Tema ${id}`)
    db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint) VALUES (?, 1, 1000, 1, '', ?)").run(id, encodeFingerprint(fp))
  }
  script = path.join(raiz, 'node_modules', '.cache', 'paila-run', `huellas-worker-${process.pid}.mjs`)
  await build({ entryPoints: [path.join(raiz, 'packages/core/huellasworker.ts')], outfile: script, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'warning', plugins: [externos] })
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(script, { force: true }) })

/** La huella del tema `id` con un poco de ruido (otra calidad del mismo audio). */
function copia(id: number) {
  const r = azar(id * 31)
  return encodeFingerprint(huellas[id].map((v) => (r() % 100 < 30 ? (v ^ (1 << (r() % 32))) >>> 0 : v)))
}

describe('la Bandeja compara por la huella en un hilo aparte', () => {
  it('da lo mismo que en el proceso principal, con varios pedidos seguidos y un solo hilo', async () => {
    const hilo = new HuellasHilo(script, path.join(dir, 'paila.db'))
    const pedidos = [5, 12, 17].map((id) => ({ id, print: copia(id), opts: { duration: 125, prefer: [3] } }))
    const enHilo = await Promise.all(pedidos.map((p) => hilo.buscar(p.print, p.opts)))
    for (const [i, p] of pedidos.entries()) {
      expect(enHilo[i]).toEqual(await matchByPrint(db, p.print, p.opts))
      expect(enHilo[i][0]).toMatchObject({ fileId: p.id, kind: 'mismo' })
    }
    expect(hilo.abierto).toBe(true) // queda abierto para el próximo archivo (el índice ya está armado)
    hilo.cerrar()
    expect(hilo.abierto).toBe(false)
  })

  it('si se cierra con pedidos en camino, esos fallan (quien pidió compara acá) y el próximo abre otro hilo', async () => {
    const hilo = new HuellasHilo(script, path.join(dir, 'paila.db'))
    const enCamino = hilo.buscar(copia(5), { duration: 125 })
    hilo.cerrar()
    await expect(enCamino).rejects.toThrow()
    expect((await hilo.buscar(copia(8), { duration: 125 }))[0]).toMatchObject({ fileId: 8, kind: 'mismo' })
    hilo.cerrar()
  })

  it('si el hilo no arranca, el pedido falla y la Bandeja compara acá, como antes', async () => {
    const hilo = new HuellasHilo(path.join(dir, 'no-existe.mjs'), path.join(dir, 'paila.db'))
    await expect(hilo.buscar(copia(5), {})).rejects.toBeTruthy()
    expect(leer('apps/paila/electron/ipc/inbox.ts')).toMatch(/inbox\.porHuella = \(p, o\) => huellas\.buscar\(p, o\)\.catch\(\(\) => matchByPrint\(lib\.db, p, o\)\)/)
  })

  it('la Bandeja y «Traer una lista» usan el hilo; el hilo se arma con la app', () => {
    expect(leer('packages/core/inbox.ts')).toMatch(/await this\.porHuella\(cp,/)
    expect(leer('packages/core/inbox.ts')).not.toMatch(/await matchByPrint\(/)
    expect(leer('apps/paila/electron/ipc/imports.ts')).toMatch(/c\.inbox\.porHuella\(/)
    expect(leer('apps/paila/electron.vite.config.ts')).toMatch(/'huellas-worker': resolve\('\.\.\/\.\.\/packages\/core\/huellasworker\.ts'\)/)
  })
})
