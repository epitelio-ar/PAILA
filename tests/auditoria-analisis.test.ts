// Auditoría del análisis del 15/12 (encargo del autor: «no puede fallar»; scripts/auditoria-analisis.ts y
// docs/pruebas/2026-12-15-auditoria-analisis.md). Un test por cada clase de error que encontró la tanda de casos armados:
// 1. Los MP3 VBR y los OGG se juzgaban por el promedio de kbps (un V0 salía C o D).
// 2. Mejorar calidad le decía «suena como un MP3» a un sin pérdida con nota B.
// 3. Lo que PAILA misma pasa a FLAC quedaba con la marca de ffmpeg, que la nota lee como rastro de una descarga.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { kbpsDichos, type RawAnalysis } from '@paila/core/analysis/analyze'
import { grade, type GradeInput } from '@paila/core/analysis/grade'
import { conversionPropia, cluesFor, readClues } from '@paila/core/analysis/clues'
import { openDb, type Db } from '@paila/core/db'
import { MIGRATIONS } from '@paila/core/migrations'
import { QUALITY_VERSION } from '@paila/core/reanalysis'
import { fraseCalidad } from '@paila/shared/frases-calidad'

const raw = (cutoff: Partial<RawAnalysis['cutoff']>, more: Partial<RawAnalysis> = {}): RawAnalysis => ({
  cutoff: { cutoff: 22050, drop: 0, cdEdgeDrop: null, frames: 500, spectrum: [], ...cutoff }, hires: null, effBits: null, flicker: null,
  lufs: -12, lra: 6, truePeak: -1, samplePeak: -1, clipEvents: 0, stereoCorr: 0.8, sideRatio: 0.1, decodeErrors: 0, meta: {}, mp3: null, dj: null,
  prints: { audioMd5: null, chromaprint: null, size: null, mtime: null }, ms: 1, ...more,
})
const mp3 = (kbps: number): GradeInput => ({ codec: 'mp3', ext: 'mp3', lossless: false, kbps, sampleRate: 44100, bits: null, channels: 2 })
const ogg = (kbps: number): GradeInput => ({ codec: 'vorbis', ext: 'ogg', lossless: false, kbps, sampleRate: 44100, bits: null, channels: 2 })
const flac: GradeInput = { codec: 'flac', ext: 'flac', lossless: true, kbps: 900, sampleRate: 44100, bits: 16, channels: 2 }
const VBR = { encoder: 'LAME3.100', vbrMethod: 'VBR' as const, lowpassHz: 19500 }
const CBR = { encoder: 'LAME3.100', vbrMethod: 'CBR' as const, lowpassHz: 17000 }

