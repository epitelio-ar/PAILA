// Lo que encontró la revisión del 23/12 (E208) al escribir en los archivos, con archivos de verdad: no pisar lo que otro programa guardó
// mientras PAILA preparaba el suyo; lo que nunca se va a dejar escribir falla enseguida; el tema renombrado se encuentra mientras se le
// escriben los tags; y los stems respetan «dejar como está» y dicen en palabras si el lugar está ocupado.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { CoverStore } from '@paila/core/coverstore'
import { writeFolderCover } from '@paila/core/foldercover'
import { dePaso } from '@paila/core/de-paso'
import { dejarComoEsta } from '@paila/core/estado-dejar'
import { propuestas } from '@paila/core/propuestas'
import { aplicarTodo } from '@paila/core/aplicar'
import { restoreFrom } from '@paila/core/changes-write'
import { saveDelta } from '@paila/core/ops/delta'
import { armarCarpetas, elegirCarpetas } from '@paila/core/revision-armar'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const REGLA = { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca' } // idioma-ok: la regla y la carpeta de fábrica
const abiertas: (() => void)[] = []
afterEach(() => { vi.restoreAllMocks(); for (const c of abiertas.splice(0)) c() })

async function armar(nombres: string[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-cuidada-')), M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
  fs.mkdirSync(M(''), { recursive: true })
  for (const n of nombres) execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${300 + n.length}:duration=2`, M(n)])
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  const changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const deps = { db: lib.db, changes, trash: new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i))), organizer: new Organizer(lib.db, rootPath) }
  abiertas.push(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  return { M, lib, changes, deps, id: (n: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ?').get(`%${n}`) as { id: number }).id }
}
/** Corre `f` justo después de que PAILA copió el original a su temporal. */
function alCopiar(f: () => void) {
  const copiar = fs.promises.copyFile
  vi.spyOn(fs.promises, 'copyFile').mockImplementation(async (...a) => { await copiar(...a); f() })
}

describe('escribir los tags', () => {
  it('si otro programa guardó el archivo mientras PAILA lo preparaba, no se pisa y se dice', async () => {
    const b = await armar(['uno.mp3']), uno = b.M('uno.mp3')
    b.changes.stage([b.id('uno.mp3')], 'title', 'Nuevo')
    let guardado = Buffer.alloc(0)
    alCopiar(() => { guardado = Buffer.concat([fs.readFileSync(uno), Buffer.from('lo que guardó el otro programa')]); fs.writeFileSync(uno, guardado) })
    const r = await aplicarTodo(b.deps)
    expect([r.applied, r.failed.map((f) => f.error)]).toEqual([0, [expect.stringMatching(/^Otro programa guardó este archivo mientras PAILA lo preparaba/)]])
    expect(fs.readFileSync(uno).equals(guardado)).toBe(true)
  }, 60_000)

  it.skipIf(process.platform !== 'win32')('uno de solo lectura falla enseguida, antes de copiarlo, y no cambia', async () => {
    const b = await armar(['uno.mp3']), uno = b.M('uno.mp3'), antes = fs.readFileSync(uno)
    b.changes.stageMany([{ id: b.id('uno.mp3'), field: 'title', value: 'Nuevo' }, { id: b.id('uno.mp3'), field: 'filename', value: 'otro' }])
    fs.chmodSync(uno, 0o444)
    try {
      const copio = vi.fn(); alCopiar(copio)
      const r = await aplicarTodo(b.deps)
      expect([r.applied, r.failed.map((f) => f.error), copio.mock.calls.length]).toEqual([0, [expect.stringContaining('«Solo lectura»')], 0])
      expect(fs.readFileSync(uno).equals(antes)).toBe(true)
    } finally { fs.chmodSync(uno, 0o666) }
  }, 60_000)

  it('con nombre y tags juntos, mientras escribe se sabe dónde está; al terminar manda la base', async () => {
    const b = await armar(['uno.mp3']), id = b.id('uno.mp3')
    b.changes.stageMany([{ id, field: 'title', value: 'Nuevo' }, { id, field: 'filename', value: 'otro' }])
    let mientras: [boolean, boolean] | null = null
    alCopiar(() => { mientras = [fs.existsSync(b.lib.trackPath(id)!), fs.existsSync(dePaso.get(id) ?? '')] })
    expect((await aplicarTodo(b.deps)).failed).toEqual([])
    expect(mientras).toEqual([false, true]) // la base todavía dice el nombre viejo
    expect([dePaso.size, b.lib.trackPath(id)]).toEqual([0, expect.stringContaining('otro.mp3')])
  }, 60_000)
})

describe('volver un archivo a como estaba, desde el respaldo', () => {
  // la usan la vuelta atrás cuando algo falla después de escribir (changes-file.ts) y la recuperación al abrir (recovery-tags.ts)
  it('si otro programa lo guardó mientras se rearmaba, no se pisa, se dice y no queda ningún temporal', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-vuelta-')), en = (n: string) => path.join(dir, n)
    abiertas.push(() => fs.rmSync(dir, { recursive: true, force: true }))
    const original = Buffer.from('así estaba el tema. '.repeat(5000)), escrito = Buffer.concat([Buffer.from('tags nuevos '), original]), otro = Buffer.concat([escrito, Buffer.from('lo que guardó el otro programa')])
    fs.writeFileSync(en('antes'), original); fs.writeFileSync(en('uno.mp3'), escrito)
    const { pos } = await saveDelta(en('antes'), en('uno.mp3'), en('cambios.paila'), { fileId: null, rel: 'uno.mp3' })
    const volver = () => restoreFrom(en('cambios.paila'), pos, en('uno.mp3'), en('uno.tmp')), bajar = fs.fsyncSync
    // el otro programa guarda justo cuando lo rearmado ya está listo, antes del reemplazo
    const espia = vi.spyOn(fs, 'fsyncSync').mockImplementation((fd) => { bajar(fd); fs.writeFileSync(en('uno.mp3'), otro) })
    await expect(volver()).rejects.toThrow(/^Otro programa guardó este archivo mientras PAILA lo preparaba/)
    expect([fs.readFileSync(en('uno.mp3')).equals(otro), fs.existsSync(en('uno.tmp'))]).toEqual([true, false])
    espia.mockRestore(); fs.writeFileSync(en('uno.mp3'), escrito)
    expect([await volver(), fs.readFileSync(en('uno.mp3')).equals(original)]).toEqual([true, true])
  })
})

describe('la portada suelta de la carpeta', () => {
  it('si algo la tiene tomada un rato, espera sin trabar la ventana', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-portada-'))
    abiertas.push(() => fs.rmSync(dir, { recursive: true, force: true }))
    const jpg = execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64', '-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2pipe', 'pipe:1'])
    const store = new CoverStore(path.join(dir, 'tapas')), renombrar = fs.renameSync, hasta = Date.now() + 800
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (path.basename(String(b)) === 'cover.jpg' && Date.now() < hasta) throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); renombrar(a, b) })
    let ult = performance.now(), hueco = 0
    const t = setInterval(() => { const x = performance.now(); hueco = Math.max(hueco, x - ult); ult = x }, 10)
    await writeFolderCover(path.join(dir, 'tema.mp3'), store.refValue(jpg), store, () => '')
    clearInterval(t)
    expect(Math.max(hueco, performance.now() - ult)).toBeLessThan(400)
    expect(fs.readFileSync(path.join(dir, 'cover.jpg')).equals(jpg)).toBe(true)
  }, 30_000)
})

describe('los stems de otro programa', () => {
  const STEM = 'VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s_.mp3'
  it('uno que dejaste como está no se propone ni se mueve; un archivo propio con nombre parecido, tampoco', async () => {
    const b = await armar([STEM, 'Bass_120bpm_loop.mp3', 'VOCALS_90BPM_Am_DEM4_otra_cancion.mp3'])
    dejarComoEsta(b.lib.db, 'carpetas', [b.id(STEM)])
    elegirCarpetas(b.deps, REGLA)
    expect(propuestas(b.lib.db, 'mover').map((p) => p.despues)).toEqual(['Stems (PAILA)/otra cancion/VOCALS_90BPM_Am_DEM4_otra_cancion.mp3'])
    expect((await aplicarTodo(b.deps)).failed).toEqual([])
    expect([fs.existsSync(b.M(STEM)), fs.existsSync(b.M('Bass_120bpm_loop.mp3'))]).toEqual([true, true])
  }, 60_000)
  it('si en lugar de su carpeta hay un archivo, lo dice en palabras y no lo toca', async () => {
    const b = await armar([STEM])
    elegirCarpetas(b.deps, REGLA); armarCarpetas(b.deps)
    fs.writeFileSync(b.M('Stems (PAILA)'), 'ajeno')
    const r = await aplicarTodo(b.deps)
    expect(r.failed.map((f) => f.error)).toEqual([expect.stringMatching(/ahí hay un archivo con ese nombre/)])
    expect([fs.existsSync(b.M(STEM)), fs.readFileSync(b.M('Stems (PAILA)'), 'utf8')]).toEqual([true, 'ajeno'])
  }, 60_000)
})
