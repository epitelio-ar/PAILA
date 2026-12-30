// La grilla a la vista (13/12, el autor: «siento que es medio invisible… poder verla como en Rekordbox»): dónde cae cada línea a
// partir de los tramos guardados (shared/grilla.ts), cuántas se dibujan según el lugar, la onda de cerca (shared/onda-fina.ts),
// el filtro «Sin grilla» y la columna «Grilla» de Tu música, y la grilla que se ve, en el tiempo de PAILA (core/grillaver.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { bpmEn, golpes, lineas, tempoRange } from '@paila/shared/grilla'
import { tempoGrilla } from '../apps/paila/ui/src/tempo'
import { picosDe } from '@paila/shared/onda-fina'
import { PROBLEM_TESTS, SORT_VALUES } from '@paila/shared/trackinfo'
import { libraryStats, queryTracks } from '@paila/shared/tableview'
import type { Track } from '@paila/shared/types'
import { openDb } from '@paila/core/db'
import { DjData } from '@paila/core/djdata'
import { grillaParaVer } from '@paila/core/grillaver'
import { gridCandidates, gridPlan } from '@paila/core/gridrun'

const r3 = (x: number) => Math.round(x * 1000) / 1000

describe('dónde cae cada golpe (golpes)', () => {
  it('un tramo recto: se estira hacia atrás hasta el principio y cuenta los compases desde el primer 1', () => {
    const gs = golpes([{ start: 0.5, bpm: 120, beat: 1 }], 4)
    expect(gs.map((g) => [r3(g.t), g.n, g.compas])).toEqual([[0, 4, -1], [0.5, 1, 0], [1, 2, 0], [1.5, 3, 0], [2, 4, 0], [2.5, 1, 1], [3, 2, 1], [3.5, 3, 1]])
  })

  it('un tramo nuevo de Rekordbox corre el 1 del compás (Battito="3") y el golpe que cae casi encima es del tramo nuevo', () => {
    const gs = golpes([{ start: 0.2, bpm: 120, beat: 1 }, { start: 1.4, bpm: 120, beat: 3 }], 3)
    expect(gs.map((g) => [r3(g.t), g.n])).toEqual([[0.2, 1], [0.7, 2], [1.2, 3], [1.4, 3], [1.9, 4], [2.4, 1], [2.9, 2]])
    expect(gs.filter((g) => g.n === 1).map((g) => g.compas)).toEqual([0, 1])
  })

  it('una grilla variable (compás por compás): cada tramo con su BPM, sin golpes de más entre tramos', () => {
    // dos compases a 100 BPM (0,6 s el golpe) y uno a 120 (0,5 s): como guarda PAILA lo tocado sin metrónomo
    const gs = golpes([{ start: 1, bpm: 100, beat: 1 }, { start: 3.4, bpm: 100, beat: 1 }, { start: 5.8, bpm: 120, beat: 1 }], 7.79)
    const desde1 = gs.filter((g) => g.t >= 1).map((g) => r3(g.t))
    expect(desde1).toEqual([1, 1.6, 2.2, 2.8, 3.4, 4, 4.6, 5.2, 5.8, 6.3, 6.8, 7.3])
    expect(gs.filter((g) => g.n === 1).map((g) => r3(g.t))).toEqual([1, 3.4, 5.8])
    // antes del primer tramo, hacia atrás con su BPM: 0,4 es el golpe 4 del compás anterior
    expect(gs.filter((g) => g.t < 1).map((g) => [r3(g.t), g.n])).toEqual([[0.4, 4]])
  })

  it('sin tramos o sin largo, nada', () => {
    expect(golpes([], 100)).toEqual([])
    expect(golpes([{ start: 0, bpm: 120, beat: 1 }], 0)).toEqual([])
  })
})

describe('qué líneas se dibujan según el lugar (lineas)', () => {
  const tema = golpes([{ start: 0.1, bpm: 120, beat: 1 }], 360) // 6 minutos a 120 BPM: 720 golpes, 180 compases

  it('el tema entero en la barra de abajo (500 px): una línea cada 4 compases, más marcada cada 8', () => {
    const ls = lineas(tema, 0, 360, 500, 5)
    expect(new Set(ls.map((l) => l.fuerza))).toEqual(new Set([2, 3]))
    expect(ls.length).toBe(45)
    expect(ls.filter((l) => l.fuerza === 3).every((l) => l.compas % 8 === 0)).toBe(true)
    // entre línea y línea hay 8 s (4 compases de 2 s), que en 500 px son unos 11 px
    expect(r3(ls[1].t - ls[0].t)).toBe(8)
  })

  it('en grande (1600 px) entra una por compás; de cerca (7 s en 1000 px), todos los golpes', () => {
    expect(Math.min(...lineas(tema, 0, 360, 1600, 5).map((l) => l.fuerza))).toBe(1)
    // en la onda chiquita de la notebook (40 px para 6 minutos) no entra ni una cada 8 compases: no se dibuja ninguna
    expect(lineas(tema, 0, 360, 40, 5)).toEqual([])
    const cerca = lineas(tema, 100, 107, 1000, 4)
    expect(cerca.length).toBe(14)
    expect(cerca.filter((l) => l.fuerza > 0).map((l) => r3(l.t))).toEqual([100.1, 102.1, 104.1, 106.1])
  })
})