describe('MP3 VBR y OGG: la calidad no es el promedio de kbps', () => {
  // medidos en la auditoría: un V0 de un tema armado promedia 246 kbps y llega hasta arriba; un V2, 181 kbps y corta en 18,9 kHz
  it('un V0 que promedia 246 kbps y llega hasta arriba es B (antes C)', () => {
    const v = grade(mp3(246), raw({ cutoff: 22050 }, { mp3: VBR }))
    expect([v.grade, v.effKbps]).toEqual(['B', 320])
    expect(v.why.join(' ')).toMatch(/calidad variable \(VBR\)/)
  })
  it('un V0 de un tema tranquilo que promedia 155 kbps también es B (antes D)', () => {
    expect(grade(mp3(155), raw({ cutoff: 19600, drop: 60, sharp: 40, fall: 70 }, { mp3: VBR })).grade).toBe('B')
  })
  it('un V2 que promedia 181 kbps es C, como un 192 (antes D)', () => {
    const v = grade(mp3(181), raw({ cutoff: 18949, drop: 60, sharp: 40, fall: 70 }, { mp3: { ...VBR, lowpassHz: 18600 } }))
    expect([v.grade, v.effKbps]).toEqual(['C', 192])
  })
  it('un V0 hecho de un MP3 de 128 sigue siendo D: el corte lo delata (recodificado)', () => {
    const v = grade(mp3(170), raw({ cutoff: 16800, drop: 60, sharp: 40, fall: 70 }, { mp3: VBR }))
    expect(v.grade).toBe('D')
    expect(v.flags).toContain('reencoded')
    expect(v.effKbps).toBe(128)
  })
  it('un CBR de 128 no cambia: D por sus kbps', () => {
    expect(grade(mp3(128), raw({ cutoff: 16850, drop: 60, sharp: 40, fall: 70 }, { mp3: CBR })).grade).toBe('D')
  })
  it('un CBR de 192 que llega hasta arriba sigue siendo C: los kbps de un CBR sí son la calidad', () => {
    expect(grade(mp3(192), raw({ cutoff: 22050 }, { mp3: { ...CBR, lowpassHz: 19000 } })).grade).toBe('C')
  })
  it('un OGG q6 (192 kbps de promedio) que llega hasta arriba es B (antes C)', () => {
    expect(grade(ogg(192), raw({ cutoff: 22050 })).grade).toBe('B')
  })
  // Desde la 1.1.15 los kbps de un OGG en la lista son el promedio medido (core/tasa.ts), no los que el archivo dice (los que se le
  // pidieron al codificador). La nota sigue comparando lo que DICE con cómo suena: no cambia por eso.
  it('un OGG q6 hecho de un MP3 de 128 (dice 192, promedia 121, corta en 16 kHz): la misma nota con el promedio medido que con lo dicho', () => {
    const corte = { cutoff: 16000, drop: 60, sharp: 40, fall: 70 }
    const antes = grade(ogg(192), raw(corte)), ahora = grade(ogg(121), raw(corte, { dice: 192 }))
    expect(antes.flags).toContain('upscaled')
    expect([ahora.grade, ahora.effKbps, ahora.flags, ahora.why]).toEqual([antes.grade, antes.effKbps, antes.flags, antes.why])
    // si el archivo no dice nada, vale el promedio (como siempre que faltó ese dato)
    expect(grade(ogg(121), raw(corte)).flags).not.toContain('upscaled')
  })
  it('un OGG q5 que llega hasta arriba: B con lo dicho (160) y con el promedio medido (95); la frase habla del promedio de verdad', () => {
    const antes = grade(ogg(160), raw({ cutoff: 22050 })), ahora = grade(ogg(95), raw({ cutoff: 22050 }, { dice: 160 }))
    expect([ahora.grade, ahora.effKbps]).toEqual([antes.grade, antes.effKbps])
    expect(ahora.grade).toBe('B')
    expect(ahora.why.join(' ')).toMatch(/los 95 kbps son un promedio/)
  })
  it('un MP3 no mira ese dato: sus kbps son los de la lista', () => {
    expect(grade(mp3(128), raw({ cutoff: 16850, drop: 60, sharp: 40, fall: 70 }, { mp3: CBR, dice: 320 })).effKbps).toBe(128)
  })
  it('lo que el archivo dice se lee del encabezado de ffmpeg: la primera pista de sonido de la entrada, no la salida', () => {
    const cab = (pista: string) => `Input #0, ogg, from 'tema.ogg':\n  Duration: 00:00:30.00, start: 0.000000, bitrate: 96 kb/s\n  Stream #0:0: ${pista}\n      Metadata:\n        encoder         : Lavc\nStream mapping:\n  Stream #0:0 -> #0:0 (vorbis (native) -> pcm_f32le (native))\nOutput #0, f32le, to 'pipe:1':\n  Stream #0:0: Audio: pcm_f32le, 44100 Hz, stereo, flt, 2822 kb/s\n`
    expect(kbpsDichos(cab('Audio: vorbis, 44100 Hz, stereo, fltp, 160 kb/s'))).toBe(160)
    expect(kbpsDichos(cab('Audio: vorbis, 44100 Hz, stereo, fltp'))).toBeNull()
    expect(kbpsDichos(`Input #0, matroska,webm, from 'a.mka':\n  Duration: 00:00:30.00, start: 0.000000, bitrate: 900 kb/s\n  Stream #0:0: Video: mjpeg, yuvj420p, 600x600, 90k tbr (attached pic)\n  Stream #0:1(eng): Audio: vorbis, 48000 Hz, stereo, fltp, 192 kb/s (default)\nOutput #0, f32le, to 'pipe:1':\n`)).toBe(192)
    expect(kbpsDichos('')).toBeNull()
  })
  it('un OGG de 64 kbps que corta en 14,5 kHz sigue siendo F', () => {
    expect(grade(ogg(64), raw({ cutoff: 14500, drop: 50, sharp: 30, fall: 60 })).grade).toBe('F')
  })
})

describe('una nota buena nunca dice «suena como un MP3»', () => {
  it('FLAC B que corta en 19,5 kHz (puede venir de un MP3) y guarda 256 de calidad real', () => {
    const f = fraseCalidad({ ext: 'flac', effKbps: 256, grade: 'B', reasons: ['puede_mp3'] })
    expect(f).toMatch(/puede venir de uno/)
    expect(f).not.toMatch(/Suena como un MP3/)
  })
  it('con «cuenta como mala desde B», un FLAC B no dice que suena como un MP3', () => {
    expect(fraseCalidad({ ext: 'flac', effKbps: 320, grade: 'B', reasons: ['nota'] })).not.toMatch(/Suena como un MP3/)
  })
  it('un falso sin pérdida (D o F) sí lo dice', () => {
    expect(fraseCalidad({ ext: 'flac', effKbps: 256, grade: 'D', reasons: ['lossless_falso'] })).toMatch(/Suena como un MP3 de 256/)
    expect(fraseCalidad({ ext: 'flac', effKbps: 128, grade: 'F', reasons: ['nota'] })).toMatch(/Suena como un MP3 de 128/)
  })
})

