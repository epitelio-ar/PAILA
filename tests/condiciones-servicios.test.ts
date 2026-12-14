// Lo que piden las condiciones de uso de los servicios de internet (revisión del 13/12/2026,
// docs/pruebas/2026-12-13-condiciones-de-uso.md): cómo se presenta PAILA (core/online/agente.ts), cuánto se guarda lo de cada
// servicio (core/online/vence.ts: Deezer 24 h, Discogs 6 h), que Last.fm ya no está (D213), las imágenes de Deezer de la
// caja de búsqueda (24 h) y las tapas de Deezer e iTunes, que ya no se proponen ni se ponen en los temas (core/covers-guardadas.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { OnlineCache, type FetchFn } from '@paila/core/online/http'
import { REPO_PUBLICO, agente, agenteActual, fijarAgente } from '@paila/core/online/agente'
import { limpiarVencidas } from '@paila/core/online/vence'
import { soltarLastfm } from '@paila/core/online/limpiar'
import { Deezer, paginaDiscogs } from '@paila/core/online/sources'
import { CacheImagenes } from '@paila/core/online/imagenes'
import { CoverStore } from '@paila/core/coverstore'
import { guardarTapas, soltarTapasDeOtrosServicios, tapasGuardadas } from '@paila/core/covers-guardadas'
import { serviciosDe } from '@paila/core/online/servicios'
import type { CoverProposal } from '@paila/shared/types'

