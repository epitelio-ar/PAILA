// Tests de Ordenar y los discos incompletos (V64; core/ordenar-discos.ts): qué discos se juntan al ordenar (desde 2 temas, con los
// que ya estaban, sin compilados ni sets), lo que les falta según la lista oficial guardada, buscar solo esos, anotar lo que falta
// (motivo "falta del disco", sin repetir) y «No me interesa». MusicBrainz va simulado: nunca se pide nada a internet.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { AlbumSources } from '@paila/core/albumsources'
import { AlbumCheck } from '@paila/core/albumrun'
import { Wanted } from '@paila/core/wanted'
import { proponerMover } from '@paila/core/propuestas'
import { apagar, claveProp } from '@paila/core/revision-apagados'
import { anotarAlOrdenar, discosAlOrdenar, discosQueSeJuntan, informesAlOrdenar } from '@paila/core/ordenar-discos'
import type { FetchFn, HttpRes } from '@paila/core/online/http'

let dir: string
let db: Db
let nextId = 1
const add = (rel: string, album: string | null, title: string, extra: { artist?: string; albumArtist?: string; track?: number; duration?: number } = {}) => {
  const id = nextId++
  db.prepare('INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, album_artist, title, album, track) VALUES (?, 1, ?, 1, 1, \'musica\', \'mp3\', ?, ?, ?, ?, ?, ?)')
    .run(id, rel, extra.duration ?? 200, extra.artist ?? 'Soda Stereo', extra.albumArtist ?? null, title, album, extra.track != null ? String(extra.track) : null)
  return id
}
const mover = (id: number, to: string) => proponerMover(db, [{ fileId: id, rootId: 1, from: '', to }])
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ordenar-discos-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-10-20')").run()
  nextId = 1
})
afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const SIGNOS = ['Sobredosis de TV', 'Signos', 'Prófugos', 'Persiana americana', 'No existes', 'Final caja negra', 'El rito', 'Té para tres', 'Disco eterno']
const res = (body: unknown): HttpRes => ({ ok: true, status: 200, json: async () => body })
function simulado(calls: string[]): FetchFn {
  return async (url) => {
    calls.push(url)
    if (url.includes('/release/?query=')) return res({ releases: url.includes('Signos') ? [{ id: 's1', score: 100, title: 'Signos', status: 'Official', 'track-count': 9, 'artist-credit': [{ name: 'Soda Stereo' }], 'release-group': { id: 'g1' } }] : [] })
    return res({ id: 's1', title: 'Signos', status: 'Official', 'artist-credit': [{ name: 'Soda Stereo' }], media: [{ position: 1, format: 'CD', tracks: SIGNOS.map((t, i) => ({ position: i + 1, title: t, length: 200000, 'artist-credit': [{ name: 'Soda Stereo' }] })) }] })
  }
}
const check = (calls: string[] = []) => new AlbumCheck(db, new AlbumSources(db, { ua: 'test', fetchFn: simulado(calls), gapMs: 0, deezer: false }))

describe('qué discos se juntan al ordenar', () => {
  it('dos temas sueltos del mismo disco que van a su carpeta; uno solo, un compilado o lo que no se mueve, no', () => {
    mover(add('Descargas/signos.mp3', 'Signos', 'Signos'), 'Soda Stereo/Signos/02 - Signos.mp3')
    mover(add('Descargas/persiana.mp3', 'Signos', 'Persiana americana'), 'Soda Stereo/Signos/04 - Persiana americana.mp3')
    mover(add('Descargas/musica ligera.mp3', 'Canción animal', 'De música ligera'), 'Soda Stereo/De música ligera.mp3') // uno solo: va suelto
    for (const t of ['A', 'B']) mover(add(`Descargas/${t}.mp3`, 'Now 80s', t, { artist: `Banda ${t}`, albumArtist: 'Various Artists' }), `Varios Artistas/Now 80s/${t}.mp3`)
    for (const t of ['Uno', 'Dos']) add(`Rock/Los Piojos/Verde paisaje/${t}.mp3`, 'Verde paisaje del infierno', t, { artist: 'Los Piojos' }) // no se mueven
    // un nombre de archivo que se arregla en la misma carpeta (en mayúsculas) no arma ningún disco
    for (const t of ['MARTES', 'JUEVES']) mover(add(`Rock/Callejeros/Sed/${t}.mp3`, 'Sed', t, { artist: 'Callejeros' }), `Rock/Callejeros/sed/${t[0]}${t.slice(1).toLowerCase()}.mp3`)
    const gs = discosQueSeJuntan(db)
    expect(gs.map((g) => [g.artist, g.album, g.tracks.length, g.dir])).toEqual([['Soda Stereo', 'Signos', 2, 'Soda Stereo/Signos']])
  })

  it('cuenta los que ya estaban en la carpeta y deja afuera lo destildado (ese tema se queda donde está)', () => {
    add('Soda Stereo/Signos/01 - Sobredosis de TV.mp3', 'Signos', 'Sobredosis de TV', { track: 1 })
    const a = add('Descargas/signos.mp3', 'Signos', 'Signos', { track: 2 })
    mover(a, 'Soda Stereo/Signos/02 - Signos.mp3')
    expect(discosQueSeJuntan(db)[0].tracks.map((t) => t.title)).toEqual(['Sobredosis de TV', 'Signos'])
    apagar(db, [claveProp(a, 'mover')])
    expect(discosQueSeJuntan(db)).toEqual([])
  })

  it('el disco como va a quedar: un nombre de disco que se arregla antes de aplicar ya cuenta', () => {
    mover(add('Descargas/signos.mp3', 'Signos', 'Signos'), 'Soda Stereo/Signos/02 - Signos.mp3')
    const b = add('Descargas/persiana.mp3', 'Signos (Remastered)', 'Persiana americana')
    db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, 'album', 'Signos (Remastered)', 'Signos', '2026-12-13')").run(b)
    mover(b, 'Soda Stereo/Signos/04 - Persiana americana.mp3')
    expect(discosQueSeJuntan(db)[0]?.tracks.length).toBe(2)
  })
})