describe('lo que PAILA convierte no queda como «de una descarga»', () => {
  let dir: string, db: Db
  const tema = (rel: string, codec: string) => Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec) VALUES (1, ?, 1, 0, 'musica', ?, ?)")
    .run(rel, rel.split('.').pop()!, codec).lastInsertRowid)
  const reemplazo = (id: number, viejo: { rel_path: string; codec: string; ext: string }, nuevo: string, batch: string | null = null) =>
    db.prepare('INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at, batch) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, JSON.stringify(viejo), `_PAILA/papelera/r/${viejo.rel_path}`, nuevo, '2026-12-15T00:00:00Z', batch)
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-auditoria-'))
    db = openDb(path.join(dir, 'paila.db'))
    db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'v', 'M'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, '', 'x')")
  })
  afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('Espacio WAV → FLAC (mismo nombre, sin tanda): es de PAILA, y la marca de ffmpeg no cuenta', () => {
    const id = tema('Disco/uno.flac', 'flac')
    reemplazo(id, { rel_path: 'Disco/uno.wav', codec: 'pcm_s16le', ext: 'wav' }, 'Disco/uno.flac')
    expect(conversionPropia(db, id)).toBe(true)
    const c = cluesFor(db, id)
    expect(readClues(c, { encoder: 'Lavf61.1.100' })).toEqual([])
  })
  it('un master con filtro en 20 kHz que PAILA pasó a FLAC queda en B, no en D', () => {
    const id = tema('Disco/master.flac', 'flac')
    reemplazo(id, { rel_path: 'Disco/master.aiff', codec: 'pcm_s16be', ext: 'aiff' }, 'Disco/master.flac')
    const medido = raw({ cutoff: 20726, drop: 38, sharp: 16, fall: 54, step16: 0 }, { meta: { encoder: 'Lavf61.1.100' } })
    expect(grade(flac, medido, cluesFor(db, id)).grade).toBe('B')
    // el mismo archivo bajado de internet con ffmpeg sí es sospechoso
    expect(grade(flac, medido, { names: [{ text: 'master.flac', from: 'archivo' }], year: null }).grade).toBe('D')
  })
  it('lo que trajo la Bandeja (con tanda) o un MP3 pasado a FLAC no son conversiones sin pérdida de PAILA', () => {
    const a = tema('Disco/bajado.flac', 'flac')
    reemplazo(a, { rel_path: 'Disco/bajado.wav', codec: 'pcm_s16le', ext: 'wav' }, 'Disco/bajado.flac', 'bandeja-1')
    expect(conversionPropia(db, a)).toBe(false)
    const b = tema('Disco/de-mp3.flac', 'flac')
    reemplazo(b, { rel_path: 'Disco/de-mp3.ogg', codec: 'vorbis', ext: 'ogg' }, 'Disco/de-mp3.flac')
    expect(conversionPropia(db, b)).toBe(false)
    expect(readClues(cluesFor(db, b), { encoder: 'Lavf61.1.100' }).map((x) => x.kind)).toEqual(['converter'])
  })
  it('un recorte de Silencios (misma extensión) no borra las pistas que ya tenía el archivo', () => {
    const id = tema('Disco/recortado.flac', 'flac')
    reemplazo(id, { rel_path: 'Disco/recortado.flac', codec: 'flac', ext: 'flac' }, 'Disco/recortado.flac')
    expect(conversionPropia(db, id)).toBe(false)
  })
})

describe('la relectura del motor de calidad 6 (migración v69)', () => {
  it('quedan para releer solo los VBR, los OGG y los sin pérdida reemplazados con nota de «comprimido»; los demás pasan a 6', () => {
    expect(QUALITY_VERSION).toBe(6)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-v69-'))
    const db = openDb(path.join(dir, 'paila.db'))
    try {
      db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'v', 'M'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, '', 'x')")
      const filas: [string, string, string | null, string | null][] = [
        ['a.mp3', 'mp3', 'VBR', null], ['b.mp3', 'mp3', 'CBR', null], ['c.ogg', 'vorbis', null, null],
        ['d.flac', 'flac', null, 'cut20,maybe_transcoded'], ['e.flac', 'flac', null, 'maybe_transcoded'], ['f.flac', 'flac', null, null],
      ]
      for (const [rel, codec, vbr, flags] of filas) {
        const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec) VALUES (1, ?, 1, 0, 'musica', ?, ?)").run(rel, rel.split('.')[1], codec).lastInsertRowid)
        db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, vbr_method, flags, quality_v) VALUES (?, 1, 1, 0, 'x', 'B', ?, ?, 5)").run(id, vbr, flags)
      }
      db.prepare("INSERT INTO replacements (file_id, old_row, old_trash_rel, new_rel, created_at) VALUES (4, '{}', 'x', 'd.flac', 'x')").run()
      const v69 = MIGRATIONS[68]
      expect(v69).toMatch(/quality_v = 6/)
      db.exec(v69)
      const q = Object.fromEntries((db.prepare('SELECT f.rel_path AS rel, a.quality_v AS q FROM files f JOIN analysis a ON a.file_id = f.id').all() as { rel: string; q: number }[]).map((r) => [r.rel, r.q]))
      expect(q).toEqual({ 'a.mp3': 5, 'b.mp3': 6, 'c.ogg': 5, 'd.flac': 5, 'e.flac': 6, 'f.flac': 6 })
    } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
