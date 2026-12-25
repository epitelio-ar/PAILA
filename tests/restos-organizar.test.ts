// Los restos de las carpetas viejas al Organizar (V55, core/restos-organizar.ts y core/aplicar.ts): cuando un Aplicar mueve temas, lo
// que no es música y quedó en las carpetas de donde salieron (y que ya no tienen ningún tema) se suma a la lista: lo que arma Windows,
// tildado; lo demás (videos, PDF, listas), sin tildar y con lo que es (revisión del 13/12, M2). Al
// aplicarlo, las carpetas que quedan vacías se sacan; deshacer devuelve todo. Una carpeta que todavía tiene música, un sample pack o
// algo que no se toca no se mira. Solo archivos sintéticos.
import { textoSegunSistema } from '@paila/shared/teclas'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { Space } from '@paila/core/space'
import { History, type HistoryDeps } from '@paila/core/history'
import { guardarRegla } from '@paila/core/estado-dejar'
import { proponerMover } from '@paila/core/propuestas'
import { idDeRuta, proponerLimpieza, propuestasRuta, sacarRutas, tildarRutas } from '@paila/core/propuestas-rutas'
import { aplicarTodo, paraAplicar } from '@paila/core/aplicar'
import { queEs, restosSinMusica } from '@paila/core/restos-organizar'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const REGLA = { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca' } // idioma-ok: la regla y la carpeta
let dir: string, lib: Library, deps: Parameters<typeof aplicarTodo>[0], hist: History, rootId: number
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const poner = (rel: string, txt = 'x') => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), txt) }
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-restos-'))
  const tono = (rel: string, freq: number, meta: Record<string, string>) => {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
  }
  tono('Viejo/Disco/01.mp3', 300, { artist: 'Sumo', title: 'Uno', album: 'Disco' })
  tono('Viejo/Disco/02.mp3', 400, { artist: 'Sumo', title: 'Dos', album: 'Disco' })
  poner('Viejo/Disco/Thumbs.db'); poner('Viejo/Disco/AlbumArtSmall.jpg'); poner('Viejo/Disco/clip.mp4', 'video'); poner('Viejo/sitio.url')
  // una carpeta de la que sale un tema pero queda otro (sin tags: no se mueve): sus restos no se tocan
  tono('Mixto/a.mp3', 500, { artist: 'Virus', title: 'A', album: 'Locura' })
  tono('Mixto/sin tags.mp3', 600, {})
  poner('Mixto/Thumbs.db')
  // de una carpeta que tiene un sample pack adentro no se manda nada
  tono('ConPack/b.mp3', 700, { artist: 'Virus', title: 'B', album: 'Locura' })
  poner('ConPack/Pack/kick.txt'); poner('ConPack/notas.txt')
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }, { rel: 'ConPack/Pack', kind: 'produccion' }])
  await lib.scan()
  rootId = lib.roots()[0].id
  const changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  const organizer = new Organizer(lib.db, rootPath)
  const space = new Space(lib.db, () => lib.roots())
  deps = { db: lib.db, changes, trash, organizer, space, rootPath }
  hist = new History(lib.db, { changes, trash, organizer, rootPath, improver: { batches: () => [] } } as unknown as HistoryDeps)
  guardarRegla(lib.db, REGLA)
}, 90_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('los restos de las carpetas viejas', () => {
  it('al mover, lo que no es música de las carpetas que quedaron sin temas se suma a la lista, a la papelera', async () => {
    proponerMover(lib.db, deps.organizer.plan(REGLA, true).moves)
    const r = await aplicarTodo(deps)
    expect(r.failed).toEqual([])
    expect(r.partes.mover).toBe(4)
    expect(fs.existsSync(M('Mixto/sin tags.mp3'))).toBe(true)
    // tildado solo lo que arma Windows (Thumbs.db, AlbumArtSmall.jpg); el video y el .url, sin tildar (revisión del 13/12, M2)
    expect(r.restos).toEqual({ archivos: 2, carpetas: 1, bytes: 1 + 1, sinTildar: 2 })
    expect(propuestasRuta(lib.db, 'limpieza').map((p) => [p.rel, p.dato.que, !!p.dato.sinTildar])).toEqual([
      ['Viejo/Disco/AlbumArtSmall.jpg', 'sistema', false], ['Viejo/Disco/Thumbs.db', 'sistema', false], ['Viejo/Disco/clip.mp4', 'video', true], ['Viejo/sitio.url', 'documento', true]])
    const lista = paraAplicar(lib.db, deps.changes).filter((p) => p.field === 'limpieza')
    expect(lista.find((p) => p.rel === 'Viejo/Disco/clip.mp4')).toMatchObject({ sinTildar: true, after: expect.stringMatching(/^Sin tildar: es un video/) })
    expect(lista.find((p) => p.rel === 'Viejo/Disco/Thumbs.db')).toMatchObject({ after: textoSegunSistema('A la papelera (archivo que arma Windows solo)') })
    expect(lista.find((p) => p.rel === 'Viejo/Disco/Thumbs.db')!.sinTildar).toBeUndefined()
    // sumar no saca lo que ya estaba en la lista
    proponerLimpieza(lib.db, [{ rootId, rel: 'Mixto/Thumbs.db' }], rootPath, (it) => deps.space!.controlar(it), { sumar: true })
    expect(paraAplicar(lib.db, deps.changes).filter((p) => p.field === 'limpieza')).toHaveLength(5)
    // el sample pack y lo de su carpeta no se tocan
    expect(restosSinMusica(lib.db, rootPath, [{ rootId, from: 'ConPack/b.mp3' }])).toEqual([])
  }, 60_000)

  it('al aplicarlos van a la papelera y las carpetas que quedan vacías se sacan; deshacer devuelve todo', async () => {
    sacarRutas(lib.db, { ids: propuestasRuta(lib.db, 'limpieza').filter((p) => p.rel.startsWith('Mixto/')).map((p) => p.id) })
    // lo sin tildar no se aplica, ni pidiéndolo por número; tildado, sí
    const url = propuestasRuta(lib.db, 'limpieza').find((p) => p.rel === 'Viejo/sitio.url')!
    expect((await aplicarTodo(deps, { ids: [idDeRuta(url)] })).applied).toBe(0)
    tildarRutas(lib.db, propuestasRuta(lib.db, 'limpieza').filter((p) => p.rel === 'Viejo/Disco/clip.mp4').map((p) => p.id))
    const r = await aplicarTodo(deps)
    expect(r.failed).toEqual([])
    expect(r.partes.limpieza).toBe(3)
    expect(fs.existsSync(M('Viejo/Disco'))).toBe(false)
    expect(fs.readFileSync(M('Viejo/sitio.url'), 'utf8')).toBe('x') // sin tildar: no se tocó
    expect(propuestasRuta(lib.db, 'limpieza').map((p) => [p.rel, !!p.dato.sinTildar])).toEqual([['Viejo/sitio.url', true]])
    expect(fs.existsSync(M('Mixto/Thumbs.db'))).toBe(true)
    const partes = JSON.parse((lib.db.prepare('SELECT partes FROM tandas WHERE id = ?').get(r.tanda) as { partes: string }).partes)
    expect(Object.keys(partes).sort()).toEqual(['carpetas', 'limpieza'])
    const u = await hist.undo('aplicar', r.tanda!)
    expect(u.failed).toEqual([])
    for (const rel of ['Viejo/Disco/Thumbs.db', 'Viejo/Disco/AlbumArtSmall.jpg', 'Viejo/sitio.url']) expect(fs.existsSync(M(rel))).toBe(true)
    sacarRutas(lib.db)
    expect(fs.readFileSync(M('Viejo/Disco/clip.mp4'), 'utf8')).toBe('video')
  }, 60_000)

  it('un comprimido cuenta como música (puede tener un disco adentro): su carpeta no se toca', () => {
    poner('Rar/Otro disco.part1.rar', 'rar'); poner('Rar/Thumbs.db')
    poner('Siete/disco.7z', '7z'); poner('Siete/Thumbs.db')
    expect(restosSinMusica(lib.db, rootPath, [{ rootId, from: 'Rar/x.mp3' }, { rootId, from: 'Siete/x.mp3' }])).toEqual([])
    for (const n of ['a.zip', 'a.rar', 'a.7z', 'a.r00', 'a.001', 'a.tar.gz']) expect(queEs(n)).toBeNull()
    expect(['Thumbs.db', 'desktop.ini', '.DS_Store', 'AlbumArt_{12AB34CD-0000-1111-2222-333344445555}_Large.jpg'].map(queEs)).toEqual(['sistema', 'sistema', 'sistema', 'sistema'])
    expect(['folleto.pdf', 'disco.cue', 'lista.m3u', 'tapa.jpg', 'clip.mkv', 'algo.xyz', 'bajando.crdownload'].map(queEs)).toEqual(['documento', 'lista', 'lista', 'imagen', 'video', 'otro', 'temporal'])
  })

  it('elegir en Espacio no borra los restos de Organizar que Espacio no mostró; los que mostró y destildaste, sí', () => {
    poner('Suelto/Thumbs.db'); poner('Suelto/video.mp4'); poner('Otra/basura.tmp')
    const controlar = (it: { rootId: number; rel: string }) => deps.space!.controlar(it)
    proponerLimpieza(lib.db, [{ rootId, rel: 'Suelto/Thumbs.db' }, { rootId, rel: 'Suelto/video.mp4' }], rootPath, controlar,
      { sumar: true, dato: (it) => (it.rel.endsWith('.mp4') ? { origen: 'organizar', que: 'video', sinTildar: true } : { origen: 'organizar', que: 'sistema' }) })
    // Espacio muestra el video (y no el Thumbs.db) y elige solo «Otra/basura.tmp»
    proponerLimpieza(lib.db, [{ rootId, rel: 'Otra/basura.tmp' }], rootPath, controlar, { mirados: [`${rootId}|Suelto/video.mp4`, `${rootId}|Otra/basura.tmp`] })
    expect(propuestasRuta(lib.db, 'limpieza').map((p) => p.rel).sort()).toEqual(['Otra/basura.tmp', 'Suelto/Thumbs.db'])
    // tildado en Espacio: queda tildado (lo elegiste vos) y se pone al día (tamaño, sin el error viejo)
    proponerLimpieza(lib.db, [{ rootId, rel: 'Suelto/video.mp4' }], rootPath, controlar, { sumar: true, dato: () => ({ origen: 'organizar', que: 'video', sinTildar: true }) })
    lib.db.prepare("UPDATE propuestas_rutas SET error = 'viejo' WHERE rel = 'Suelto/video.mp4'").run()
    fs.appendFileSync(M('Suelto/video.mp4'), 'más')
    proponerLimpieza(lib.db, [{ rootId, rel: 'Suelto/video.mp4' }], rootPath, controlar, { mirados: [`${rootId}|Suelto/video.mp4`] })
    const v = propuestasRuta(lib.db, 'limpieza').find((p) => p.rel === 'Suelto/video.mp4')!
    expect(v).toMatchObject({ error: null, size: fs.statSync(M('Suelto/video.mp4')).size })
    expect(v.dato.sinTildar).toBeUndefined()
    sacarRutas(lib.db)
  })
})