const carpetas: string[] = []
const carpeta = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-cond-')); carpetas.push(d); return d }
const bases: Db[] = []
const base = () => { const db = openDb(path.join(carpeta(), 'paila.db')); bases.push(db); return db }
afterEach(() => {
  for (const db of bases.splice(0)) db.close()
  for (const d of carpetas.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
const H = 3_600_000

describe('cómo se presenta PAILA', () => {
  it('nombre, versión y el repositorio público, en el formato de MusicBrainz', () => {
    expect(agente('PAILA', '1.1.0')).toBe(`PAILA/1.1.0 ( ${REPO_PUBLICO} )`)
    expect(REPO_PUBLICO).toBe('https://github.com/epitelio-ar/PAILA')
  })
  it('Deezer también lo manda (antes decía solo «PAILA»)', async () => {
    fijarAgente('PAILA', '9.9.9')
    let ua = ''
    const fetchFn: FetchFn = async (_u, init) => { ua = init?.headers?.['User-Agent'] ?? ''; return { ok: true, status: 200, json: async () => ({ data: [] }) } }
    await new Deezer(fetchFn, 0).artists('Soda Stereo')
    expect(ua).toBe(`PAILA/9.9.9 ( ${REPO_PUBLICO} )`)
    expect(agenteActual()).toBe(ua)
  })
})

describe('cuánto se guarda lo de cada servicio', () => {
  it('Deezer vence a las 24 h, Discogs a las 6 h, MusicBrainz no vence; en Discos, según el servicio de la clave', () => {
    const db = base()
    let reloj = Date.parse('2026-12-13T12:00:00Z')
    const c = new OnlineCache(db, () => reloj)
    c.put('deezer', 'a|b', 'ok', [1]); c.put('discogs', 'a|b', 'ok', [2]); c.put('musicbrainz', 'a|b', 'ok', [3])
    c.put('discos', 'dz|x', 'ok', [4]); c.put('discos', 'dg|x', 'ok', [5]); c.put('discos', 'mb|x', 'ok', [6])
    reloj += 6 * H + 1
    const despues = new OnlineCache(db, () => reloj)
    expect(despues.get('discogs', 'a|b')).toBeNull()
    expect(despues.get('discos', 'dg|x')).toBeNull()
    expect(despues.lista('deezer', 'a|b')).toEqual([1])
    reloj += 18 * H
    const otroDia = new OnlineCache(db, () => reloj)
    expect(otroDia.get('deezer', 'a|b')).toBeNull()
    expect(otroDia.get('discos', 'dz|x')).toBeNull()
    expect([...otroDia.known('deezer')]).toEqual([])
    expect(otroDia.lista('musicbrainz', 'a|b')).toEqual([3])
    expect(otroDia.lista('discos', 'mb|x')).toEqual([6])
    // al abrir PAILA se borra lo vencido; lo demás queda
    expect(limpiarVencidas(db, reloj)).toBe(4)
    expect((db.prepare('SELECT source || ? || query AS k FROM online_cache ORDER BY k').all(' ') as { k: string }[]).map((r) => r.k)).toEqual(['discos mb|x', 'musicbrainz a|b'])
  })
  it('lo que se guardó antes de este cambio (sin fecha de vencimiento) también vence', () => {
    const db = base()
    db.prepare("INSERT INTO online_cache (source, query, status, data, looked_at) VALUES ('deezer', 'viejo', 'ok', '[]', '2026-10-01T00:00:00.000Z')").run()
    expect(new OnlineCache(db).get('deezer', 'viejo')).toBeNull()
    expect(limpiarVencidas(db)).toBe(1)
  })
})

// Last.fm salió de PAILA el 14/12/2026 (D213, decisión del autor): sus condiciones piden cuenta Pro.
describe('Last.fm: ya no está en PAILA', () => {
  it('al abrir se borra lo guardado de Last.fm (respuestas, fechas y la clave); lo demás queda', () => {
    const db = base()
    const put = db.prepare("INSERT INTO online_cache (source, query, status, data, looked_at) VALUES (?, ?, 'ok', '[]', '2026-12-13T12:00:00.000Z')")
    put.run('lastfm', 't:a|b'); put.run('lastfm', 'a:a'); put.run('discogs', 'a|b')
    db.prepare("INSERT INTO online_cache_vence (source, query, vence) VALUES ('lastfm', 't:a|b', '2099-01-01T00:00:00.000Z')").run()
    for (const k of ['claves.lastfm', 'claves.prueba.lastfm', 'lastfm.pedidos.2026-12', 'claves.discogs']) db.prepare("INSERT INTO settings (key, value) VALUES (?, 'x')").run(k)
    expect(soltarLastfm(db)).toBe(5)
    expect((db.prepare('SELECT source FROM online_cache').all() as { source: string }[]).map((r) => r.source)).toEqual(['discogs'])
    expect(db.prepare("SELECT COUNT(*) AS n FROM online_cache_vence WHERE source = 'lastfm'").get()).toEqual({ n: 0 })
    expect((db.prepare('SELECT key FROM settings WHERE key LIKE ? OR key LIKE ?').all('%lastfm%', 'claves.%') as { key: string }[]).map((r) => r.key)).toEqual(['claves.discogs'])
    expect(soltarLastfm(db)).toBe(0)
  })
  it('ningún lado del programa le pide nada a Last.fm (solo los documentos lo nombran)', () => {
    const raiz = path.join(__dirname, '..')
    const buscar = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const f = path.join(d, e.name)
      if (e.isDirectory()) return ['node_modules', 'out', 'dist', 'recursos'].includes(e.name) ? [] : buscar(f)
      return /\.(ts|tsx|mjs|js|json|yml)$/.test(e.name) && /audioscrobbler|AudioScrobbler|last\.fm\/|lastfm\.freetls|LASTFM/.test(fs.readFileSync(f, 'utf8')) ? [path.relative(raiz, f)] : []
    })
    expect(['packages', 'apps', 'scripts', '.github'].flatMap((d) => buscar(path.join(raiz, d)))).toEqual([])
    expect(fs.existsSync(path.join(raiz, 'packages', 'core', 'online', 'lastfm.ts'))).toBe(false)
  })
})

describe('Deezer: las imágenes de la caja de búsqueda valen 24 h', () => {
  it('la que se bajó hace más de 24 h no se usa: se pide de nuevo', async () => {
    let reloj = Date.parse('2026-12-13T12:00:00Z'), pedidos = 0
    const jpg = Buffer.alloc(500, 1); jpg[0] = 0xff; jpg[1] = 0xd8; jpg[2] = 0xff
    const fetchFn: FetchFn = async () => { pedidos++; return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => jpg.buffer.slice(jpg.byteOffset, jpg.byteOffset + jpg.length) as ArrayBuffer } }
    const dir = carpeta(), c = new CacheImagenes(dir, { fetchFn, gapMs: 0, ahora: () => reloj })
    const u = 'https://cdn-images.dzcdn.net/images/cover/1/250x250-000000-80-0-0.jpg'
    await c.traer(u); reloj += 23 * H; await c.traer(u)
    expect(pedidos).toBe(1)
    reloj += 2 * H
    expect(c.limpiarVencidas()).toBe(1)
    expect(fs.readdirSync(dir)).toEqual([])
    await c.traer(u)
    expect(pedidos).toBe(2)
  })
})

