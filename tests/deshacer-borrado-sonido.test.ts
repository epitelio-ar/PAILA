// Un Aplicar con un reemplazo de Sonido adentro cuyo original se vació de la papelera (D229, E192; el caso que el estudio no corrió):
// tags + mover + la copia mejor de la Bandeja en un solo Aplicar, después Vaciar papelera (se va para siempre el MP3 viejo) y Deshacer.
// Lo que tiene que pasar: el tag y el lugar vuelven sobre el archivo NUEVO, el sonido sigue siendo el nuevo, el original no vuelve y se
// dice; cero fallas, y lo que no se reemplazó queda idéntico byte a byte. Con audio generado, como tests/sonido-reemplazos.test.ts.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { History } from '@paila/core/history'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Organizer } from '@paila/core/organizer'
import { Improver } from '@paila/core/improve'
import { Playlists } from '@paila/core/playlists'
import { EmptyDirs } from '@paila/core/emptydirs'
import { aplicarTodo, type AplicarDeps } from '@paila/core/aplicar'
import { aplicarReemplazos, proponerDeLaBandeja } from '@paila/core/sonido-reemplazos'
import { proponerMover } from '@paila/core/propuestas'
import { guardarRegla } from '@paila/core/estado-dejar'
import { purgeTrash, trashUsage } from '@paila/core/purge'
import { pcmHash } from '@paila/core/audiohash'
import { readTags } from '@paila/core/tagio'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import { REGLA, ffmpeg, ffprobe, foto, sin, type Foto } from './deshacer-borrado-base'

const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
const SONG_A = "0.3*sin(2*PI*(220+110*gte(mod(t,4),2))*t)+0.2*sin(2*PI*330*t)*lt(mod(t,3),1.5)+0.1*sin(2*PI*523*t)*gte(mod(t,5),2.5)"
const SONG_B = "0.3*sin(2*PI*(294+98*gte(mod(t,3),1))*t)+0.2*sin(2*PI*370*t)*lt(mod(t,2),1)+0.1*sin(2*PI*440*t)*gte(mod(t,7),3)"