describe('el tempo de una grilla que se mueve, a la vista (V21: rock en vivo)', () => {
  // un tema tocado sin metrónomo: un tramo por compás, de 98 a 110 BPM (como guarda PAILA «Puesto» o «Jijiji»)
  const vivo = Array.from({ length: 40 }, (_, i) => ({ start: 0.3 + i * 2.3, bpm: 98 + (i % 13), beat: 1 }))

  it('Escuchando y la ficha dicen entre qué BPM se mueve, igual que la columna BPM (antes: un solo número)', () => {
    expect(tempoGrilla({ bpm: 104.2, variable: true, tramos: vivo })).toBe('99–109 BPM')
    expect(tempoRange(vivo)).toEqual({ lo: 99, hi: 109 })
    // casi no se mueve: el promedio con «≈», como la tabla
    expect(tempoGrilla({ bpm: 124.61, variable: true, tramos: vivo.map((s, i) => ({ ...s, bpm: 124.2 + (i % 3) * 0.4 })) })).toBe('≈124,6 BPM')
    // recta: el número de siempre
    expect(tempoGrilla({ bpm: 128, variable: false, tramos: [{ start: 0.1, bpm: 128, beat: 1 }] })).toBe('128 BPM')
  })

  it('el BPM de ahora es el del compás que suena (antes del primer tramo, el primero)', () => {
    expect(bpmEn(vivo, 0)).toBe(98)
    expect(bpmEn(vivo, 0.3 + 5 * 2.3 + 1)).toBe(103)
    expect(bpmEn(vivo, 1000)).toBe(98 + (39 % 13))
    expect(bpmEn([], 10)).toBeNull()
  })
})

describe('la onda de cerca (picosDe)', () => {
  it('cada golpe de bombo sale en los graves justo en su centésima, y lo agudo solo en el total', () => {
    const sr = 4000, pcm = new Int16Array(sr * 2)
    const golpe = (seg: number, hz: number) => { for (let i = 0; i < 0.03 * sr; i++) pcm[Math.round(seg * sr) + i] = Math.round(20000 * Math.sin((2 * Math.PI * hz * i) / sr)) }
    golpe(0.5, 60); golpe(1.25, 60); golpe(1.7, 1500) // dos bombos y un platillo
    const o = picosDe(pcm, sr)
    expect(o.porSeg).toBe(100)
    expect(o.total.length).toBe(200)
    const fuertes = [...o.graves].map((v, i) => [i, v]).filter(([, v]) => v > 200).map(([i]) => i)
    expect(fuertes[0]).toBeGreaterThanOrEqual(50); expect(fuertes[0]).toBeLessThanOrEqual(51)
    expect(fuertes.some((i) => i >= 125 && i <= 127)).toBe(true)
    expect(o.graves[171]).toBeLessThan(60) // el platillo casi no está en los graves
    expect(o.total[171]).toBeGreaterThan(200)
    expect(o.total[10]).toBe(0) // el silencio
  })
})

const tema = (id: number, extra: Partial<Track> = {}): Track => ({
  id, rootId: 1, rel: `Música/t${id}.mp3`, kind: 'musica', ext: 'mp3', codec: 'mp3', sampleRate: 44100, bits: null, channels: 2, kbps: 320, duration: 200,
  artist: 'A', albumArtist: null, title: `T${id}`, album: null, track: null, year: null, genre: null, size: 10, mtime: 1, error: null, grade: 'A', isLabel: null,
  flags: null, effKbps: null, cutoff: null, lufs: null, bpm: 128, musicKey: null, camelot: null, energy: null, missing: null, tempo: null, grid: null, ...extra,
})

