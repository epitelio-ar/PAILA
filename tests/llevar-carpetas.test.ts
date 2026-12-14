// Tests de «Toda tu música» con carpetas por artista y disco (core/llevar-carpetas.ts y el pendrive de core/export.ts): rutas
// armadas como en Organizar, nombres raros, sin disco, compilados, repetidos y la vista previa con carpetas de ejemplo.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { DEFAULT_EXPORT, Exporter } from '@paila/core/export'
import { carpetaPendrive, cortar, lugaresLlevar, resumenCarpetas, SUELTOS } from '@paila/core/llevar-carpetas'
import type { TagRow } from '@paila/core/organizer'

let next = 1
const fila = (rel: string, t: Partial<TagRow>): TagRow => ({ id: next++, rootId: 1, rel, ext: 'mp3', kind: 'musica', artist: null, albumArtist: null, title: null, album: null, track: null, year: null, genre: null, ...t })
const ruta = (m: Map<number, { dir: string; base: string }>, r: TagRow) => { const l = m.get(r.id)!; return `${l.dir}/${l.base}` }

describe('dónde va cada tema', () => {
  it('Artista/Disco/«NN - Título»; lo suelto, en Sueltos si el artista tiene discos o directo si no', () => {
    const a1 = fila('Soda/1.mp3', { artist: 'Soda Stereo', album: 'Canción animal', title: 'Un millón de años luz', track: '1/10' })
    const a2 = fila('Soda/2.mp3', { artist: 'Soda Stereo', album: 'Canción animal', title: 'De música ligera', track: '2' })
    const suelto = fila('Bajadas/te.mp3', { artist: 'Soda Stereo', title: 'Té para tres' })
    const single = fila('Bajadas/single.mp3', { artist: 'Soda Stereo', album: 'Zoom (single)', title: 'Zoom', track: '1' })
    const emilia = fila('Bajadas/chico.mp3', { artist: 'Emilia feat. TINI', title: 'Chico' })
    const m = lugaresLlevar([a1, a2, suelto, single, emilia])
    expect(ruta(m, a1)).toBe('Soda Stereo/Canción animal/01 - Un millón de años luz')
    expect(ruta(m, a2)).toBe('Soda Stereo/Canción animal/02 - De música ligera')
    expect(ruta(m, suelto)).toBe(`Soda Stereo/${SUELTOS}/Té para tres`)
    // un tema solo de su disco no arma carpeta de disco (como en Organizar): va con lo suelto, sin número
    expect(ruta(m, single)).toBe(`Soda Stereo/${SUELTOS}/Zoom`)
    // sin discos de ese artista, directo en su carpeta; los invitados no arman otra carpeta
    expect(ruta(m, emilia)).toBe('Emilia/Chico')
  })

  it('compilados: juntos van a "Varios Artistas" con el artista en el nombre; uno suelto va con su artista', () => {
    const va = ['Stayin\' Alive|Bee Gees', 'Funkytown|Lipps Inc.', 'Gloria|Laura Branigan'].map((x, i) => {
      const [title, artist] = x.split('|')
      return fila(`Now 80s/${i + 1}.mp3`, { artist, albumArtist: 'Various Artists', album: 'Now 80s', title, track: String(i + 1) })
    })
    const otro = fila('Mezcla/ymca.mp3', { artist: 'Village People', albumArtist: 'VA', album: 'Party Hits', title: 'YMCA', track: '7' })
    const relleno = [1, 2, 3].map((i) => fila(`Mezcla/r${i}.mp3`, { artist: `Alguien ${i}`, title: `Tema ${i}` }))
    const m = lugaresLlevar([...va, otro, ...relleno])
    expect(ruta(m, va[0])).toBe('Varios Artistas/Now 80s/01 - Bee Gees - Stayin\' Alive')
    expect(ruta(m, va[2])).toBe('Varios Artistas/Now 80s/03 - Laura Branigan - Gloria')
    expect(ruta(m, otro)).toBe('Village People/YMCA')
  })

  it('una sola carpeta aunque los tags escriban distinto el artista o el disco', () => {
    const r = [
      fila('a/1.mp3', { artist: 'El Bordo', album: 'Hermanos', title: 'Uno', track: '1' }),
      fila('a/2.mp3', { artist: 'El Bordo', album: 'Hermanos', title: 'Dos', track: '2' }),
      fila('b/3.mp3', { artist: 'el bordo', album: 'HERMANOS', title: 'Tres', track: '3' }),
    ]
    const m = lugaresLlevar(r)
    expect(new Set(r.map((x) => m.get(x.id)!.dir))).toEqual(new Set(['El Bordo/Hermanos']))
  })

  it('nombres raros: signos prohibidos, dos puntos, nombres reservados, largos y sin tags', () => {
    const r = [
      fila('x/1.mp3', { artist: 'AC/DC', album: 'Live: 1992?', title: 'Thunder*struck', track: '1' }),
      fila('x/2.mp3', { artist: 'AC/DC', album: 'Live: 1992?', title: 'Back in Black', track: '2' }),
      fila('y/1.mp3', { artist: 'Aux', album: 'Vol. 2.', title: 'A', track: '1' }),
      fila('y/2.mp3', { artist: 'Aux', album: 'Vol. 2.', title: 'B', track: '2' }),
      fila('z/1.mp3', { artist: 'Larguísimo', album: 'L'.repeat(90), title: 'Uno', track: '1' }),
      fila('z/2.mp3', { artist: 'Larguísimo', album: 'L'.repeat(90), title: 'Dos', track: '2' }),
      fila('Sin tags/x.wav', { ext: 'wav' }),
    ]
    const m = lugaresLlevar(r)
    expect(ruta(m, r[0])).toBe('AC_DC/Live - 1992/01 - Thunder_struck')
    expect(m.get(r[2].id)!.dir).toBe('Aux_/Vol. 2')
    expect(m.get(r[4].id)!.dir.split('/')[1].length).toBeLessThanOrEqual(60)
    expect(ruta(m, r[6])).toBe('Artista desconocido/x')
    for (const l of m.values()) for (const seg of l.dir.split('/')) expect(seg).not.toMatch(/[<>:"\\|?*]|[ .]$/)
  })

  it('títulos legibles en la pantalla del estéreo: dos puntos, signos de pregunta y comillas', () => {
    const r = [
      fila('q/1.mp3', { artist: 'David Guetta', title: 'Who\'s That Chick?' }),
      fila('q/2.mp3', { artist: 'Bizarrap', title: 'CA7RIEL: Bzrp Music Sessions, Vol. 14' }),
      fila('q/3.mp3', { artist: 'Bonnie Tyler', title: 'Holding Out for a Hero (From "Footloose")' }),
      fila('q/4.mp3', { artist: 'Divididos', title: '¿Qué ves?' }),
      fila('q/5.mp3', { artist: 'La Renga', title: 'Hielasangre / Pasto tomado' }),
      fila('q/6.wav', { artist: 'Emilia', title: 'La_Original.mp3', ext: 'wav' }),
    ]
    const m = lugaresLlevar(r)
    expect(r.map((x) => m.get(x.id)!.base)).toEqual(['Who\'s That Chick', 'CA7RIEL - Bzrp Music Sessions, Vol. 14', 'Holding Out for a Hero (From \'Footloose\')', '¿Qué ves', 'Hielasangre - Pasto tomado', 'La_Original'])
  })

  it('carpetaPendrive deja nombres que aceptan Windows, FAT32 y exFAT', () => {
    expect(carpetaPendrive('  ...Hola: "mundo"?.  ')).toBe('Hola_ _mundo__')
    expect(carpetaPendrive('nul')).toBe('nul_')
    expect(carpetaPendrive('')).toBe('Artista desconocido')
    expect(carpetaPendrive('Café')).toBe('Café') // NFC: como lo escribe Windows
  })

  it('la vista previa: total de carpetas (con las de artista) y ejemplos variados', () => {
    const items = [
      ...Array.from({ length: 300 }, (_, i) => ({ dir: 'Desconocido', name: `t${i}.mp3` })),
      { dir: 'Soda Stereo/Canción animal', name: '01 - A.mp3' }, { dir: 'Soda Stereo/Sueltos', name: 'B.mp3' },
      { dir: 'Varios Artistas/Now 80s', name: '01 - C - D.mp3' }, { dir: 'Emilia', name: 'Chico.mp3' },
    ]
    const r = resumenCarpetas(items, 4)
    expect(r.carpetas).toBe(7) // Desconocido, Soda Stereo y sus dos, Varios Artistas y su disco, Emilia
    expect(r.masDe255).toEqual(['Desconocido'])
    expect(r.ejemplos.map((e) => e.dir)).toEqual(expect.arrayContaining(['Soda Stereo/Canción animal', 'Soda Stereo/Sueltos', 'Varios Artistas/Now 80s']))
    expect(r.ejemplos.length).toBe(4)
    expect(r.ejemplos.find((e) => e.dir === 'Desconocido')?.archivos.length ?? 3).toBeLessThanOrEqual(3)
  })
})

describe('al pendrive con carpetas (de verdad)', () => {
  const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
  let dir: string, lib: Library, ex: Exporter, ids: number[]
  const tone = (name: string, meta: Record<string, string>) => {
    fs.mkdirSync(path.dirname(path.join(dir, 'M', name)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), path.join(dir, 'M', name)])
  }
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-llevar-carpetas-'))
    tone('Soda/02.mp3', { artist: 'Soda Stereo', album: 'Canción animal', title: 'De música ligera', track: '2' })
    tone('Soda/01.mp3', { artist: 'Soda Stereo', album: 'Canción animal', title: 'Un millón de años luz', track: '1' })
    tone('Bajadas/chico.mp3', { artist: 'Emilia', title: 'Chico' })
    tone('Bajadas/chico (copia).mp3', { artist: 'Emilia', title: 'Chico' }) // el mismo tema dos veces: no se pisa
    tone('Cerati/fuerza.flac', { artist: 'Gustavo Cerati', title: 'Fuerza natural' })
    lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
    await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
    await lib.scan()
    ids = (lib.db.prepare('SELECT id FROM files ORDER BY rel_path').all() as { id: number }[]).map((r) => r.id)
    ex = new Exporter(lib.db, (i) => lib.trackPath(i), ffmpeg)
  }, 60_000)
  afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

  it('arma Artista/Disco, ordena como se van a ver, no repite nombres y copia a esas carpetas', async () => {
    const plan = ex.plan('Toda tu música', ids, { ...DEFAULT_EXPORT, dest: path.join(dir, 'USB'), carpetas: true })
    expect(plan.items.map((i) => i.outName)).toEqual([
      'Emilia/Chico (2).mp3', 'Emilia/Chico.mp3', 'Gustavo Cerati/Fuerza natural.aiff',
      'Soda Stereo/Canción animal/01 - Un millón de años luz.mp3', 'Soda Stereo/Canción animal/02 - De música ligera.mp3',
    ])
    // el "(2)" le toca al que viene segundo por su nombre en tu biblioteca: "chico.mp3" antes que "chico (copia).mp3"
    expect(plan.items.find((i) => i.outName === 'Emilia/Chico.mp3')!.rel).toBe('Bajadas/chico.mp3')
    expect(plan.carpetas).toMatchObject({ carpetas: 4, masDe255: [] })
    // para el auto: el FLAC pasa a MP3 320 (un estéreo no lee AIFF); para CDJ, a AIFF como siempre
    const auto = ex.plan('Toda tu música', ids, { ...DEFAULT_EXPORT, dest: path.join(dir, 'USB'), carpetas: true, auto: true })
    expect(auto.items.find((i) => i.rel.endsWith('.flac'))).toMatchObject({ action: 'convert', targetExt: 'mp3', outName: 'Gustavo Cerati/Fuerza natural.mp3' })
    expect(auto.items.find((i) => i.rel.endsWith('.flac'))!.why).toMatch(/auto/)
    expect(auto.items.filter((i) => i.rel.endsWith('.mp3')).every((i) => i.action === 'copy')).toBe(true)
    expect(plan.carpetas!.ejemplos.map((e) => e.dir)).toContain('Soda Stereo/Canción animal')
    // sin carpetas, como siempre: una carpeta numerada
    expect(ex.plan('x', ids, { ...DEFAULT_EXPORT, dest: path.join(dir, 'USB') }).items[0].outName).toMatch(/^001 - /)
    const r = await ex.run(auto)
    expect(r.failed).toEqual([])
    expect(r.converted).toBe(1)
    expect(fs.existsSync(path.join(plan.folder, 'Gustavo Cerati', 'Fuerza natural.mp3'))).toBe(true)
    expect(fs.existsSync(path.join(plan.folder, 'Soda Stereo', 'Canción animal', '01 - Un millón de años luz.mp3'))).toBe(true)
    expect(fs.readdirSync(path.join(plan.folder, 'Emilia')).sort()).toEqual(['Chico (2).mp3', 'Chico.mp3'])
    expect(fs.readFileSync(r.m3u!, 'utf8')).toContain('Soda Stereo/Canción animal/02 - De música ligera.mp3')
    // otra vez: retoma sin rehacer
    expect((await ex.run(auto)).skippedExisting).toBe(5)
  }, 60_000)
})

// Revisión de código del 13/12, m7: cortar a 60 partía un emoji al medio y la carpeta del pendrive salía con un «�»
/** ¿Sin medias letras sueltas (sustitutos sin su par)? */
const entera = (s: string) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)

describe('cortar sin partir letras', () => {
  it('un emoji justo en el borde queda entero o afuera, nunca a la mitad', () => {
    const s = `${'a'.repeat(59)}🎧 resto`
    const c = carpetaPendrive(s)
    expect(c).toBe('a'.repeat(59))
    expect(entera(c)).toBe(true)
    expect(cortar('ab🎧', 3)).toBe('ab')
    expect(cortar('ab🎧', 4)).toBe('ab🎧')
    expect(cortar('abc', 5)).toBe('abc')
    for (let n = 1; n <= 12; n++) expect(entera(cortar('🎧'.repeat(6), n))).toBe(true)
  })
})