describe('tapas: Deezer e iTunes ya no', () => {
  it('la búsqueda de tapas no usa ni Deezer ni iTunes', () => {
    expect(serviciosDe('covers', { deezer: true })).toEqual(['MusicBrainz', 'Cover Art Archive'])
  })
  it('lo que se había encontrado ahí no se propone, se saca de lo que estaba por aplicar y su imagen se borra (salvo la que hace falta para deshacer)', () => {
    const db = base(), dir = carpeta(), store = new CoverStore(dir)
    const sha = (n: number) => String(n).repeat(40)
    for (const n of [1, 2, 3]) fs.writeFileSync(path.join(dir, `${sha(n)}.jpg`), 'x')
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (1, 1, 'a.mp3', 1, 1, 'musica', 'mp3'), (2, 1, 'b.mp3', 1, 1, 'musica', 'mp3')").run()
    const tapa = (n: number, source: string) => JSON.stringify({ sha: sha(n), width: 1200, height: 1200, bytes: 1, source })
    const put = db.prepare("INSERT INTO online_cache (source, query, status, data, looked_at) VALUES ('tapas', ?, 'ok', ?, '2026-12-01T00:00:00.000Z')")
    put.run('tapa|deezer', tapa(1, 'Deezer')); put.run('tapa|itunes', tapa(2, 'iTunes')); put.run('tapa|caa', tapa(3, 'Cover Art Archive'))
    db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (1, 'cover', NULL, ?, '')").run(JSON.stringify({ mime: 'image/jpeg', ref: sha(1) }))
    db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (2, 'cover', NULL, ?, '')").run(JSON.stringify({ mime: 'image/jpeg', ref: sha(3) }))
    // la de iTunes ya se puso en un tema: el Historial la necesita para deshacer
    db.prepare("INSERT INTO journal (batch_id, file_id, rel_path, field, before, after, applied_at) VALUES (1, 2, 'b.mp3', 'cover', NULL, ?, '')").run(JSON.stringify({ ref: sha(2) }))
    const prop = (key: string, source: string, n: number): CoverProposal => ({ key, dir: 'd', artist: 'A', album: key, tracks: 2, current: null, without: 2, folder: null, proposed: { sha: sha(n), width: 1200, height: 1200, bytes: 1, source }, embed: 2, folderFile: true, windowsFolder: false, why: null })
    guardarTapas(db, [prop('dz', 'Deezer', 1), prop('caa', 'Cover Art Archive', 3)], new Map())
    const guardadas = tapasGuardadas(db)!.props
    expect(guardadas.map((p) => [p.key, p.proposed?.source ?? null, p.embed])).toEqual([['dz', null, 0], ['caa', 'Cover Art Archive', 2]])
    expect(guardadas[0].why).toMatch(/Deezer/)
    expect(soltarTapasDeOtrosServicios(db, store)).toBe(1)
    expect(store.path(sha(1))).toBeNull()
    expect(store.path(sha(2))).not.toBeNull()
    expect(store.path(sha(3))).not.toBeNull()
    expect((db.prepare("SELECT query FROM online_cache WHERE source = 'tapas'").all() as { query: string }[]).map((r) => r.query)).toEqual(['tapa|caa'])
    expect((db.prepare('SELECT file_id FROM pending_changes').all() as { file_id: number }[]).map((r) => r.file_id)).toEqual([2])
  })
})

// Condiciones de Discogs leídas en su página el 14/12/2026 (D209b): «Data provided by Discogs.» al lado de sus datos, con un
// enlace a la página de discogs.com que tiene esos datos, y el aviso de que el programa no está afiliado a Discogs.
describe('Discogs: enlace a la página de sus datos y aviso', () => {
  const raiz = path.join(__dirname, '..')
  const leer = (f: string) => fs.readFileSync(path.join(raiz, f), 'utf8')
  it('arma solo direcciones de discogs.com: una edición por número o la búsqueda de un tema', () => {
    expect(paginaDiscogs({ release: '249504' })).toBe('https://www.discogs.com/release/249504')
    expect(paginaDiscogs({ buscar: 'Soda Stereo De música ligera' })).toBe('https://www.discogs.com/search/?q=Soda%20Stereo%20De%20m%C3%BAsica%20ligera&type=release')
    expect(paginaDiscogs({ release: 'https://malo.com' })).toBeNull()
    expect(paginaDiscogs({ buscar: '   ' })).toBeNull()
    expect(paginaDiscogs(null)).toBeNull()
  })
  it('donde hay datos de Discogs con su página, el enlace va a esa página', () => {
    expect(leer('apps/paila/ui/src/AlbumsComplete.tsx')).toMatch(/<Atribucion discogs=\{\{ release:/)
    expect(leer('apps/paila/ui/src/Genres.tsx')).toMatch(/onlineAbrirDiscogs\(\{ buscar:/)
  })
  it('el aviso de que no está afiliada a Discogs, en Configuración y en los README', () => {
    const frase = 'not affiliated with, sponsored or endorsed by Discogs'
    expect(leer('apps/paila/ui/src/Settings.textos.ts')).toContain(frase)
    expect(leer('apps/paila/ui/src/Settings.tsx')).toContain('T.discogsAviso')
    expect(leer('README.md')).toContain(frase)
    expect(leer('README.es.md')).toContain(frase)
  })
})
