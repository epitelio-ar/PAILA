// «Revisar ahora» de los FLAC (electron/flac-noche.ts, V24e) con PAILA ocupada o a batería: la tanda no arranca y el aviso del final
// tiene que decir por qué, no «0 FLAC revisados, todos sanos» (pasó en la prueba en la PC del 14/12: se apretó mientras PAILA
// analizaba los temas recién escaneados y el cartel decía que estaba todo sano sin haber mirado nada).
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const power = Object.assign(new EventEmitter(), { battery: false, idle: 0, isOnBatteryPower() { return this.battery }, getSystemIdleTime() { return this.idle } })
vi.mock('electron', () => ({ powerMonitor: power }))
const canales = vi.hoisted(() => new Map<string, (...a: unknown[]) => unknown>())
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (c: string, fn: (...a: unknown[]) => unknown) => { canales.set(c, fn) } }))

const { openDb } = await import('@paila/core/db')
const { Jobs } = await import('@paila/core/jobs')
const { vigilarFlacDeNoche, finDeLaRevision } = await import('../apps/paila/electron/flac-noche')

type Db = ReturnType<typeof openDb>
let dir: string
let db: Db

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-flac-noche-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (1, 1, 'a.flac', 10, 1, 'musica', 'flac', 'A', 'B')").run()
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

/** Aprieta «Revisar ahora» y espera a que termine la tanda; devuelve el aviso del final. */
async function revisarAhora(o: { escaneando?: boolean; ocupada?: boolean }) {
  canales.clear()
  const jobs = new Jobs(() => {})
  const lib = { db, roots: () => [{ id: 1, available: true }], status: { running: !!o.escaneando }, trackPath: () => null }
  vigilarFlacDeNoche({ lib: lib as never, jobs, ffmpeg: 'ffmpeg', ocupada: () => !!o.ocupada, puede: () => true })
  await canales.get('flacNoche:ahora')!()
  for (let i = 0; i < 100 && jobs.isRunning('flac'); i++) await new Promise((r) => setTimeout(r, 10))
  return jobs.list().find((j) => j.kind === 'flac')!.summary
}

describe('«Revisar ahora» cuando no se puede', () => {
  it('con PAILA escaneando o analizando: dice que está ocupada, no «todos sanos»', async () => {
    const s = await revisarAhora({ escaneando: true })
    expect(s).toMatch(/ocupada/)
    expect(s).not.toMatch(/sanos/)
  })
  it('con PAILA cambiando archivos (u otro trabajo pesado): lo mismo', async () => {
    expect(await revisarAhora({ ocupada: true })).toMatch(/ocupada/)
  })
  it('a batería: dice que la enchufes', async () => {
    power.battery = true
    try { expect(await revisarAhora({})).toMatch(/batería/) } finally { power.battery = false }
  })
  it('libre: revisa y el aviso es el de siempre', async () => {
    expect(await revisarAhora({})).toMatch(/1 FLAC revisado, todos sanos/)
  })
})

describe('el aviso del final', () => {
  it('sin motivo, el de siempre; con algo revisado y frenado por otra cosa, lo suma al final', () => {
    expect(finDeLaRevision(3, 0, null)).toMatch(/3 FLAC revisados, todos sanos$/)
    expect(finDeLaRevision(3, 1, null)).toMatch(/1 dañado/)
    expect(finDeLaRevision(3, 0, 'ocupada')).toMatch(/todos sanos \(se frenó porque PAILA se puso a hacer otra cosa\)$/)
    expect(finDeLaRevision(0, 0, 'bateria')).toMatch(/batería/)
  })
})
