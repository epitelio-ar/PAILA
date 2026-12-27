// Una copia mejor que es OTRA MEZCLA (la tuya mono y la otra estéreo, o al revés) no se ofrece como mejor: queda para que decida la
// persona, con el motivo (core/identidad/mezcla.ts). Y lo contrario: un «estéreo» con los dos canales iguales es la misma mezcla que un
// mono, y ahí sí puede ser mejor. Con audio generado y el análisis de verdad, en la Bandeja y en las playlists. Nada suena.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow } from '@paila/core/inboxflow'
import { Improver } from '@paila/core/improve'
import { PlaylistOps } from '@paila/core/playlistops'
import { Playlists } from '@paila/core/playlists'
import { describeCandidate, type Replacer } from '@paila/core/replace'
import { otraMezcla, canalesDe } from '@paila/core/identidad/mezcla'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'
import { idDe } from './fixtures/temas'
import { temaConMezcla as tema } from './fixtures/mezclas'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
let dir = '', lib: Library, flow: InboxFlow
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/')), B = (rel: string) => path.join(dir, 'Bandeja', rel)
const MALO = ['-b:a', '64k'], BUENO = ['-sample_fmt', 's16']

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mezcla-'))
  tema(M('Uno.mp3'), 220, 'mono', MALO, 'Uno'); tema(M('Dos.mp3'), 294, 'estereo', MALO, 'Dos')
  tema(M('Tres/mono.mp3'), 196, 'mono', MALO, 'Tres'); tema(M('Tres/estereo.flac'), 196, 'estereo', BUENO, 'Tres')
  tema(M('Cuatro/mono.mp3'), 165, 'mono', MALO, 'Cuatro'); tema(M('Cuatro/falso.flac'), 165, 'falso', BUENO, 'Cuatro')
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }]); await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  const wanted = new Wanted(lib.db), raiz = (id: number) => lib.roots().find((r) => r.id === id && r.available)?.path ?? null
  flow = new InboxFlow(lib.db, new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted, raiz), wanted, {} as Replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
}, 240_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('en la Bandeja', () => {
  const llega = async (name: string, nota: number, mezcla: Parameters<typeof tema>[2], title: string) => { tema(B(name), nota, mezcla, BUENO, title); const r = await flow.evaluate(B(name)); return { ...r, mezcla: r.check?.mezcla } }
  it('la tuya es mono en MP3 y llega la estéreo en FLAC: para mirar, con el motivo en los dos idiomas, y no se propone reemplazar', async () => {
    const r = await llega('uno estéreo.flac', 220, 'estereo', 'Uno')
    expect(r).toMatchObject({ decision: 'mirar', mezcla: 'mono-estereo' })
    expect(r.idiomas!.es.why).toContain('el tuyo mide mono y el nuevo, estéreo')
    expect(r.idiomas!.en.why).toContain('yours measures mono and the new one, stereo')
    expect(flow.plan(path.join(dir, 'Bandeja')).replace).toEqual([])
    expect(flow.plan(path.join(dir, 'Bandeja')).reject).toEqual([])
  }, 60_000)
  it('la tuya es estéreo y llega una mono en FLAC: para mirar', async () => {
    expect(await llega('dos mono.flac', 294, 'mono', 'Dos')).toMatchObject({ decision: 'mirar', mezcla: 'estereo-mono' })
  }, 60_000)
  it('la misma mezcla en mejor calidad sigue siendo mejor: mono con mono, mono con dos canales iguales, estéreo con estéreo', async () => {
    expect(await llega('uno mono.flac', 220, 'mono', 'Uno')).toMatchObject({ decision: 'reemplazar', mezcla: null })
    expect(await llega('uno falso.flac', 220, 'falso', 'Uno')).toMatchObject({ decision: 'reemplazar', mezcla: null })
    expect(await llega('dos estéreo.flac', 294, 'estereo', 'Dos')).toMatchObject({ decision: 'reemplazar', mezcla: null })
  }, 120_000)
  it('si lo tuyo cambió después del análisis, no se afirma nada', () => {
    expect(otraMezcla(canalesDe(2, null), canalesDe(1, 1))).toBeNull()
    expect(otraMezcla(canalesDe(1, null), canalesDe(2, null))).toBeNull()
  })
})

describe('en las playlists', () => {
  it('mejorar no cambia la mono por la estéreo; sí por la de dos canales iguales', () => {
    const pl = new Playlists(lib.db, (i) => lib.trackPath(i)), l = pl.create('Fiesta'), malas = ['Tres/mono.mp3', 'Cuatro/mono.mp3'].map((r) => idDe(lib, r))
    pl.addTracks(l, malas)
    expect(new Improver(lib.db).propose(l, malas).map((p) => [p.current.id, p.better?.id ?? null]).filter(([, b]) => b)).toEqual([[malas[1], idDe(lib, 'Cuatro/falso.flac')]])
  })
  it('limpiar no da por repetidas la mono y la estéreo; sí la mono y la de dos canales iguales', () => {
    const pl = new Playlists(lib.db, (i) => lib.trackPath(i)), l = pl.create('Limpia')
    pl.addTracks(l, ['Tres/mono.mp3', 'Tres/estereo.flac', 'Cuatro/mono.mp3', 'Cuatro/falso.flac'].map((r) => idDe(lib, r)))
    expect(JSON.stringify(new PlaylistOps(lib.db, pl).previewClean(l))).not.toContain('Tres')
    expect(JSON.stringify(new PlaylistOps(lib.db, pl).previewClean(l))).toContain('Cuatro')
  })
})
