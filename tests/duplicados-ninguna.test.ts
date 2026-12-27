// Duplicados: «Borrar las dos» (el autor, 10/12: «si no quiero ninguna de las dos versiones que hago? las quiero borrar»).
// Todas las copias de un grupo van a la papelera, sin ninguna que se quede, y el grupo lo recuerda al volver a la pantalla.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { proponerPapelera } from '@paila/core/propuestas'
import { aplicarTodo } from '@paila/core/aplicar'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import type { DupGroup, DupItem } from '@paila/shared/types'
import { TODAS, alElegir } from '../apps/paila/ui/src/duplicadosElegir'
import { duration } from '../apps/paila/ui/src/format'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const it2 = (id: number, ext: string, kbps: number | null, duration: number) => ({ id, ext, kbps, duration, size: 1 }) as DupItem

describe('«Borrar las dos / todas»: qué va a la papelera', () => {
  it('en versiones y en copias, van todas', () => {
    for (const level of ['version', 'exact'] as const) {
      const g = { level, items: [it2(1, 'mp3', 128, 213), it2(2, 'mp3', 128, 382)], keep: 1 } as unknown as DupGroup
      expect(alElegir(g, TODAS)).toEqual([[1, 'todas'], [2, 'todas']]) // y que con eso van las dos, sin sumar: tests/repetidos-dicho.test.ts
    }
  })
})

describe('duraciones (la barra de la escucha y la tabla dicen lo mismo)', () => {
  it('redondea antes de partir en minutos: nunca «3:60»', () => {
    expect(duration(239.6)).toBe('4:00')
    expect(duration(3599.7)).toBe('1:00:00')
    expect(duration(381.95)).toBe('6:22')
    expect(duration(213.2)).toBe('3:33')
  })
})

describe('«Borrar las dos» en la base: se recuerda y al aplicar van las dos', () => {
  let dir: string, lib: Library, trash: Trash, changes: Changes, organizer: Organizer
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ninguna-'))
    const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
    fs.mkdirSync(M('X'), { recursive: true })
    for (const [n, f] of [['air raid', 300], ['urban assault', 500]] as const) execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${f}:duration=1`, M(`X/rollin ${n}.mp3`)])
    lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
    await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
    await lib.scan()
    const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
    changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
    trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
    organizer = new Organizer(lib.db, rootPath)
  }, 60_000)
  afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('las dos versiones, sin ninguna que se quede', async () => {
    const ids = (lib.db.prepare('SELECT id, rel_path AS rel FROM files ORDER BY id').all() as { id: number; rel: string }[])
    const grupo = { level: 'version', label: '', why: '', keep: null, similarity: null, warning: null,
      items: ids.map(({ id, rel }) => ({ id, rel, ext: 'mp3', size: 1, kbps: null, duration: 1, grade: null, kind: 'musica', tagged: true, artist: null, title: null, playlists: [] })) } as DupGroup
    guardarRepetidos(lib.db, [grupo])
    expect(repetidosAlDia(lib.db)!.grupos[0].todas).toBeUndefined()
    proponerPapelera(lib.db, ids.map(({ id }) => ({ id, kept: null })), 'Duplicados', ids.map((x) => x.id))
    const g = repetidosAlDia(lib.db)!.grupos[0]
    expect(g.todas).toBe(true)
    expect(g.propuesto).toBeUndefined()
    const r = await aplicarTodo({ db: lib.db, changes, trash, organizer })
    expect(r.failed ?? []).toEqual([])
    expect((lib.db.prepare('SELECT COUNT(*) AS n FROM files WHERE trashed_at IS NOT NULL').get() as { n: number }).n).toBe(2)
    expect(repetidosAlDia(lib.db)!.grupos).toEqual([])
  })
})
