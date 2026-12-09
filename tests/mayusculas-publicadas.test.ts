// Las mayúsculas como se publicó el tema (el autor, 08/12: "TRATANDO DE OLVIDAR de cjs es Tratando de Olvidar según lo
// publicado"): con la regla "oficial", el título va como en Deezer (MusicBrainz reescribe las mayúsculas) y el artista solo si
// Deezer y MusicBrainz coinciden. Un vivo, otra duración o tu diccionario no se tocan. core/mayusculas-publicadas.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { tidy } from '@paila/core/tidy'
import { ArtistDict } from '@paila/core/artistdict'
import { OnlineCache } from '@paila/core/online/http'
import { recKey } from '@paila/core/official-findings'
import { cleanedRows } from '@paila/core/official-run'
import { oficialesParaRevisar } from '@paila/core/tidy-official'
import { rulesOf } from '@paila/shared/tidy-profiles'

let dir: string, db: Db
// [dónde, artista, título, duración]
const temas: [string, string, string, number][] = [
  ['Callejeros/2005 - Rocanroles sin destino/TRATANDO DE OLVIDAR.mp3', 'Callejeros', 'TRATANDO DE OLVIDAR', 179],
  ['La Renga/2010 - Algún Rayo/Poder.flac', 'la renga', 'Poder', 200],
  ['CA7RIEL/McFly.mp3', 'CA7RIEL', 'McFly', 150],
  ['Callejeros/Vivo/Otro Viento Mejor.mp3', 'Callejeros', 'otro viento mejor', 306], // en Deezer solo el de estudio (257 s)
  ['MC Caco/La cajita feliz.mp3', 'MC Caco', 'La cajita feliz', 180], // Deezer y MusicBrainz dicen "Mc Caco": MC va en mayúsculas igual
]
const hit = (source: string, artist: string, title: string, length: number, odd = false) => ({ source, title, length, credit: [{ name: artist, join: '' }], odd })

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mayusculas-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  const ins = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (?, 1, ?, 1000, 1, 'musica', ?, ?, ?, ?)")
  temas.forEach(([rel, a, t, d], i) => ins.run(i + 1, rel, rel.split('.').pop()!, a, t, d))
  const cache = new OnlineCache(db)
  const guardar = (a: string, t: string, deezer: unknown[], mb: unknown[]) => { cache.put('deezer', recKey(a, t), 'ok', deezer); cache.put('musicbrainz', recKey(a, t), 'ok', mb) }
  guardar('Callejeros', 'TRATANDO DE OLVIDAR', [hit('deezer', 'Callejeros', 'Tratando de Olvidar', 178), hit('deezer', 'Callejeros', 'Tratando de Olvidar (En Directo)', 250)],
    [hit('musicbrainz', 'Callejeros', 'Tratando de olvidar', 178.7)])
  guardar('la renga', 'Poder', [hit('deezer', 'La Renga', 'Poder', 201)], [hit('musicbrainz', 'La Renga', 'Poder', 200.5)])
  guardar('CA7RIEL', 'McFly', [hit('deezer', 'Ca7riel', 'McFly', 150)], [hit('musicbrainz', 'CA7RIEL', 'McFly', 150)]) // el sello se equivocó
  guardar('MC Caco', 'La cajita feliz', [hit('deezer', 'Mc Caco', 'La cajita feliz', 180)], [hit('musicbrainz', 'Mc Caco', 'La cajita feliz', 180)])
  guardar('Callejeros', 'otro viento mejor', [hit('deezer', 'Callejeros', 'Otro Viento Mejor', 257)], [])
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const cambio = (r: ReturnType<typeof tidy>, i: number, campo: string) => r.changes.find((c) => c.rel === temas[i][0] && c.field === campo)?.to

describe('las mayúsculas como se publicó', () => {
  const r = () => tidy(db, undefined, () => null, rulesOf('oficial'))

  it('el título va como en Deezer, no como lo reescribe MusicBrainz', () => {
    expect(cambio(r(), 0, 'title')).toBe('Tratando de Olvidar')
  })

  it('el artista cambia solo si Deezer y MusicBrainz lo escriben igual', () => {
    expect(cambio(r(), 1, 'artist')).toBe('La Renga')
    expect(cambio(r(), 2, 'artist')).toBeUndefined() // Deezer "Ca7riel", MusicBrainz "CA7RIEL": queda el tuyo
  })

  it('DJ y MC siguen en mayúsculas aunque el sello los escriba distinto', () => {
    expect(cambio(r(), 4, 'artist')).toBeUndefined()
  })

  it('otra versión del tema (otra duración) no cuenta', () => {
    expect(cambio(r(), 3, 'title')).toBeUndefined()
  })

  it('con tu diccionario, el artista lo decide el diccionario', () => {
    new ArtistDict(db).set('la renga', 'la renga', 'a mano') // "así está bien"
    try { expect(cambio(r(), 1, 'artist')).toBeUndefined() } finally { new ArtistDict(db).remove('la renga') }
  })

  it('el contador de Nombres oficiales los cuenta', () => {
    expect(oficialesParaRevisar(db, cleanedRows(db, rulesOf('oficial')))).toBe(2)
  })
})
