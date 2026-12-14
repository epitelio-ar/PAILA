// Varios géneros por tema (decisión del 13/11): PAILA los escribe con "; " y, al volver a leer el archivo (el escaneo con
// ffprobe, después de aplicar), el principal tiene que seguir siendo el primero en cada formato: MP3 con ID3v2.3 (que guarda
// los valores unidos con "/"), ID3v2.4, FLAC y M4A. Solo archivos sintéticos.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Changes } from '@paila/core/changes'
import { readTags } from '@paila/core/tagio'
import { rawGenreId3v23 } from '@paila/core/tagio-generos'
import { generos, generoPrincipal } from '@paila/shared/generos'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, lib: Library, changes: Changes
const M = (rel: string) => path.join(dir, 'M', rel)
const idOf = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const genreOf = (rel: string) => (lib.db.prepare('SELECT genre FROM files WHERE rel_path = ?').get(rel) as { genre: string | null }).genre
const CASOS: [string, string[]][] = [
  ['v23.mp3', ['-id3v2_version', '3']],
  ['v24.mp3', ['-id3v2_version', '4']],
  ['tema.flac', []],
  ['tema.m4a', ['-c:a', 'aac']],
]

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-generos-'))
  fs.mkdirSync(path.join(dir, 'M'))
  for (const [name, args] of CASOS) {
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', ...args, '-metadata', 'artist=Alguien', '-metadata', 'title=Un tema', M(name)])
  }
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('varios géneros: el principal sigue siendo el primero después de escribir y volver a leer', () => {
  for (const [name] of CASOS) {
    it(name, async () => {
      changes.stage([idOf(name)], 'genre', 'Deep House; Tech House')
      const r = await changes.apply()
      expect(r.failed).toEqual([])
      expect(generos(readTags(M(name)).genre)).toEqual(['Deep House', 'Tech House'])
      // el escaneo vuelve a leer con ffprobe lo que quedó en el archivo
      await lib.scan()
      expect(generoPrincipal(genreOf(name))).toBe('Deep House')
      expect(generos(genreOf(name))).toEqual(['Deep House', 'Tech House'])
    })
  }
})

describe('el género de un ID3v2.3, leído directo del archivo', () => {
  const hacer = (name: string, genre: string) => {
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-id3v2_version', '3', '-metadata', `genre=${genre}`, M(name)])
    return M(name)
  }
  it('"Rap/Hip Hop" queda como está (un género), y con letras que no son latinas también', () => {
    expect(rawGenreId3v23(hacer('r1.mp3', 'Rap/Hip Hop'))).toBe('Rap/Hip Hop')
    expect(readTags(M('r1.mp3')).genre).toBe('Rap/Hip Hop')
    expect(rawGenreId3v23(hacer('r2.mp3', 'Электроника; Techno'))).toBe('Электроника; Techno')
    expect(generos(readTags(M('r2.mp3')).genre)).toEqual(['Электроника', 'Techno'])
  })
  it('un número de género viejo ("(17)") o un archivo que no es ID3v2.3 se deja a la librería', () => {
    expect(rawGenreId3v23(hacer('r3.mp3', '(17)'))).toBeNull()
    expect(readTags(M('r3.mp3')).genre).toBe('Rock')
    expect(rawGenreId3v23(M('tema.flac'))).toBeNull()
  })
})