let dir: string, lib: Library, flow: InboxFlow, hist: History, deps: AplicarDeps, changes: Changes, organizer: Organizer, original: Foto
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const B = (rel: string) => path.join(dir, 'Bandeja', ...rel.split('/'))
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
function master(name: string, expr: string) {
  const out = path.join(dir, 'src', `${name}.flac`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-f', 'lavfi', '-i', `aevalsrc='${expr}':s=44100:d=30`, '-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:a=0.08:s=7:r=44100',
    '-filter_complex', 'amix=inputs=2:normalize=0', '-ac', '2', '-sample_fmt', 's16', out)
  return out
}
function derive(src: string, out: string, args: string[], meta: Record<string, string> = {}) {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-i', src, '-map_metadata', '-1', ...args, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), out)
}
const idOf = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const fila = (id: number) => lib.db.prepare('SELECT rel_path AS rel, artist FROM files WHERE id = ?').get(id) as { rel: string; artist: string }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-borrado-sonido-'))
  const A = master('A', SONG_A), Bm = master('B', SONG_B)
  derive(A, M('Rock/uno.mp3'), ['-b:a', '96k'], { artist: 'Los Uno', title: 'Uno', album: 'Disco', date: '1996', track: '1' })
  derive(Bm, M('Rock/dos.mp3'), ['-b:a', '96k'], { artist: 'Los Dos', title: 'Dos', album: 'Disco', date: '1996', track: '2' })
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  guardarRegla(lib.db, REGLA)
  derive(A, B('PAILA - mejorar calidad/Los Uno - Uno.flac'), []) // lo que «bajó NAPIA»: la copia mejor de «uno»
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  const replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  const wanted = new Wanted(lib.db)
  const inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted)
  flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
  for (const f of await inbox.expand([B('')])) await flow.evaluate(f)
  changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  organizer = new Organizer(lib.db, rootPath)
  const carpetas = new EmptyDirs(lib.db, () => lib.roots().map((r) => ({ id: r.id, path: r.path, available: true, rules: [] })))
  hist = new History(lib.db, { changes, trash, organizer, replacer, improver: new Improver(lib.db), carpetas, rootPath })
  deps = { db: lib.db, changes, trash, organizer, reemplazar: (props, avance, cancel) => aplicarReemplazos({ db: lib.db, flow, replacer, wanted, carpeta: () => B('') }, props, avance, cancel) }
  original = foto(M())
}, 300_000)
afterAll(() => {
  lib.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('un Aplicar con tags + mover + la copia mejor de Sonido, y el original del reemplazo vaciado de la papelera', () => {
  let tanda: number, uno: number, sonidoNuevo: string

  it('se aplica todo junto: el tema queda con el artista nuevo, en su carpeta nueva y con el sonido de la copia mejor', async () => {
    uno = idOf('Rock/uno.mp3')
    expect(proponerDeLaBandeja(lib.db, flow, B(''))).toBe(1)
    changes.stage([uno], 'artist', 'Los Unos')
    proponerMover(lib.db, organizer.plan(REGLA, true).moves)
    const r = await lib.ops.run('test', () => aplicarTodo(deps))
    expect(r.failed).toEqual([])
    expect(r.partes).toMatchObject({ tags: 1, mover: 2, reemplazos: 1 })
    tanda = r.tanda!
    // el lugar nuevo lo arma la regla con el artista nuevo; el archivo ya es el FLAC que llegó
    expect(fila(uno).artist).toBe('Los Unos')
    expect(fila(uno).rel).toMatch(/^Biblioteca\/Los Unos\/.*\.flac$/)
    expect(fs.existsSync(M('Rock'))).toBe(false) // quedó vacía y se sacó
    sonidoNuevo = await pcmHash(ffmpeg, M(fila(uno).rel))
    expect(sonidoNuevo).toBe(await pcmHash(ffmpeg, B('usados/Los Uno - Uno.flac')))
    expect(hist.list().find((x) => x.kind === 'aplicar')).toMatchObject({ canUndo: true, undone: false })
  }, 180_000)

  it('se vacía la papelera: el MP3 viejo se borra para siempre, y el Aplicar igual se puede deshacer (dice que 1 archivo no vuelve)', () => {
    const u = trashUsage(lib.db, () => lib.roots())
    expect(u.folders.filter((f) => f.kind === 'reemplazo')).toHaveLength(1)
    expect(purgeTrash(lib.db, () => lib.roots(), u.folders.map((f) => f.key)).failed).toEqual([])
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM replacements WHERE purged_at IS NOT NULL').get()).toEqual({ n: 1 })
    const e = hist.list().find((x) => x.kind === 'aplicar' && x.id === tanda)!
    expect(e).toMatchObject({ canUndo: true, undone: false, whyNot: null, borrados: 1, note: '1 archivo se borró para siempre: ese no vuelve' })
    expect(hist.puntos()).toMatchObject([{ tanda, canUndo: true, borrados: 1 }])
  })

  it('Deshacer: el artista y el lugar vuelven sobre el archivo nuevo, el sonido sigue siendo el nuevo y nada falla', async () => {
    const r = await lib.ops.run('test', () => hist.undo('aplicar', tanda))
    expect(r.failed).toEqual([])
    expect(r.borrados).toBe(1)
    // el tema volvió a su carpeta con su nombre de antes, y sigue siendo el FLAC (el MP3 ya no existe en ningún lado)
    expect(fila(uno)).toEqual({ rel: 'Rock/uno.flac', artist: 'Los Uno' })
    expect(readTags(M('Rock/uno.flac')).artist).toBe('Los Uno')
    expect(await pcmHash(ffmpeg, M('Rock/uno.flac'))).toBe(sonidoNuevo)
    // la carpeta: igual que la original, con «uno.flac» en el lugar de «uno.mp3»; lo demás, idéntico byte a byte y sin carpetas de más
    const final = foto(M())
    expect(sin(final, 'Rock/uno.flac')).toEqual(sin(original, 'Rock/uno.mp3'))
    expect(trashUsage(lib.db, () => lib.roots()).folders.filter((f) => f.kind !== 'respaldo')).toEqual([])
    const e = hist.list().find((x) => x.kind === 'aplicar' && x.id === tanda)!
    expect(e).toMatchObject({ undone: true, canUndo: false, borrados: 1, note: '1 archivo no volvió: se borró para siempre' })
    expect(hist.puntos()).toEqual([])
  }, 180_000)
})
