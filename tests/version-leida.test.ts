// La versión del archivo que se anota con un cambio pendiente es la que PAILA miró de verdad (core/changes-meta.ts `versionLeida`).
// Pasó con tests/tapas-volumen.test.ts con la PC cargada (08/12): otro programa escribía el volumen parejo, PAILA leía lo nuevo y
// proponía arreglarlo, pero anotaba la versión del último escaneo, y al aplicar rechazaba su propia propuesta como "el archivo cambió"
// en cuanto pasaban más de 2 s. Acá la demora se simula corriendo la fecha del archivo, sin esperar: falla sin el arreglo.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Changes } from '@paila/core/changes'
import { readReplayGain, readTags, writeTags } from '@paila/core/tagio'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, lib: Library, ch: Changes, id: number, file: string
const gain = (tg: number) => JSON.stringify({ tg, tp: 0.5, ag: null, ap: null })
/** Lo que haría otro programa: escribe el archivo, y su fecha queda `seg` segundos más adelante (como si hubiera tardado). */
const deAfuera = (tags: Parameters<typeof writeTags>[1], seg: number) => {
  writeTags(file, tags)
  const t = Date.now() / 1000 + seg
  fs.utimesSync(file, t, t)
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-version-'))
  file = path.join(dir, 'M', 'Sumo', 'Uno.mp3')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-metadata', 'artist=Sumo', '-metadata', 'title=Uno', file])
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  id = lib.tracks()[0][0] as number
  ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'datos', 'resguardo'))
}, 60_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('la versión anotada es la que PAILA miró', () => {
  it('otro programa escribió el volumen después del escaneo: lo propuesto sobre lo nuevo se aplica', async () => {
    deAfuera({ replaygain: gain(-3.1) }, 10)
    ch.stage([id], 'replaygain', gain(8))
    expect(ch.list()[0]).toMatchObject({ before: '-3,1 dB' }) // leyó lo de ahora
    const r = await ch.apply()
    expect(r.failed).toEqual([])
    expect(JSON.parse(readReplayGain(file)!)).toMatchObject({ tg: 8 })
  })

  it('si el archivo cambia después de proponer, se sigue rechazando (no se pisa lo de afuera)', async () => {
    ch.stage([id], 'replaygain', gain(5))
    deAfuera({ replaygain: gain(-1) }, 20)
    const r = await ch.apply()
    expect(r.failed.map((f) => f.error)).toEqual([expect.stringMatching(/cambió/)])
    expect(JSON.parse(readReplayGain(file)!)).toMatchObject({ tg: -1 })
    ch.discard()
  })

  it('lo que sale de la base (el título del escaneo) sigue cuidado: si otro lo cambió después, no se escribe', async () => {
    deAfuera({ title: 'Uno (otro programa)' }, 30)
    ch.stage([id], 'title', 'Uno!') // propuesto sobre el título viejo de la base
    const r = await ch.apply()
    expect(r.failed.map((f) => f.error)).toEqual([expect.stringMatching(/cambió/)])
    expect(readTags(file).title).toBe('Uno (otro programa)')
    ch.discard()
  })
})
