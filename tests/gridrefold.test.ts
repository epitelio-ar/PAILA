// Las grillas de PAILA ya guardadas, en el rango de BPM del género como la ficha (core/gridrefold.ts), y que todo lo que lee
// la grilla diga lo mismo: lo que se exporta a Rekordbox (AverageBpm y TEMPO), la grilla que toman Traktor, Serato y los demás
// (DjData.grid), y el BPM de respaldo del armado de set. Comparación con Rekordbox del 08/12 (docs/pruebas/grilla-rekordbox-2026-12-08.md).
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Playlists } from '@paila/core/playlists'
import { Rekordbox } from '@paila/core/rekordbox'
import { parseRbXml } from '@paila/core/rbxml'
import { GRID_FOLD_SETTING, refoldGrids, refoldGridsOnce } from '@paila/core/gridrefold'
import { applyBpmStyles, BPM_STYLES_SETTING } from '@paila/core/reanalysis'
import { DEFAULT_STYLES } from '@paila/core/analysis/bpmrange'
import { SetBuilder } from '@paila/core/setbuilder'
import { gridPass } from '@paila/core/gridrun'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string
let lib: Library
let rb: Rekordbox
const id = (n: string) => lib.tracks().find((r) => String(r[2]).endsWith(n))![0] as number
const grid = (fileId: number, method: string, segments: { start: number; bpm: number; beat: number }[]) =>
  lib.db.prepare("INSERT INTO dj_grid (file_id, method, bpm, segments, error_ms, variable, made_at) VALUES (?, ?, ?, ?, 5, ?, '2026-12-01')")
    .run(fileId, method, segments[0].bpm, JSON.stringify(segments), segments.length > 1 ? 1 : 0)
const stored = (fileId: number, method = 'beatthis') => lib.db.prepare('SELECT bpm, segments FROM dj_grid WHERE file_id = ? AND method = ?').get(fileId, method) as { bpm: number; segments: string }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-refold-'))
  for (const rel of ['Rock/rapido.flac', 'Techno/lento.flac', 'Rock/rekordbox.flac', 'Rock/vivo.flac', 'Rock/ficha.flac']) {
    const out = path.join(dir, 'M', ...rel.split('/'))
    fs.mkdirSync(path.dirname(out), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=20', out])
  }
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  rb = new Rekordbox(lib.db, (i) => lib.trackPath(i), new Playlists(lib.db, (i) => lib.trackPath(i)))
  grid(id('rapido.flac'), 'beatthis', [{ start: 0.3, bpm: 200, beat: 1 }]) // Beat This! al doble: la ficha dice 100
  grid(id('lento.flac'), 'beatthis', [{ start: 0.5, bpm: 90, beat: 1 }]) // techno a 90: en su rango (95–190), 180
  grid(id('rekordbox.flac'), 'rekordbox', [{ start: 0.1, bpm: 200, beat: 1 }]) // la de Rekordbox vuelve como vino
  // variable, compases de a 196–204: el rango de la tabla (dj_tempo) también
  grid(id('vivo.flac'), 'beatthis', [{ start: 0, bpm: 196, beat: 1 }, { start: 240 / 196, bpm: 204, beat: 1 }, { start: 240 / 196 + 240 / 204, bpm: 200, beat: 1 }])
  lib.db.prepare("INSERT INTO dj_tempo (file_id, method, lo, hi) VALUES (?, 'beatthis', 196, 204)").run(id('vivo.flac'))
  // la ficha dice 80 y la grilla 160: las dos caben en el rango general (70–180), la grilla va a la octava de la ficha
  grid(id('ficha.flac'), 'beatthis', [{ start: 0.2, bpm: 160, beat: 1 }])
  lib.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, bpm) VALUES (?, 1, 1, 1, '2026-12-01', 80)").run(id('ficha.flac'))
}, 90_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('las grillas guardadas antes del arreglo', () => {
  it('la primera vez quedan en el rango del género, y una sola vez', () => {
    expect(refoldGridsOnce(lib.db)).toBe(4)
    expect(stored(id('ficha.flac')).bpm).toBe(80)
    expect(stored(id('rapido.flac')).bpm).toBe(100)
    expect(stored(id('lento.flac')).bpm).toBe(180)
    expect(stored(id('rekordbox.flac'), 'rekordbox').bpm).toBe(200)
    expect(stored(id('vivo.flac')).bpm).toBe(98)
    expect(lib.db.prepare("SELECT lo, hi FROM dj_tempo WHERE file_id = ? AND method = 'beatthis'").get(id('vivo.flac'))).toEqual({ lo: 98, hi: 102 })
    expect(lib.db.prepare('SELECT value FROM settings WHERE key = ?').get(GRID_FOLD_SETTING)).toBeTruthy()
    expect(refoldGridsOnce(lib.db)).toBe(0)
    expect(refoldGrids(lib.db)).toBe(0) // ya están en el rango: no cambia nada
  })

  it('lo que va a Rekordbox, Traktor, Serato y los demás dice el mismo BPM que la ficha', () => {
    expect(rb.dj.grid(id('rapido.flac'))!.bpm).toBe(100)
    const dest = path.join(dir, 'out.xml')
    rb.export({ scope: 'todo', playlistIds: [], dest })
    const xml = fs.readFileSync(dest, 'utf8')
    const t = parseRbXml(xml).find((x) => x.path.endsWith('rapido.flac'))!
    expect(t.bpm).toBe(100)
    expect(t.grid).toEqual([{ start: 0.3, bpm: 100, beat: 1 }])
    expect(parseRbXml(xml).find((x) => x.path.endsWith('rekordbox.flac'))!.bpm).toBe(200)
  })

  it('cambiar los rangos en Configuración también mueve las grillas', () => {
    // techno desde 80: 180 queda fuera (80–160) y pasa a 90
    const mine = DEFAULT_STYLES.map((s) => ({ name: s.name, words: s.words, min: s.words.includes('techno') ? 80 : s.min }))
    lib.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(BPM_STYLES_SETTING, JSON.stringify(mine))
    applyBpmStyles(lib.db)
    expect(stored(id('lento.flac')).bpm).toBe(90)
    expect(JSON.parse(stored(id('lento.flac')).segments)[0]).toMatchObject({ start: 0.5, bpm: 90, beat: 1 })
  })

  it('el armado de set, sin BPM en la ficha, toma el de la grilla ya en el rango', () => {
    expect(new SetBuilder(lib.db).curve([id('rapido.flac')]).tracks[0].bpm).toBe(100)
  })
})

describe('una grilla nueva (la pasada de la app)', () => {
  it('se guarda en el rango del género aunque Beat This! marque el doble', async () => {
    const f = id('rapido.flac')
    lib.db.prepare("DELETE FROM dj_grid WHERE file_id = ? AND method = 'beatthis'").run(f)
    const res = await gridPass(lib.db, rb.dj, [f], (i) => lib.trackPath(i), async () => ({
      grid: { bpm: 200, segments: [{ start: 1, bpm: 200, beat: 3 }], errorMs: 4, variable: false }, barEnergy: [0.5, 1], cues: [], method: 'beatthis', ms: 1,
    }), () => {}, () => false)
    expect(res.done).toBe(1)
    expect(stored(f)).toEqual({ bpm: 100, segments: JSON.stringify([{ start: 1, bpm: 100, beat: 4 }]) }) // el 3 antes del primer 1: el 4 nuevo
  })
})
