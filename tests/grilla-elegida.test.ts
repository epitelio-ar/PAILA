// Cuál grilla se ve cuando un tema tiene la de PAILA y la de Rekordbox (E25, 13/12; docs/pruebas/2026-12-13-grilla-mejor.md):
// el juez (core/analysis/gridjuez.ts) mide las dos contra el audio y elige solo si está seguro; la vista (core/grillaver.ts)
// muestra la elegida y por qué; lo que se exporta no cambia. Con audio sintético: un house con bombo en cada golpe.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { envelopes } from '@paila/core/analysis/gridscan'
import { juzgar, onsets, type Oido } from '@paila/core/analysis/gridjuez'
import { shiftGrid, type GridSegment } from '@paila/core/analysis/grid'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DjData } from '@paila/core/djdata'
import { gridPass } from '@paila/core/gridrun'
import { grillaParaVer } from '@paila/core/grillaver'
import { idDe } from './fixtures/temas'

const SR = 22050
const BPM = 125, P = 60 / BPM, T0 = 0.5

/** Un house de `dur` segundos: bombo en cada golpe, hi-hat en el "y". `bombo: false`: solo los hi-hats (sin batería que se distinga). */
function house(dur: number, bombo = true): Float32Array {
  const y = new Float32Array(SR * dur)
  let seed = 11
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1
  for (let i = 0; T0 + i * P < dur - 1; i++) {
    const s = Math.round((T0 + i * P) * SR)
    if (bombo) {
      let fk = 0
      for (let k = 0; k < 0.2 * SR && s + k < y.length; k++) {
        fk += (2 * Math.PI * (50 + 110 * Math.exp(-k / (0.015 * SR)))) / SR
        y[s + k] += (i % 4 === 0 ? 1 : 0.8) * (Math.sin(fk) * Math.exp(-k / (0.06 * SR)) + 0.6 * rnd() * Math.exp(-k / (0.004 * SR)))
      }
    }
    const m = Math.round((T0 + i * P + P / 2) * SR)
    let prev = 0
    for (let k = 0; k < 0.06 * SR && m + k < y.length; k++) { const n = rnd(); y[m + k] += 0.3 * (n - prev) * Math.exp(-k / (0.015 * SR)); prev = n }
  }
  return y
}

const oidoDe = (y: Float32Array): Oido => { const e = envelopes(y, SR); return { golpes: onsets(y, SR), kick: e.kick, fps: e.fps, dur: y.length / SR } }
/** La grilla en el bombo (el golpe arranca en T0), corrida `ms` milisegundos, con el BPM que se quiera. */
const recta = (ms = 0, bpm = BPM): GridSegment[] => [{ start: T0 + ms / 1000, bpm, beat: 1 }]

describe('el juez de las dos grillas', () => {
  const largo = oidoDe(house(150))

  it('la que cae en el contratiempo pierde, para los dos lados', () => {
    const j = juzgar(largo, recta(), recta(P * 500))
    expect([j.elige, j.motivo]).toEqual(['paila', 'contratiempo'])
    expect(j.paila!.compases).toBeGreaterThan(0.8)
    expect(j.suya!.compases).toBeLessThan(0.2)
    expect(juzgar(largo, recta(-P * 500), recta())).toMatchObject({ elige: 'suya', motivo: 'contratiempo' })
  })

  it('si coinciden, no elige (queda la de siempre)', () => {
    expect(juzgar(largo, recta(), recta(2))).toMatchObject({ elige: null, motivo: 'iguales' })
  })

  it('una corrida unas decenas de ms del golpe pierde contra la que va justo', () => {
    for (const ms of [25, 40, 70]) expect(juzgar(largo, recta(), recta(ms))).toMatchObject({ elige: 'paila', motivo: 'corrida' })
    expect(juzgar(largo, recta(30), recta())).toMatchObject({ elige: 'suya', motivo: 'corrida' })
  })

  it('una con el BPM apenas corrido se va del golpe a lo largo del tema y pierde', () => {
    expect(juzgar(largo, recta(), recta(0, 125.3)).elige).toBe('paila')
  })

  it('sin bombo que se distinga, o con un tema corto, no elige', () => {
    expect(juzgar(oidoDe(house(150, false)), recta(), recta(40)).elige).toBeNull()
    expect(juzgar(oidoDe(house(40)), recta(), recta(40))).toMatchObject({ elige: null, motivo: 'dudoso' })
  })
})

describe('la vista y lo que se exporta', () => {
  const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
  let dir: string, lib: Library, dj: DjData
  const rb = (fileId: number, segs: GridSegment[]) => lib.db.prepare(`INSERT INTO dj_grid (file_id, method, bpm, segments, error_ms, variable, made_at) VALUES (?, 'rekordbox', ?, ?, NULL, 0, '2026-10-24')
    ON CONFLICT (file_id, method) DO UPDATE SET segments = excluded.segments`).run(fileId, segs[0].bpm, JSON.stringify(segs))

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-elegida-'))
    for (const n of ['kuduro.flac', 'solo.flac']) {
      fs.mkdirSync(path.join(dir, 'M'), { recursive: true })
      execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=25', path.join(dir, 'M', n)])
    }
    lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
    await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
    await lib.scan()
    dj = new DjData(lib.db, (i) => lib.trackPath(i))
  }, 90_000)
  afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('con la de Rekordbox a contratiempo se ve la de PAILA, con el porqué; al exportar sigue la de Rekordbox', async () => {
    const k = idDe(lib, 'kuduro.flac'), s = idDe(lib, 'solo.flac')
    const suya = shiftGrid(recta(), P / 2)
    rb(k, suya)
    const oido = oidoDe(house(150))
    const pedidos: boolean[] = []
    const res = await gridPass(lib.db, dj, [k, s], (i) => lib.trackPath(i), async (_f, judge) => {
      pedidos.push(judge)
      return { grid: { bpm: BPM, segments: recta(), errorMs: 3, variable: false }, barEnergy: [], cues: [], method: 'beatthis', ms: 1, oido: judge ? oido : undefined }
    }, () => {}, () => false)
    expect(res.done).toBe(2)
    expect(pedidos).toEqual([true, false]) // lo que oye el juez se pide solo para el que tiene grilla de Rekordbox
    const v = grillaParaVer(lib.db, dj, k).grilla!
    expect(v.metodo).toBe('beatthis')
    expect(v.eleccion).toMatchObject({ otra: 'rekordbox', eligio: true, motivo: 'contratiempo' })
    expect(v.eleccion!.usada!).toBeGreaterThan(v.eleccion!.deLaOtra!)
    expect(dj.grid(k)!.method).toBe('rekordbox') // al exportar no se pisa
    expect(dj.grid(k, true)!.method).toBe('rekordbox')
    expect(grillaParaVer(lib.db, dj, s).grilla!.eleccion).toBeUndefined() // una sola grilla: nada que elegir
  })

  it('si la de Rekordbox cambia (se volvió a traer), el veredicto ya no vale: se ve la de siempre y dice que no se compararon', () => {
    const k = idDe(lib, 'kuduro.flac')
    rb(k, recta(1))
    const v = grillaParaVer(lib.db, dj, k).grilla!
    expect(v.metodo).toBe('rekordbox')
    expect(v.eleccion).toMatchObject({ otra: 'beatthis', eligio: false, motivo: 'sin-juicio' })
  })
})