describe('lo que falta, buscar y anotar', () => {
  beforeEach(() => {
    mover(add('Descargas/signos.mp3', 'Signos', 'Signos', { track: 2 }), 'Soda Stereo/Signos/02 - Signos.mp3')
    mover(add('Descargas/persiana.mp3', 'Signos', 'Persiana americana', { track: 4 }), 'Soda Stereo/Signos/04 - Persiana americana.mp3')
  })

  it('sin la lista guardada no dice nada: cuenta para buscar; buscar pide solo esos discos, una vez', async () => {
    const calls: string[] = []
    const ac = check(calls)
    expect(discosAlOrdenar(db, ac)).toEqual({ incompletos: [], masIncompletos: 0, faltanTotal: 0, sinBuscar: 1 })
    const grupos = informesAlOrdenar(db, ac).filter((x) => x.r.status === 'sin_buscar').map((x) => x.grupo)
    expect(await ac.run(() => {}, () => false, { grupos })).toMatchObject({ looked: 1, found: 1 })
    expect(calls.length).toBe(2)
    const d = discosAlOrdenar(db, ac)
    expect(d.sinBuscar).toBe(0)
    expect(d.incompletos.map((x) => [x.artista, x.disco, x.tenes, x.total, x.faltan.length])).toEqual([['Soda Stereo', 'Signos', 2, 9, 7]])
    expect(d.faltanTotal).toBe(7)
    expect(ac.report().reports).toEqual([]) // Discos completos sigue mirando sus discos de 3 temas o más: no se mezcla
  })

  it('anota lo que falta con el motivo "falta del disco" (sale de la línea) y no lo repite', async () => {
    const ac = check()
    await ac.run(() => {}, () => false, { grupos: discosQueSeJuntan(db) })
    const wanted = new Wanted(db)
    expect(anotarAlOrdenar(db, ac, wanted)).toBe(7)
    expect(anotarAlOrdenar(db, ac, wanted)).toBe(0)
    expect(discosAlOrdenar(db, ac).incompletos).toEqual([])
    const it = wanted.list().find((i) => i.title === 'Té para tres')!
    expect([it.artist, it.album, it.reasons]).toEqual(['Soda Stereo', 'Signos', ['falta_disco']])
  })

  it('«No me interesa» saca el disco de la línea (es «No revisar» de Discos completos)', async () => {
    const ac = check()
    await ac.run(() => {}, () => false, { grupos: discosQueSeJuntan(db) })
    const [d] = discosAlOrdenar(db, ac).incompletos
    ac.choose(d.key, 'ignorar')
    expect(discosAlOrdenar(db, ac)).toMatchObject({ incompletos: [], sinBuscar: 0 })
    expect(anotarAlOrdenar(db, ac, new Wanted(db))).toBe(0)
  })

  it('con el disco completo no ofrece nada', async () => {
    for (const [i, t] of SIGNOS.entries()) if (t !== 'Signos' && t !== 'Persiana americana') mover(add(`Descargas/${t}.mp3`, 'Signos', t, { track: i + 1 }), `Soda Stereo/Signos/${t}.mp3`)
    const ac = check()
    await ac.run(() => {}, () => false, { grupos: discosQueSeJuntan(db) })
    expect(discosAlOrdenar(db, ac)).toMatchObject({ incompletos: [], sinBuscar: 0 })
  })
})
