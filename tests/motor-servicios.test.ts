// Qué servicios usa cada búsqueda (core/online/servicios.ts) contra lo que de verdad pide: cada una corre con un internet
// simulado que anota a quién le llegó cada pedido. Antes estaba escrito a mano en cada pantalla, incompleto o de más (las tapas
// decían usar Discogs y esperaban en fila a una búsqueda de géneros sin necesidad).
import { describe, expect, it } from 'vitest'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import { Covers } from '@paila/core/covers'
import { GenreSearch } from '@paila/core/genres-run'
import { lookupIsrcs } from '@paila/core/listdeezer'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { OfficialSearch, cleanedRows } from '@paila/core/official-run'
import { OnlineCache, type FetchFn } from '@paila/core/online/http'
import { enFila, serviciosDe, type Busqueda, type Claves } from '@paila/core/online/servicios'
import { AcoustId, Deezer } from '@paila/core/online/sources'
import { sonidoDe } from '@paila/core/sonido-mb'
import { baseConDiscos, internetFalso, res } from './motor-base'

const base = baseConDiscos(2)
const SIN_ESPERA = { musicbrainz: 0, deezer: 0, discogs: 0, acoustid: 0, audd: 0 }
const discogsKey = { token: 'prueba' }

/** Corre esa búsqueda con esas claves y devuelve a qué servicios les pidió algo. */
async function pedidosDe(b: Busqueda, k: Claves): Promise<string[]> {
  const db = base.db
  // un tema sin nombre con huella (AcoustID lo reconoce por el sonido, AudD lo escucha) y la huella de uno con nombre
  db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, codec) VALUES (99, 1, 'Sueltos/pista 01.mp3', 1000, 1, 'musica', 'mp3', 200, 'mp3')").run()
  for (const id of [1, 99]) db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint) VALUES (?, 1, 1, 1, '', ?)").run(id, `HUELLA${id}`)
  // para las tapas, MusicBrainz conoce el disco (así van a Cover Art Archive, que no tiene la imagen); para lo demás, nadie sabe nada
  const { fetchFn, salidas } = internetFalso((url, s) => {
    if (b === 'covers' && s === 'MusicBrainz' && url.includes('/release/?query=')) return res(200, { releases: [1, 2].map((d) => ({ id: `r${d}`, score: 100, title: `Disco ${d}`, status: 'Official', 'track-count': 3, 'artist-credit': [{ name: `Artista ${d}` }], 'release-group': { id: `g${d}` } })) })
    if (s === 'Cover Art Archive') return res(404, {})
    return undefined
  })
  const nunca = () => false, discogs = k.discogs ? discogsKey : null, deezer = k.deezer !== false
  const sources = (f: FetchFn) => new AlbumSources(db, { ua: 't', discogs, deezer, fetchFn: f, gapMs: 0 })
  if (b === 'names') {
    await new OfficialSearch(db, {
      ua: 't', fetchFn, gapMs: SIN_ESPERA, useDeezer: () => deezer, clip: async () => new Uint8Array(3000),
      keys: () => ({ discogs, acoustid: k.acoustid ? 'k' : null, audd: k.audd ? 'k' : null }),
    }).run(cleanedRows(db), () => {}, nunca)
  } else if (b === 'genres') {
    await new GenreSearch(db, { ua: 't', fetchFn, gapMs: SIN_ESPERA, keys: () => ({ discogs }) }).run(cleanedRows(db), () => {}, nunca)
  } else if (b === 'albums') {
    await new AlbumCheck(db, sources(fetchFn)).run(() => {}, nunca)
  } else if (b === 'covers') {
    await new Covers(db, null as never, () => null, new AlbumCheck(db, sources(fetchFn)), { ua: 't', fetchFn, gapMs: 0 }).scan(() => {}, nunca)
  } else if (b === 'mb') {
    const mb = new MusicBrainz(db, 't', fetchFn, 0)
    // como lo conecta la app (electron/ipc/tags.ts): por el sonido, si hay clave de AcoustID
    mb.sonidoDe = sonidoDe(db, new OnlineCache(db), () => (k.acoustid ? new AcoustId('k', 't', fetchFn, 0) : null))
    // y antes, por el código de grabación de un tema que lo trae: MusicBrainz no lo conoce y, si Deezer está prendido, se le pregunta
    db.prepare("INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (1, 1000, 1, 'ARF411800001')").run()
    mb.deezerDe = () => (deezer ? new Deezer(fetchFn, 0) : null)
    await mb.run(() => {}, nunca)
  } else {
    await lookupIsrcs(db, ['ARF411800001'], new Deezer(fetchFn, 0))
  }
  return [...salidas.keys()].sort()
}

const TODAS: Claves = { discogs: true, acoustid: true, audd: true, deezer: true }
const NINGUNA: Claves = { deezer: false }
const BUSQUEDAS: Busqueda[] = ['names', 'genres', 'albums', 'covers', 'mb', 'isrc-deezer']

describe('los servicios de cada búsqueda son los que de verdad usa', () => {
  for (const b of BUSQUEDAS) {
    it(`${b}: con todas las claves`, async () => {
      expect(await pedidosDe(b, TODAS)).toEqual([...serviciosDe(b, TODAS)].sort())
    })
    if (b !== 'isrc-deezer') it(`${b}: sin claves y con Deezer apagado`, async () => {
      expect(await pedidosDe(b, NINGUNA)).toEqual([...serviciosDe(b, NINGUNA)].sort())
    })
  }

  it('en fila esperan solo las que comparten un servicio con tope estricto (MusicBrainz, Discogs)', () => {
    expect(enFila('names', TODAS).uses).toEqual(['MusicBrainz', 'Discogs'])
    expect(enFila('names', NINGUNA).uses).toEqual(['MusicBrainz'])
    expect(enFila('genres', TODAS).uses).toEqual(['Discogs'])
    expect(enFila('genres', { acoustid: true }).uses).toEqual([])
    expect(enFila('albums', TODAS).uses).toEqual(['MusicBrainz', 'Discogs'])
    // las tapas no le piden nada a Discogs: ya no esperan a una búsqueda de géneros
    expect(enFila('covers', TODAS).uses).toEqual(['MusicBrainz'])
    expect(enFila('mb', TODAS).uses).toEqual(['MusicBrainz'])
    expect(enFila('isrc-deezer').uses).toEqual([])
  })
})