describe('«Sin grilla» y la columna «Grilla» de Tu música', () => {
  const tracks = [tema(1, { grid: 'r' }), tema(2, { grid: 'v' }), tema(3), tema(4, { error: 'no se puede leer' }), tema(5, { duration: 8 }), tema(6, { missing: '2026-12-01' }), tema(7)]

  it('el filtro deja solo los que «Grilla y cues» puede calcular y no tienen (sin dañados, cortos ni desaparecidos)', () => {
    expect(tracks.filter(PROBLEM_TESTS.no_grid).map((t) => t.id)).toEqual([3, 7])
    const vista = queryTracks(tracks, { kind: 'musica', problem: 'no_grid', query: '', plIds: null, sort: { key: 'artist', dir: 1 } })
    expect(vista.map((t) => t.id)).toEqual([3, 7])
    expect(libraryStats(tracks).music.problems.no_grid.count).toBe(2) // el número del Inicio
    // y el botón de ese renglón abre la pantalla de la grilla (llevaba a Programas de DJ, donde ya no está)
    expect(fs.readFileSync('apps/paila/ui/src/ProblemCenter.tsx', 'utf8')).toContain("no_grid: { page: 'grilla'")
  })

  it('ordenar por «Grilla» junta los rectos y los variables; los que faltan van al final (como un BPM vacío)', () => {
    const orden = (dir: 1 | -1) => queryTracks(tracks.slice(0, 3), { kind: 'todo', problem: null, query: '', plIds: null, sort: { key: 'grid', dir } }).map((t) => t.id)
    expect([orden(1), orden(-1)]).toEqual([[1, 2, 3], [2, 1, 3]])
    expect([SORT_VALUES.grid(tracks[2]), SORT_VALUES.grid(tracks[0]), SORT_VALUES.grid(tracks[1])]).toEqual([0, 1, 2])
  })
})

describe('la grilla que se ve, en el tiempo de PAILA (grillaParaVer)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-grilla-ver-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('la de Rekordbox y sus cues se corren el desfase del MP3; los de PAILA no; y el número de «Sin grilla» es el de la pasada', () => {
    const db = openDb(path.join(dir, 'paila.db'))
    try {
      db.exec("INSERT INTO volumes (serial, label, last_mount) VALUES ('A', 'SSD', 'D:\\'); INSERT INTO roots (volume_id, rel_path, added_at) VALUES (1, 'Música', 'x')")
      const add = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration) VALUES (?, 1, ?, 1, 1, ?, 'mp3', 240)")
      add.run(1, 'de rekordbox.mp3', 'musica'); add.run(2, 'de paila.mp3', 'musica'); add.run(3, 'sin grilla.mp3', 'musica'); add.run(4, 'para revisar.mp3', 'revisar')
      const grid = db.prepare("INSERT INTO dj_grid (file_id, method, bpm, segments, variable, made_at) VALUES (?, ?, ?, ?, ?, '2026-10-24T12:00:00Z')")
      grid.run(1, 'rekordbox', 128, JSON.stringify([{ start: 0.5, bpm: 128, beat: 1 }]), 0)
      grid.run(2, 'beatthis', 101.5, JSON.stringify([{ start: 0.3, bpm: 100, beat: 1 }, { start: 2.7, bpm: 103, beat: 1 }]), 1)
      const cue = db.prepare("INSERT INTO dj_cues (file_id, source, kind, num, start, end_at, name, color) VALUES (?, ?, 'memory', -1, ?, NULL, ?, ?)")
      cue.run(1, 'rekordbox', 30.025, 'Drop', null); cue.run(2, 'paila', 15, 'Intro', '#28E214')
      const dj = new DjData(db, () => null)
      dj.rbShift = () => 0.025 // como un MP3 hecho por ffmpeg: Rekordbox lo cuenta 25 ms más tarde
      const rb = grillaParaVer(db, dj, 1)
      expect(rb.grilla).toMatchObject({ metodo: 'rekordbox', variable: false, bpm: 128, hecha: '2026-10-24T12:00:00Z' })
      expect(r3(rb.grilla!.tramos[0].start)).toBe(0.475)
      expect(rb.cues.map((c) => [r3(c.t), c.nombre, c.color])).toEqual([[30, 'Drop', null]])
      const pa = grillaParaVer(db, dj, 2)
      expect(pa.grilla).toMatchObject({ metodo: 'beatthis', variable: true })
      expect(pa.grilla!.tramos.map((s) => s.start)).toEqual([0.3, 2.7])
      expect(pa.cues.map((c) => c.t)).toEqual([15])
      expect(grillaParaVer(db, dj, 3)).toEqual({ grilla: null, cues: [] })
      // uno de menos de 20 segundos no entra en ninguna tanda: se dice, en vez de ofrecer calcularla (quedaba en «Calculando…»)
      db.prepare('UPDATE files SET duration = 15 WHERE id = 3').run()
      expect(gridCandidates(db, [3])).toEqual([])
      expect(grillaParaVer(db, dj, 3)).toEqual({ grilla: null, cues: [], corto: true })
      db.prepare('UPDATE files SET duration = 200 WHERE id = 3').run()
      // «Analizar las que faltan» pide los de la colección Música: los mismos que cuenta «Sin grilla» (el de Para revisar no)
      expect(gridPlan(db, dj, [1, 2, 3], 'gpu').todo).toEqual([3])
    } finally { db.close() }
  })
})
