// Errores de la corrida supervisada del 08/12/2026 (archivos viejos de un pendrive), rearmados con nombres inventados o de
// canciones conocidas: el orden "NN - Título - Artista", los restos de un tag mal cerrado y el disco repetido en el título.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findDuplicates } from '@paila/core/duplicates'
import { Library } from '@paila/core/library'
import { stripEndJunk } from '@paila/core/names'
import { findFfprobe } from '@paila/core/probe'
import { tidy } from '@paila/core/tidy'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string
let lib: Library
const tone = (rel: string, meta: Record<string, string> = {}) => {
  const out = path.join(dir, 'M', ...rel.split('/'))
  fs.mkdirSync(path.dirname(out), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), out])
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pendrive-'))
  // 1) "NN - Título - Artista": un artista ya conocido en la biblioteca decide el orden de toda la carpeta
  tone('Guardados/a.mp3', { artist: 'Los Palmeras', title: 'El Bombón' }); tone('Guardados/b.mp3', { artist: 'Los Palmeras', title: 'La Suavecita' })
  tone('Guardados/c.mp3', { artist: 'Gilda', title: 'Fuiste' }); tone('Guardados/d.mp3', { artist: 'Gilda', title: 'Paisaje' })
  tone('Viejo/01 - Olvídala - Los Palmeras.mp3'); tone('Viejo/02 - No me arrepiento - Gilda.mp3')
  tone('Viejo/03 - Luna de Prueba - El Trío Inventado.mp3'); tone('Viejo/04 - Camino de Barro - Los Nadie.mp3')
  // sin artistas conocidos pero con el mismo nombre atrás en todos
  tone('Repite/01 - Primera - Conjunto Imaginario.mp3'); tone('Repite/02 - Segunda - Conjunto Imaginario.mp3')
  // sin ninguna pista: no se propone
  tone('Dudosa/01 - Rio Marrón - Pedro Nadie.mp3'); tone('Dudosa/02 - Cielo Gris - Ana Ninguna.mp3')
  // la versión entre paréntesis dice cuál es el título: la carpeta queda como "Artista - Título"
  tone('Mix/08 - Cerrone - Supernature.mp3'); tone('Mix/09 - Inner City - Good Life (Club Mix).mp3')
  // 2) restos de un tag mal cerrado
  tone('Clapton/layla.mp3', { artist: 'Eric ClaptonԀ', title: 'Layla䄀' })
  tone('Japon/a.mp3', { artist: '宇多田ヒカル', title: 'First Love' })
  // 3) el disco y el n.º de tema repetidos en el título, con el mismo tema ya guardado
  const album = 'Use Your Illusion I'
  tone('Pen/x.mp3', { artist: "Guns N' Roses", album, track: '1', title: `${album} - 01 - Right Next Door to Hell` })
  tone('GNR/01 - Right Next Door to Hell.mp3', { artist: "Guns N' Roses", album, track: '1', title: 'Right Next Door to Hell' })
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
}, 90_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const get = (r: ReturnType<typeof tidy>, rel: string, f: string) => r.changes.find((c) => c.rel.endsWith(rel) && c.field === f)?.to

describe('corrida supervisada del pendrive: errores que no tienen que volver', () => {
  it('"NN - Título - Artista" se decide por carpeta', () => {
    const r = tidy(lib.db)
    for (const [rel, artist, title] of [
      ['01 - Olvídala - Los Palmeras.mp3', 'Los Palmeras', 'Olvídala'],
      ['03 - Luna de Prueba - El Trío Inventado.mp3', 'El Trío Inventado', 'Luna de Prueba'],
      ['04 - Camino de Barro - Los Nadie.mp3', 'Los Nadie', 'Camino de Barro'],
      ['02 - Segunda - Conjunto Imaginario.mp3', 'Conjunto Imaginario', 'Segunda'],
    ]) {
      expect(get(r, rel, 'artist')).toBe(artist)
      expect(get(r, rel, 'title')).toBe(title)
    }
  })

  it('si no se sabe el orden, no se propone tildado', () => {
    const r = tidy(lib.db)
    const rel = '01 - Rio Marrón - Pedro Nadie.mp3'
    expect(get(r, rel, 'artist')).toBeUndefined()
    expect(get(r, rel, 'title')).toBeUndefined()
    expect(get(r, rel, 'track')).toBe('1')
    expect(r.review.some((x) => x.rel.endsWith(rel) && x.field === 'artist' && !x.staged)).toBe(true)
  })

  it('con la versión del lado del título, se lee como siempre', () => {
    const r = tidy(lib.db)
    expect(get(r, '09 - Inner City - Good Life (Club Mix).mp3', 'artist')).toBe('Inner City')
    expect(get(r, '08 - Cerrone - Supernature.mp3', 'artist')).toBe('Cerrone')
  })

  it('saca los restos de un tag mal cerrado sin tocar nombres en otros alfabetos', () => {
    const r = tidy(lib.db)
    expect(get(r, 'layla.mp3', 'artist')).toBe('Eric Clapton')
    expect(get(r, 'layla.mp3', 'title')).toBe('Layla')
    expect(get(r, 'Japon/a.mp3', 'artist')).toBeUndefined()
    for (const real of ['宇多田ヒカル', '米津玄師', 'Кино', 'KOЯ', 'Sigur Rós', 'BTS 방탄소년단', 'Perfume 中田', 'Ke$ha', 'Sunn O)))', 'alt-J ∆']) expect(stripEndJunk(real)).toBe(real)
  })

  it('el disco y el n.º repetidos salen del título, y el repetido se detecta', async () => {
    expect(get(tidy(lib.db), 'Pen/x.mp3', 'title')).toBe('Right Next Door to Hell')
    const groups = await findDuplicates(lib.db, (id) => lib.trackPath(id))
    expect(groups.some((g) => ['Pen/x.mp3', 'GNR/01 - Right Next Door to Hell.mp3'].every((rel) => g.items.some((i) => i.rel === rel)))).toBe(true)
  })
})
