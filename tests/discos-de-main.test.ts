// Una sola cuenta de discos (27/12), sobre una base armada con el código de main (tests/fixtures/discos-de-main.json, música inventada):
// Tu música, Tapas y Discos completos, y el Inicio dicen los mismos discos; nada guardado por disco se pierde (core/discos-claves.ts);
// y Volumen parejo calcula lo mismo que antes (core/discos-volumen.ts): su ganancia por disco queda escrita en los archivos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { albumGroups } from '@paila/core/albums'
import { tapasAlDia, tapasGuardadas } from '@paila/core/covers-guardadas'
import { pasarLoGuardadoPorDisco } from '@paila/core/discos-claves'
import { gruposDeVolumen } from '@paila/core/discos-volumen'
import { recentAlbums } from '@paila/core/inicio'
import { albumQueue } from '@paila/core/playerqueue'
import { gainPlan } from '@paila/core/replaygain'
import { discosDe, listaDeDiscos, paginaDeDisco, temasDelDisco } from '@paila/shared/discos'
import type { Track } from '@paila/shared/types'

type Filas = Record<string, string | number | null>[]
const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/discos-de-main.json'), 'utf8')) as {
  files: Filas; analysis: Filas; album_choice: Filas; online_cache: Filas; resultados: Filas; discos: { key: string; dir: string; temas: number[] }[]; volumen: unknown }
let dir: string, db: Db
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-una-cuenta-')); db = openDb(path.join(dir, 'p.db'))
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-10-20')")
  for (const t of ['files', 'analysis', 'album_choice', 'online_cache', 'resultados'] as const) {
    const k = Object.keys(M[t][0]), st = db.prepare(`INSERT INTO ${t} (${k.join()}) VALUES (${k.map(() => '?').join()})`)
    for (const r of M[t]) st.run(...k.map((x) => r[x]))
  }
})
afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const temas = () => db.prepare('SELECT id, root_id AS rootId, rel_path AS rel, kind, ext, codec, title, artist, album_artist AS albumArtist, album, track, year, genre, duration FROM files').all() as unknown as Track[]

describe('una sola cuenta de discos', () => {
  const deLosDos = ['Dos', 'Marea alta', 'Marea baja', 'Nube', 'Tierra Honda', 'Temporada', 'En la raíz', 'Mis sets', 'Vivo', 'RA/YO Vivo', 'Grandes éxitos 2']
  it('Tu música, Tapas y el Inicio dicen los mismos, con los mismos temas', () => {
    db.exec("UPDATE files SET mtime = 1")
    const costado = discosDe(temas()).filter((d) => d.listado).length, grilla = listaDeDiscos(temas()), tapas = albumGroups(db)
    const forma = (xs: [string, number][]) => xs.map((x) => x.join(' · ')).sort()
    expect(costado).toBe(grilla.length)
    expect(forma(tapas.map((g) => [g.album, g.tracks.length]))).toEqual(forma(grilla.map((d) => [d.titulo, d.n])))
    expect(forma(recentAlbums(db, 1000).map((d) => [d.album, d.tracks]))).toEqual(forma(grilla.map((d) => [d.titulo, d.n])))
    expect(forma(grilla.filter((d) => deLosDos.includes(d.titulo)).map((d) => [d.titulo, d.n]))).toEqual([
      'En la raíz · 4', 'Grandes éxitos 2 · 5', 'Marea alta · 5', 'Marea baja · 5', 'Nube · 10', 'RA/YO Vivo · 6', 'Temporada · 4', 'Tierra Honda · 8', 'Vivo · 10'])
  })
  it('dos discos que salieron juntos: cada uno abre lo suyo, con su nombre y sin decir CD 2', () => {
    const ts = temas(), baja = listaDeDiscos(ts).find((d) => d.titulo === 'Marea baja')!, d = paginaDeDisco(ts, { disco: 'Marea baja', artista: 'Los Muelles', id: null })!
    expect([d.titulo, d.temas.map((t) => t.id), [...new Set(d.cds)], d.faltan]).toEqual(['Marea baja', baja.ids, [1], []])
    expect(temasDelDisco(ts, 'marea baja').size).toBe(5)
    expect(temasDelDisco(ts, 'marea alta/marea baja').size).toBe(10) // la columna Disco dice el nombre entero
    expect(albumQueue(db, baja.id)).toEqual(baja.ids)
  })
  it('«TierraHonda2» es el CD 2: en su página, en Tapas y al escucharlo', () => {
    const ts = temas(), d = paginaDeDisco(ts, { disco: 'Tierra Honda', artista: null, id: null })!
    expect(d.cds).toEqual([1, 1, 1, 1, 2, 2, 2, 2])
    expect(albumGroups(db).find((g) => g.album === 'Tierra Honda')!.tracks.map((t) => t.disc ?? 1)).toEqual(d.cds)
    expect(albumQueue(db, d.temas[5].id)).toEqual(d.temas.map((t) => t.id))
  })
  it('un disco repartido: el cover.jpg va solo en su carpeta, no en la de sueltos', () => {
    db.exec("DELETE FROM files WHERE rel_path = 'Descargas/Calesita 2.mp3'")
    db.exec("UPDATE files SET rel_path = 'Descargas/08 Calesita 8.mp3' WHERE rel_path = 'Faro/Calesita/08 Calesita 8.mp3'")
    const g = albumGroups(db).find((x) => x.album === 'Calesita')!
    expect([g.tracks.length, g.dir, g.ownFolder, g.checkable, g.enSuCarpeta!.length]).toEqual([8, 'Faro/Calesita', true, true, 7])
  })
})

