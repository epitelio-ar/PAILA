// El registro de fallas del núcleo (core/fallas.ts, etapa 2 de docs/pruebas/2026-12-11-revision-codigo.md): lo que un `catch`
// atrapa y deja pasar queda anotado, sin llenar el registro; y un error no queda guardado como "no hay" (BPM y tono del
// archivo, ISRC, tapas, ajustes rotos). El reconocimiento por sonido está en tests/musicbrainz.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { openDb, type Db } from '@paila/core/db'
import { ErrorLog } from '@paila/core/errorlog'
import { FALLAS_POR_LUGAR, anotarFalla, fallasCalladas, fallasHacia, leerJson } from '@paila/core/fallas'
import { claveRoto } from '@paila/core/datos/ajustes'
import { pendingDjTags, refreshDjTags } from '@paila/core/djtag'
import { IsrcIndex } from '@paila/core/isrc'
import { Covers } from '@paila/core/covers'
import { AlbumCheck } from '@paila/core/albumrun'
import { AlbumSources } from '@paila/core/albumsources'
import { OnlineCache, type FetchFn } from '@paila/core/online/http'
import { readSerato } from '@paila/core/serato'
import { Views } from '@paila/core/views'
import { keptKeys } from '@paila/core/tidy'

const ROOT = path.join(__dirname, '..')
let notas: [string, string][] = []
const escuchar = () => { notas = []; fallasHacia((donde, msg) => notas.push([donde, msg])) }
afterEach(() => fallasHacia(null))

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'paila-fallas-'))
/** Una base en memoria con un tema de la Música (número 1). */
function base(): Db {
  const db = openDb(':memory:')
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (1, 1, 'roto.flac', 40, 1, 'musica', 'flac')").run()
  return db
}
const roto = (dir: string) => { const p = path.join(dir, 'roto.flac'); fs.writeFileSync(p, 'esto no es un FLAC, es un archivo dañado'); return p }