describe('lo guardado por disco', () => {
  const choice = () => new Map((db.prepare('SELECT key, choice FROM album_choice').all() as { key: string; choice: string }[]).map((r) => [r.key, r.choice]))
  const cache = () => new Map((db.prepare("SELECT query, data FROM online_cache WHERE source = 'tapas'").all() as { query: string; data: string }[]).map((r) => [r.query, r.data]))
  it('cada disco de ahora tiene la edición, el veredicto y la tapa que tenía; y lo de antes no se borra ni cambia', () => {
    const eran = [choice(), cache()] as const, at = tapasGuardadas(db)!.at
    pasarLoGuardadoPorDisco(db)
    const son = [choice(), cache()] as const
    for (const i of [0, 1] as const) for (const [k, v] of eran[i]) expect(son[i].get(k)).toBe(v)
    // los que main no tenía: «Marea alta» y «Marea baja» sí (en sus CD); los de carpetas de sueltos y la raíz, no había nada que guardar
    const nuevos = new Set(['vera|temporada', 'beto|en la raiz', 'beto|grandes exitos 2'])
    const vivos = albumGroups(db).filter((g) => !nuevos.has(g.key))
    for (const g of vivos) {
      expect(son[0].has(g.key), g.key).toBe(true)
      expect(son[1].has(`veredicto|${g.key}`), g.key).toBe(true)
      expect(son[1].has(`${g.various ? 'tapa|varios2' : 'tapa'}|${g.key}`), g.key).toBe(true)
    }
    const tapas = tapasGuardadas(db)!, hoy = tapasAlDia(db, tapas.props, tapas.at)
    expect(tapas.at).toBe(at)
    expect(hoy.filter((p) => p.proposed).map((p) => `${p.key} ${p.dir}`).sort()).toEqual(vivos.map((g) => `${g.key} ${g.dir}`).sort())
  })
  it('un disco que con la cuenta de antes tenía otra clave se lleva lo suyo, una sola vez', () => {
    db.exec("UPDATE files SET artist = 'Ana feat. ' || title WHERE album LIKE 'Patio%'") // antes, «Varios Artistas»; ahora, de Ana
    db.exec("DELETE FROM album_choice WHERE key LIKE 'ana|patio%'; DELETE FROM online_cache WHERE query LIKE '%ana|patio%'; DELETE FROM resultados")
    expect(gruposDeVolumen(db).find((g) => g.album === 'Patio')!.key).toBe('varios artistas|patio')
    db.exec("INSERT INTO album_choice VALUES ('varios artistas|patio', 'musicbrainz:p', '2026'); INSERT INTO online_cache (source, query, status, data, looked_at) VALUES ('tapas', 'tapa|varios2|varios artistas|patio', 'ok', '{\"sha\":\"p\"}', '2026')")
    expect(pasarLoGuardadoPorDisco(db)).toBeGreaterThan(0)
    expect(choice().get('ana|patio')).toBe('musicbrainz:p')
    expect(cache().get('tapa|ana|patio')).toBe('{"sha":"p"}')
    expect(pasarLoGuardadoPorDisco(db)).toBe(0)
  })
})

describe('Volumen parejo', () => {
  it('da el mismo plan que main, disco por disco y tema por tema', async () => {
    expect(JSON.parse(JSON.stringify(await gainPlan(db, () => null)))).toEqual(M.volumen)
    expect(gruposDeVolumen(db).map((g) => ({ key: g.key, dir: g.dir, temas: g.tracks.map((t) => t.id) }))).toEqual(M.discos)
  })
})