describe('el registro de fallas', () => {
  it('lo anotado llega al destino con el lugar y el mensaje, y nunca tira', () => {
    escuchar()
    anotarFalla('leer algo', new Error('no se pudo'))
    expect(notas).toHaveLength(1)
    expect(notas[0][0]).toBe('leer algo')
    expect(notas[0][1]).toMatch(/^no se pudo\n\s+at /)
    fallasHacia(() => { throw new Error('el disco está lleno') })
    expect(() => anotarFalla('leer algo', 'otra')).not.toThrow()
    fallasHacia(null)
    expect(() => anotarFalla('sin nadie escuchando', new Error('x'))).not.toThrow()
  })

  it('sin ruido: la misma falla una sola vez, y de un mismo lugar hasta 5 distintas por hora; después, una línea con la cuenta', () => {
    escuchar()
    for (let i = 0; i < 3; i++) anotarFalla('leer BPM', new Error('archivo dañado'), 1000)
    expect(notas).toHaveLength(1)
    for (let i = 0; i < 40; i++) anotarFalla('duplicados', new Error(`no se lee el tema ${i}`), 1000)
    expect(notas.filter(([d]) => d === 'duplicados')).toHaveLength(FALLAS_POR_LUGAR)
    expect(fallasCalladas()).toEqual({ duplicados: 35 })
    // otro lugar no se queda sin lugar por el ruido de este
    anotarFalla('tapas', new Error('otra cosa'), 1000)
    expect(notas.at(-1)![0]).toBe('tapas')
    // pasada la hora, dice cuántas se calló y vuelve a anotar
    anotarFalla('duplicados', new Error('no se lee el tema 99'), 1000 + 3_600_000)
    expect(notas.slice(-2).map(([, m]) => m.split('\n')[0])).toEqual(['…y 35 más en la última hora (no se anotaron una por una)', 'no se lee el tema 99'])
  })

  it('lo que falla en un hilo aparte llega solo al proceso principal', async () => {
    escuchar()
    const codigo = `import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'packages/core/fallas.ts')).href)}).then((m) => {
      m.anotarFalla('calcular en un hilo', new Error('se rompió adentro del hilo'))
      require('node:worker_threads').parentPort.postMessage('listo')
    })`
    const w = new Worker(codigo, { eval: true })
    await new Promise((ok, mal) => { w.once('message', ok); w.once('error', mal) })
    for (let i = 0; i < 100 && !notas.length; i++) await new Promise((r) => setTimeout(r, 20))
    await w.terminate()
    expect(notas.map(([d, m]) => [d, m.split('\n')[0]])).toEqual([['calcular en un hilo', 'se rompió adentro del hilo']])
  })

  it('en la app queda en errores.log, y sale del diagnóstico sin rutas ni nombres', () => {
    const dir = tmp()
    const log = new ErrorLog(dir)
    fallasHacia((donde, msg) => log.add(`falla: ${donde}`, msg))
    anotarFalla('leer BPM y tono del archivo', new Error('no se puede abrir D:\\Discos\\Soda Stereo - Persiana.mp3'))
    const [l] = log.read()
    expect(l.where).toBe('falla: leer BPM y tono del archivo')
    expect(l.msg).toMatch(/^no se puede abrir <ruta>/)
    expect(l.msg).not.toMatch(/Soda|Discos/)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('en el núcleo no entra un catch vacío y sin explicar (NAPIA aparte, y el texto de PowerShell de mtp.ts)', () => {
    const vacios = ['packages/core', 'apps/paila/electron'].flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
      .filter((f) => /\.ts$/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/')))
      .filter((f) => !f.startsWith('packages/core/sockseek/') && f !== 'packages/core/mtp.ts')
      .filter((f) => /\bcatch\s*(?:\(\w+\))?\s*\{\s*\}(?!\s*\/[/*])/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')))
    expect(vacios).toEqual([])
  })
})

describe('los catch que escondían fallas ahora las anotan', () => {
  it('un archivo que no se puede abrir: los cues de Serato siguen dando "no tiene", pero queda anotado', () => {
    escuchar()
    const dir = tmp()
    expect(readSerato(path.join(dir, 'se-fue.mp3'), 'mp3')).toBeNull() // el disco se desenchufó: no es lo mismo que "no tiene cues"
    expect(notas.map(([d]) => d)).toEqual(['leer los cues y la grilla de Serato del archivo'])
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('un ajuste guardado que vino roto: se anota y lo que había queda aparte, para que el próximo guardado no lo pise', () => {
    escuchar()
    const db = base()
    const set = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
    set.run('tabla.vistas', '[{"id":"a","name":"Mis vist')
    set.run('tidy.dejar', '["clave1",')
    expect(new Views(db).list()).toEqual([])
    expect(keptKeys(db)).toEqual(new Set())
    const guardado = (k: string) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value
    expect(guardado(claveRoto('tabla.vistas'))).toBe('[{"id":"a","name":"Mis vist')
    expect(guardado(claveRoto('tidy.dejar'))).toBe('["clave1",')
    expect(notas.map(([d]) => d)).toEqual(['leer las vistas guardadas', 'leer lo que se dejó como está en «para mirar a mano»'])
    expect(leerJson('leer otra cosa', '{mal', ['de fábrica'])).toEqual(['de fábrica'])
    expect(leerJson('leer otra cosa', null, 7)).toBe(7)
    expect(leerJson('leer otra cosa', '[1,2]', [])).toEqual([1, 2])
    expect(notas).toHaveLength(3)
    db.close()
  })
})

describe('un error no queda guardado como "no hay"', () => {
  it('BPM y tono del archivo: el que no se pudo abrir no se guarda, se anota y se prueba de nuevo al abrir PAILA', async () => {
    escuchar()
    const dir = tmp(), db = base(), p = roto(dir)
    expect(await refreshDjTags(db, () => p)).toEqual({ read: 0, found: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM file_djtag').get()).toEqual({ n: 0 })
    expect(notas.map(([d]) => d)).toEqual(['leer BPM y tono del archivo'])
    // en esta sesión no se insiste (no queda un trabajo que arranca en cada vuelta)
    expect(pendingDjTags(db, () => p)).toBe(0)
    // si el archivo cambia (tamaño o fecha), se prueba de nuevo
    db.prepare('UPDATE files SET mtime = 2 WHERE id = 1').run()
    expect(pendingDjTags(db, () => p)).toBe(1)
    db.close(); fs.rmSync(dir, { recursive: true, force: true })
  })

  it('ISRC: si ffprobe falla, no se guarda "sin ISRC"', async () => {
    escuchar()
    const dir = tmp(), db = base(), p = roto(dir)
    const idx = new IsrcIndex(db, path.join(dir, 'no-hay-ffprobe.exe'), () => p)
    expect(await idx.refresh()).toEqual({ read: 1, found: 0 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM file_isrc').get()).toEqual({ n: 0 })
    expect(notas.map(([d]) => d)).toEqual(['leer el ISRC del archivo'])
    expect(idx.pending()).toBe(0)
    db.prepare('UPDATE files SET size = 41 WHERE id = 1').run()
    expect(idx.pending()).toBe(1)
    db.close(); fs.rmSync(dir, { recursive: true, force: true })
  })

  it('tapas: si Cover Art Archive falla en el medio, no queda guardado "no hay tapa" y la próxima búsqueda pregunta de nuevo; Deezer e iTunes ya no se consultan', async () => {
    const db = base()
    let caido = true
    const pedidos: string[] = []
    const fetchFn: FetchFn = async (url) => {
      pedidos.push(url)
      const json = (j: unknown) => ({ ok: true, status: 200, json: async () => j }) as never
      if (url.includes('coverartarchive.org')) return caido ? { ok: false, status: 500, json: async () => ({}) } : { ok: false, status: 404, json: async () => ({}) }
      return json({})
    }
    const covers = new Covers(db, null as never, () => null, new AlbumCheck(db, new AlbumSources(db, { ua: 't', fetchFn, gapMs: 0 })), { ua: 't', fetchFn, gapMs: 0 })
    const g = { key: 'k', dir: 'd', artist: 'Varios', album: 'Reggaeton Classics', year: null, ownFolder: true, checkable: true, various: true, tracks: [{ id: 1, rel: 'd/a.mp3', title: 'Gasolina', artist: 'Daddy Yankee', track: 1, disc: null, duration: 200, ext: 'mp3' }] }
    const guardado = () => new OnlineCache(db).get('tapas', 'tapa|varios2|k')
    const edicion = { id: 'r1', groupId: null }
    await expect(covers.find(g as never, edicion)).rejects.toThrow(/500/)
    expect(guardado()).toBeFalsy()
    // cuando contesta y de verdad no hay, ahí sí queda guardado
    caido = false
    expect(await covers.find(g as never, edicion)).toBeNull()
    expect(guardado()).toMatchObject({ status: 'ok', data: null })
    expect(pedidos.filter((u) => /deezer|itunes/.test(u))).toEqual([])
    db.close()
  })
})
